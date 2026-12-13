use std::{path::PathBuf, time::Duration};

use tracing_subscriber::EnvFilter;

// (mimalloc: the many small allocations of a busy server — frames, events — faster than the system allocator)
#[global_allocator]
static GLOBAL: mimalloc::MiMalloc = mimalloc::MiMalloc;

/// The signal that ends it: Ctrl-C (a developer's: stop now) or SIGTERM (systemd's: a restart — drain first).
async fn ended() -> bool {
    #[cfg(unix)]
    {
        let mut term = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()).expect("SIGTERM");
        tokio::select! {
            _ = tokio::signal::ctrl_c() => false,
            _ = term.recv() => true,
        }
    }
    #[cfg(not(unix))]
    {
        let _ = tokio::signal::ctrl_c().await;
        false
    }
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt().with_env_filter(EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into())).init();
    let env = |k: &str, d: &str| std::env::var(k).unwrap_or_else(|_| d.to_string());
    let opt = |k: &str| std::env::var(k).ok().filter(|v| !v.trim().is_empty());
    let d = overhill_server::Limits::default();
    let cfg = overhill_server::Config {
        addr: env("OVERHILL_ADDR", "0.0.0.0:5280").parse()?,
        db: PathBuf::from(env("OVERHILL_DB", "overhill.db")),
        maps: PathBuf::from(env("OVERHILL_MAPS", "../frontend/public/oth")),
        backups: opt("OVERHILL_BACKUPS").map(PathBuf::from),
        backup_keep: env("OVERHILL_BACKUP_KEEP", "7").parse()?,
        limits: overhill_server::Limits {
            signups_per_min: opt("OVERHILL_SIGNUPS_PER_MIN").map_or(Ok(d.signups_per_min), |v| v.parse())?,
            finds_per_min: opt("OVERHILL_FINDS_PER_MIN").map_or(Ok(d.finds_per_min), |v| v.parse())?,
            origins: opt("OVERHILL_ORIGINS").map(|v| v.split(',').map(|o| o.trim().trim_end_matches('/').to_string()).filter(|o| !o.is_empty()).collect()).unwrap_or_default(),
            admin: opt("OVERHILL_ADMIN"),
        },
        health: overhill_server::health::HealthCfg::from_env(opt)?,
        // (the poses over UDP — udp.rs: "off"; an address to bind, and the one the browsers are given if it differs)
        udp: match opt("OVERHILL_UDP").as_deref() {
            Some("off" | "0") => overhill_server::UdpCfg::Off,
            None => overhill_server::UdpCfg::Auto,
            Some(a) => overhill_server::UdpCfg::On { bind: a.parse()?, public: opt("OVERHILL_UDP_PUBLIC").map(|v| v.parse()).transpose()? },
        },
    };
    // (a restart — SIGTERM: how long the rooms are given to empty; Ctrl-C stops at once unless told otherwise)
    let drain_secs: u64 = env("OVERHILL_DRAIN_SECS", "300").parse()?;
    let server = overhill_server::start(cfg).await?;
    tracing::info!("overhill server on http://{} — the health page at /status", server.addr);
    let restart = ended().await;
    let drain = Duration::from_secs(if restart { drain_secs } else { 0 });
    tracing::info!("stopping: {}", if drain.is_zero() { "now".to_string() } else { format!("draining for up to {} s (a second signal: now)", drain.as_secs()) });
    tokio::select! {
        _ = server.drain(drain) => {}
        _ = ended() => tracing::info!("a second signal: stopping now"),
    }
    tracing::info!("writing everything out");
    server.stop().await;
    Ok(())
}
