//! overhill's server: accounts, saves, and the shared worlds (docs/MULTIPLAYER.md, backend/README.md).

pub mod catalog;
pub mod db;
pub mod events;
pub mod filter;
pub mod health;
pub mod http;
pub mod map;
pub mod proto;
pub mod reports;
pub mod sky;
pub mod udp;
pub mod stats;
pub mod util;
pub mod weapons;
pub mod wire;
pub mod world;

use std::{net::SocketAddr, path::PathBuf, sync::Arc};

pub struct Config {
    pub addr: SocketAddr,
    pub db: PathBuf,
    /// Where the maps' ground is (`frontend/public/oth`).
    pub maps: PathBuf,
    /// Where the database is copied to every night (None: no copies), and how many days' copies are kept.
    pub backups: Option<PathBuf>,
    pub backup_keep: usize,
    pub limits: Limits,
    /// THE POSES OVER UDP (udp.rs).
    pub udp: UdpCfg,
    /// The health page's sampling (health.rs).
    pub health: health::HealthCfg,
}

/// Where the poses' UDP port is (udp.rs) — `OVERHILL_UDP` / `OVERHILL_UDP_PUBLIC`.
#[derive(Clone, Debug)]
pub enum UdpCfg {
    /// None: every game plays on its WebSocket alone.
    Off,
    /// Beside the server's own address: on the same IP, a port of the system's choosing, given to the browsers as it is
    /// (the developer's and the harnesses' — a loopback). Bound to every address (0.0.0.0): off — there's no one
    /// address to give the browsers; name it (`On`).
    Auto,
    /// Bound on `bind`; the browsers told `public` (the box's public address — `bind`'s own when None).
    On { bind: SocketAddr, public: Option<SocketAddr> },
}

/// What strangers may do, and who runs the place (docs/NEXT_coop.md §3).
#[derive(Clone, Debug)]
pub struct Limits {
    /// New accounts / matchmaking asks an address may make a minute (http.rs `Gate`).
    pub signups_per_min: u32,
    pub finds_per_min: u32,
    /// The pages allowed to call the API (empty: any).
    pub origins: Vec<String>,
    /// The token `/v1/admin/*` answers to (None, or shorter than 16: those pages don't exist).
    pub admin: Option<String>,
}

impl Default for Limits {
    fn default() -> Limits {
        Limits { signups_per_min: 60, finds_per_min: 120, origins: vec![], admin: None }
    }
}

impl Config {
    /// The server at `addr` on database `db` with the maps in `maps` — no backups, the default limits.
    pub fn new(addr: SocketAddr, db: PathBuf, maps: PathBuf) -> Config {
        Config { addr, db, maps, backups: None, backup_keep: 7, limits: Limits::default(), udp: UdpCfg::Auto, health: Default::default() }
    }
}

pub struct App {
    pub db: db::Db,
    pub maps: Arc<map::Maps>,
    pub hub: world::Hub,
    /// The server's own measures (stats.rs): the health page, the load test.
    pub stats: Arc<stats::Stats>,
    pub started: std::time::Instant,
    /// DRAINING (a restart on its way — `Server::drain`): nobody new is let in; who's in plays on.
    pub draining: std::sync::atomic::AtomicBool,
    pub limits: Limits,
    /// How often an address may ask (http.rs).
    pub gate: http::Gate,
    /// The poses' UDP port (None: off — the WebSockets carry them).
    pub udp: Option<Arc<udp::Udp>>,
    pub health: Arc<health::Health>,
    /// PLAYERS' GAMES (reports.rs): what each game reports — the monitor page.
    pub reports: Arc<reports::Reports>,
}

pub struct Server {
    pub addr: SocketAddr,
    pub app: Arc<App>,
    task: tokio::task::JoinHandle<()>,
    /// The upkeep beside it (the empty public rooms closed).
    chores: Vec<tokio::task::JoinHandle<()>>,
}

/// Opens the db, binds, and serves in the background.
pub async fn start(cfg: Config) -> anyhow::Result<Server> {
    let stats = Arc::new(stats::Stats::default());
    let listener = tokio::net::TcpListener::bind(cfg.addr).await?;
    let addr = listener.local_addr()?;
    let udp = match &cfg.udp {
        UdpCfg::Off => None,
        UdpCfg::Auto if addr.ip().is_unspecified() => {
            tracing::info!("no poses over UDP: bound to every address — name the one to give the browsers (OVERHILL_UDP, OVERHILL_UDP_PUBLIC)");
            None
        }
        UdpCfg::Auto => Some((SocketAddr::new(addr.ip(), 0), None)),
        UdpCfg::On { bind, public } => Some((*bind, *public)),
    };
    let udp = match udp {
        None => None,
        Some((bind, public)) if bind.ip().is_unspecified() && public.is_none() => {
            tracing::warn!("no poses over UDP: {bind} is every address — OVERHILL_UDP_PUBLIC names the one to give the browsers");
            None
        }
        Some((bind, public)) => match udp::Udp::start(bind, public).await {
            Ok(u) => Some(u),
            // (the WebSockets carry on alone: never a reason not to start)
            Err(e) => {
                tracing::error!("no poses over UDP: {e:#}");
                None
            }
        },
    };
    let app = Arc::new(App { db: db::Db::open(&cfg.db)?, maps: Arc::new(map::Maps::new(cfg.maps)), hub: world::Hub::new(stats.clone()), stats, started: std::time::Instant::now(), draining: Default::default(), limits: cfg.limits.clone(), gate: Default::default(), udp, health: Arc::new(health::Health::new(cfg.health.clone())), reports: Arc::new(reports::Reports::new(reports_file(&cfg.db))) });
    let router = http::router(app.clone());
    // (TCP_NODELAY: a 60-byte pose frame goes now, not held ~40 ms by Nagle waiting for more)
    let listener = axum::serve::ListenerExt::tap_io(listener, |tcp: &mut tokio::net::TcpStream| {
        let _ = tcp.set_nodelay(true);
    });
    let task = tokio::spawn(async move {
        // (each request knows the address it came from: the limits an address — http.rs `Caller`)
        if let Err(e) = axum::serve(listener, router.into_make_service_with_connect_info::<SocketAddr>()).await {
            tracing::error!("server: {e}");
        }
    });
    // ROOMS THAT COME AND GO: every 15 s the public rooms nobody has been in for 2 minutes are closed (world.rs `sweep`)
    let sweeper = {
        let app = app.clone();
        tokio::spawn(async move {
            let mut every = tokio::time::interval(std::time::Duration::from_secs(15));
            loop {
                every.tick().await;
                match app.hub.sweep(&app.db, std::time::Instant::now()).await {
                    Ok(closed) if !closed.is_empty() => {
                        app.stats.closed.fetch_add(closed.len() as u64, std::sync::atomic::Ordering::Relaxed);
                        tracing::info!("closed {} empty public room(s)", closed.len())
                    }
                    Ok(_) => {}
                    Err(e) => tracing::error!("sweep: {e:#}"),
                }
            }
        })
    };
    // (the measures: a minute kept aside every minute — the health page shows a whole one)
    let roller = {
        let app = app.clone();
        tokio::spawn(async move {
            // (the first minute begins now; each one after is kept as it ends)
            app.stats.roll(std::time::Instant::now());
            let mut every = tokio::time::interval(std::time::Duration::from_secs(60));
            every.tick().await;
            loop {
                every.tick().await;
                app.stats.roll(std::time::Instant::now());
            }
        })
    };
    // (the players' games written out a minute at most — reports.rs)
    let saver = {
        let r = app.reports.clone();
        tokio::spawn(async move {
            let mut t = tokio::time::interval(std::time::Duration::from_secs(60));
            loop {
                t.tick().await;
                let r = r.clone();
                let _ = tokio::task::spawn_blocking(move || r.save()).await;
            }
        })
    };
    let mut chores = vec![sweeper, roller, health::spawn(app.clone()), saver];
    // THE NIGHTLY COPY (docs/NEXT_coop.md §3): the database copied whole into `backups` once a day — at the start if
    // today's isn't there yet —, the copies older than `backup_keep` days dropped; and the rows of rooms closed more
    // than 30 days ago with them
    if let Some(dir) = cfg.backups.clone() {
        let (app, keep) = (app.clone(), cfg.backup_keep.max(1));
        chores.push(tokio::spawn(async move {
            let mut every = tokio::time::interval(std::time::Duration::from_secs(3600));
            loop {
                every.tick().await;
                match backup(&app.db, &dir, keep, util::now_ms()).await {
                    Ok(Some(f)) => {
                        health::DBM.last_backup_ms.store(util::now_ms(), std::sync::atomic::Ordering::Relaxed);
                        tracing::info!("the database copied to {}", f.display())
                    }
                    Ok(None) => {}
                    Err(e) => tracing::error!("backup: {e:#}"),
                }
                match app.db.prune_closed(30).await {
                    Ok(_) => health::DBM.last_prune_ms.store(util::now_ms(), std::sync::atomic::Ordering::Relaxed),
                    Err(e) => tracing::error!("prune: {e:#}"),
                }
            }
        }));
    }
    Ok(Server { addr, app, task, chores })
}

/// The day `ms` (since 1970, UTC) falls on, as 2026-11-30 (Howard Hinnant's days-to-civil).
pub fn day_of(ms: u64) -> String {
    let z = (ms / 86_400_000) as i64 + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let (d, m) = (doy - (153 * mp + 2) / 5 + 1, if mp < 10 { mp + 3 } else { mp - 9 });
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!("{y:04}-{m:02}-{d:02}")
}

/// TODAY'S COPY of the database in `dir` (`beyondtheridge-2026-11-30.db`), made if it isn't there → its path; the copies
/// beyond the newest `keep` dropped. `now_ms`: the caller's clock.
pub async fn backup(db: &db::Db, dir: &std::path::Path, keep: usize, now_ms: u64) -> anyhow::Result<Option<PathBuf>> {
    std::fs::create_dir_all(dir)?;
    let file = dir.join(format!("beyondtheridge-{}.db", day_of(now_ms)));
    if file.exists() {
        return Ok(None);
    }
    // (made under another name, then given its own: a copy cut short is never taken for a whole one)
    let part = dir.join(format!(".beyondtheridge-{}.part", day_of(now_ms)));
    let _ = std::fs::remove_file(&part);
    db.backup_to(part.clone()).await?;
    std::fs::rename(&part, &file)?;
    let mut all: Vec<PathBuf> = std::fs::read_dir(dir)?
        .filter_map(|e| e.ok().map(|e| e.path()))
        .filter(|p| p.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.starts_with("beyondtheridge-") && n.ends_with(".db")))
        .collect();
    // (their names sort by day)
    all.sort();
    let drop = all.len().saturating_sub(keep);
    for old in all.into_iter().take(drop) {
        let _ = std::fs::remove_file(old);
    }
    Ok(Some(file))
}

impl Server {
    /// A DRAINING STOP (docs/NEXT_coop.md §3 — a new build on its way): nobody new is let in from now (the API says
    /// so), everyone in is told, and the rooms are given up to `max` to empty; then whoever is still in is let go with
    /// "the server is restarting" — their games come back on their own once the new one is up. Then `stop`.
    pub async fn drain(&self, max: std::time::Duration) {
        use std::sync::atomic::Ordering::Relaxed;
        self.app.draining.store(true, Relaxed);
        let (_, players, _) = self.app.hub.counts().await;
        if players > 0 && !max.is_zero() {
            let mins = max.as_secs().div_ceil(60);
            tracing::info!("draining: {players} players in — up to {} s", max.as_secs());
            // (no event is called from here on; one that's running plays out)
            self.app.hub.tell(|| world::Cmd::Hold).await;
            let text = if max.as_secs() >= 90 { format!("The server restarts for an update in {mins} minutes — you'll be back in on your own") } else { "The server restarts for an update in a moment — you'll be back in on your own".to_string() };
            self.app.hub.tell(|| world::Cmd::Notice { text: text.clone() }).await;
            let end = std::time::Instant::now() + max;
            let mut last_word = false;
            loop {
                tokio::time::sleep(std::time::Duration::from_millis(250)).await;
                let left = end.saturating_duration_since(std::time::Instant::now());
                if self.app.hub.counts().await.1 == 0 || left.is_zero() {
                    break;
                }
                if !last_word && left.as_secs() <= 30 && max.as_secs() > 60 {
                    last_word = true;
                    self.app.hub.tell(|| world::Cmd::Notice { text: "The server restarts in 30 seconds".into() }).await;
                }
            }
        }
        self.app.hub.tell(|| world::Cmd::Close { why: "the server is restarting".into() }).await;
        // (the rooms let their players go, the sockets send their goodbyes)
        tokio::time::sleep(std::time::Duration::from_millis(300)).await;
    }

    /// Stops taking connections and writes everything out.
    pub async fn stop(self) {
        self.task.abort();
        for c in &self.chores {
            c.abort();
        }
        self.app.db.flush().await;
        self.app.reports.save();
    }
}

/// The players' games' file: beside the database (none for one in memory).
fn reports_file(db: &std::path::Path) -> Option<PathBuf> {
    let name = db.file_name()?.to_str()?;
    if name.starts_with(':') {
        return None;
    }
    Some(db.with_file_name("reports.json"))
}
