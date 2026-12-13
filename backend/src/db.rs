//! STORAGE — SQLite (`overhill.db`): players, saves, worlds, members, and every world's THINGS as rows
//! (world, kind, id → JSON). The live worlds write their things through a background thread that coalesces them
//! (the last write of a row in 250 ms wins) and commits in one transaction; `flush` waits for it.

use std::{
    collections::HashMap,
    path::Path,
    sync::{Arc, Mutex, mpsc},
    time::Duration,
};

use rusqlite::{Connection, OptionalExtension, params};

use crate::health::DBM;
use crate::util::now_ms;
use std::sync::atomic::Ordering::Relaxed;
use crate::world::{Rules, WorldInfo};

enum Write {
    Put { world: String, kind: &'static str, id: String, data: String },
    Del { world: String, kind: &'static str, id: String },
    /// A player reported (world, who by, who, why).
    Report([String; 7]),
    /// A player's feats (their id, the JSON).
    Feats(String, String),
    Flush(mpsc::Sender<()>),
}

#[derive(Clone)]
pub struct Db {
    conn: Arc<Mutex<Connection>>,
    tx: mpsc::Sender<Write>,
    /// The file (a backup reads it through a connection of its own).
    path: Arc<std::path::PathBuf>,
}

#[derive(Clone, Debug, serde::Serialize)]
pub struct PlayerRow {
    pub id: String,
    pub name: String,
    /// Shut out by whoever runs the server (`POST /v1/admin/ban`): every request refused.
    #[serde(skip)]
    pub banned: bool,
}

const SCHEMA: &str = "
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, name TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS saves (player TEXT PRIMARY KEY, data TEXT NOT NULL, updated INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS worlds (id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, map TEXT NOT NULL,
  owner TEXT NOT NULL, rules TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS members (world TEXT NOT NULL, player TEXT NOT NULL, joined INTEGER NOT NULL, PRIMARY KEY (world, player));
CREATE TABLE IF NOT EXISTS things (world TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL,
  PRIMARY KEY (world, kind, id));
CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, world TEXT NOT NULL, reporter TEXT NOT NULL,
  reporter_name TEXT NOT NULL, reported TEXT NOT NULL, reported_name TEXT NOT NULL, why TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS things_kick ON things (id) WHERE kind = 'kick';
CREATE TABLE IF NOT EXISTS feats (player TEXT PRIMARY KEY, data TEXT NOT NULL, updated INTEGER NOT NULL);
";

type Key = (String, &'static str, String);

impl Db {
    pub fn open(path: &Path) -> anyhow::Result<Db> {
        let conn = Connection::open(path)?;
        conn.execute_batch(SCHEMA)?;
        // (2026-11-28: a world's SESSION KIND — public / friends / invite / solo — GTA's; worlds made before were by
        //  invitation: their code)
        if let Err(e) = conn.execute("ALTER TABLE worlds ADD COLUMN visibility TEXT NOT NULL DEFAULT 'invite'", []) {
            if !e.to_string().contains("duplicate column") {
                return Err(e.into());
            }
        }
        // (2026-11-30: a public room that stood empty is CLOSED — when; its row kept for the stats, never listed again)
        if let Err(e) = conn.execute("ALTER TABLE worlds ADD COLUMN closed INTEGER", []) {
            if !e.to_string().contains("duplicate column") {
                return Err(e.into());
            }
        }
        // (2026-11-30: a player BANNED by whoever runs the server)
        if let Err(e) = conn.execute("ALTER TABLE players ADD COLUMN banned INTEGER NOT NULL DEFAULT 0", []) {
            if !e.to_string().contains("duplicate column") {
                return Err(e.into());
            }
        }
        // (2026-12-03: typed chat among strangers — a report keeps what the reported player last SAID, for whoever reads it)
        if let Err(e) = conn.execute("ALTER TABLE reports ADD COLUMN said TEXT NOT NULL DEFAULT ''", []) {
            if !e.to_string().contains("duplicate column") {
                return Err(e.into());
            }
        }
        // (matchmaking reads the open public rooms on every FIND: never a walk over the closed ones kept for the stats)
        conn.execute("CREATE INDEX IF NOT EXISTS worlds_open_public ON worlds (created) WHERE visibility = 'public' AND closed IS NULL", [])?;
        // (2026-12-11: a player's rooms — the MULTIPLAYER screen's "your games", friends, their sessions — read by the
        //  player, and the members' key is (world, player): without this each was a walk over every member there is)
        conn.execute("CREATE INDEX IF NOT EXISTS members_player ON members (player, world)", [])?;
        let conn = Arc::new(Mutex::new(conn));
        let (tx, rx) = mpsc::channel::<Write>();
        let c = conn.clone();
        std::thread::Builder::new().name("db-writer".into()).spawn(move || writer(c, rx))?;
        Ok(Db { conn, tx, path: Arc::new(path.to_path_buf()) })
    }

    /// Runs `f` on the connection off the async threads.
    async fn call<T, F>(&self, f: F) -> anyhow::Result<T>
    where
        T: Send + 'static,
        F: FnOnce(&mut Connection) -> rusqlite::Result<T> + Send + 'static,
    {
        let c = self.conn.clone();
        DBM.ops.fetch_add(1, Relaxed);
        let r = tokio::task::spawn_blocking(move || f(&mut c.lock().unwrap())).await?;
        if let Err(e) = &r {
            DBM.failed(e);
        }
        Ok(r?)
    }

    // ---- the worlds' things (write-behind)

    pub fn put(&self, world: &str, kind: &'static str, id: &str, data: String) {
        DBM.queued.fetch_add(1, Relaxed);
        let _ = self.tx.send(Write::Put { world: world.into(), kind, id: id.into(), data });
    }

    pub fn del(&self, world: &str, kind: &'static str, id: &str) {
        DBM.queued.fetch_add(1, Relaxed);
        let _ = self.tx.send(Write::Del { world: world.into(), kind, id: id.into() });
    }

    /// Waits until everything written so far is on disk.
    pub async fn flush(&self) {
        let (tx, rx) = mpsc::channel();
        if self.tx.send(Write::Flush(tx)).is_ok() {
            let _ = tokio::task::spawn_blocking(move || rx.recv_timeout(Duration::from_secs(10))).await;
        }
    }

    pub async fn things(&self, world: &str) -> anyhow::Result<Vec<(String, String, String)>> {
        let world = world.to_string();
        self.call(move |c| {
            let mut st = c.prepare_cached("SELECT kind, id, data FROM things WHERE world = ?1")?;
            let rows = st.query_map([world], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
            rows.collect()
        })
        .await
    }

    // ---- players

    pub async fn create_player(&self, id: String, name: String, token_hash: String) -> anyhow::Result<()> {
        self.call(move |c| {
            c.execute("INSERT INTO players (id, name, token_hash, created) VALUES (?1, ?2, ?3, ?4)", params![id, name, token_hash, now_ms() as i64])
                .map(|_| ())
        })
        .await
    }

    pub async fn player_by_token(&self, token_hash: String) -> anyhow::Result<Option<PlayerRow>> {
        self.call(move |c| {
            c.query_row("SELECT id, name, banned FROM players WHERE token_hash = ?1", [token_hash], |r| Ok(PlayerRow { id: r.get(0)?, name: r.get(1)?, banned: r.get::<_, i64>(2)? != 0 }))
                .optional()
        })
        .await
    }

    pub async fn rename_player(&self, id: String, name: String) -> anyhow::Result<()> {
        self.call(move |c| c.execute("UPDATE players SET name = ?2 WHERE id = ?1", params![id, name]).map(|_| ())).await
    }

    // ---- saves (save.ts' Progress, as JSON)

    pub async fn get_save(&self, player: String) -> anyhow::Result<Option<String>> {
        self.call(move |c| c.query_row("SELECT data FROM saves WHERE player = ?1", [player], |r| r.get(0)).optional()).await
    }

    pub async fn put_save(&self, player: String, data: String) -> anyhow::Result<()> {
        self.call(move |c| {
            c.execute(
                "INSERT INTO saves (player, data, updated) VALUES (?1, ?2, ?3)
                 ON CONFLICT(player) DO UPDATE SET data = excluded.data, updated = excluded.updated",
                params![player, data, now_ms() as i64],
            )
            .map(|_| ())
        })
        .await
    }

    // ---- worlds

    /// A new world (and its owner as a member) of session kind `vis`; retries the join code if it's taken.
    pub async fn create_world(&self, info: WorldInfo, vis: &'static str) -> anyhow::Result<WorldInfo> {
        self.call(move |c| {
            let mut info = info;
            let rules = serde_json::to_string(&info.rules).expect("rules");
            for _ in 0..20 {
                let tx = c.transaction()?;
                let r = tx.execute(
                    "INSERT INTO worlds (id, code, name, map, owner, rules, created, visibility) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                    params![info.id, info.code, info.name, info.map, info.owner, rules, now_ms() as i64, vis],
                );
                match r {
                    Ok(_) => {
                        tx.execute("INSERT INTO members (world, player, joined) VALUES (?1, ?2, ?3)", params![info.id, info.owner, now_ms() as i64])?;
                        tx.commit()?;
                        return Ok(info);
                    }
                    Err(rusqlite::Error::SqliteFailure(e, _)) if e.code == rusqlite::ErrorCode::ConstraintViolation => {
                        info.code = crate::util::rand_code();
                    }
                    Err(e) => return Err(e),
                }
            }
            Err(rusqlite::Error::InvalidQuery)
        })
        .await
    }

    pub async fn world(&self, id: String) -> anyhow::Result<Option<WorldInfo>> {
        self.call(move |c| c.query_row("SELECT id, code, name, map, owner, rules, visibility FROM worlds WHERE id = ?1 AND closed IS NULL", [id], world_row).optional()).await
    }

    pub async fn world_by_code(&self, code: String) -> anyhow::Result<Option<WorldInfo>> {
        self.call(move |c| c.query_row("SELECT id, code, name, map, owner, rules, visibility FROM worlds WHERE code = ?1 AND closed IS NULL", [code], world_row).optional())
            .await
    }

    pub async fn add_member(&self, world: String, player: String) -> anyhow::Result<()> {
        self.call(move |c| {
            c.execute("INSERT OR IGNORE INTO members (world, player, joined) VALUES (?1, ?2, ?3)", params![world, player, now_ms() as i64]).map(|_| ())
        })
        .await
    }

    pub async fn is_member(&self, world: String, player: String) -> anyhow::Result<bool> {
        self.call(move |c| {
            c.query_row("SELECT 1 FROM members WHERE world = ?1 AND player = ?2", [world, player], |_| Ok(())).optional().map(|o| o.is_some())
        })
        .await
    }

    pub async fn worlds_of(&self, player: String) -> anyhow::Result<Vec<Session>> {
        self.call(move |c| {
            let mut st = c.prepare_cached(&format!("{SESSION} JOIN members m ON m.world = w.id WHERE m.player = ?1 AND w.closed IS NULL ORDER BY m.joined DESC"))?;
            let rows = st.query_map([player], session_row)?;
            rows.collect()
        })
        .await
    }

    /// One world with its session kind and its owner's name.
    pub async fn session(&self, id: String) -> anyhow::Result<Option<Session>> {
        self.call(move |c| c.query_row(&format!("{SESSION} WHERE w.id = ?1 AND w.closed IS NULL"), [id], session_row).optional()).await
    }

    /// The PUBLIC sessions open now (GTA's: anyone may be put in one), the newest first.
    pub async fn public_worlds(&self) -> anyhow::Result<Vec<Session>> {
        self.call(move |c| {
            let mut st = c.prepare_cached(&format!("{SESSION} WHERE w.visibility = 'public' AND w.closed IS NULL ORDER BY w.created DESC"))?;
            let rows = st.query_map([], session_row)?;
            rows.collect()
        })
        .await
    }

    /// A room CLOSED (it stood empty — `Hub::sweep`): marked, never listed or entered again; what was in it and who
    /// had been (nobody can come back to it) dropped. The row stays: how many rooms there were, how long each lived.
    pub async fn close_world(&self, id: String) -> anyhow::Result<()> {
        // (what the room's task wrote last is on disk before its rows go)
        self.flush().await;
        self.call(move |c| {
            let tx = c.transaction()?;
            tx.execute("UPDATE worlds SET closed = ?2 WHERE id = ?1", params![id, now_ms() as i64])?;
            tx.execute("DELETE FROM things WHERE world = ?1", [&id])?;
            tx.execute("DELETE FROM members WHERE world = ?1", [&id])?;
            tx.commit()
        })
        .await
    }

    // ---- kicked, reported, banned

    /// The sessions `player` was put out of (their `kick` rows): matchmaking never sends them back.
    pub async fn kicked_from(&self, player: String) -> anyhow::Result<Vec<String>> {
        self.call(move |c| {
            let mut st = c.prepare_cached("SELECT world FROM things WHERE kind = 'kick' AND id = ?1")?;
            let rows = st.query_map([player], |r| r.get(0))?;
            rows.collect()
        })
        .await
    }

    pub async fn is_kicked(&self, world: String, player: String) -> anyhow::Result<bool> {
        self.call(move |c| {
            c.query_row("SELECT 1 FROM things WHERE world = ?1 AND kind = 'kick' AND id = ?2", [world, player], |_| Ok(())).optional().map(|o| o.is_some())
        })
        .await
    }

    /// A player reported (written behind, with the rooms' things); `said`: their last lines of chat, one a line.
    #[allow(clippy::too_many_arguments)]
    pub fn report(&self, world: &str, reporter: &str, reporter_name: &str, reported: &str, reported_name: &str, why: &str, said: &str) {
        DBM.queued.fetch_add(1, Relaxed);
        let _ = self.tx.send(Write::Report([world, reporter, reporter_name, reported, reported_name, why, said].map(String::from)));
    }

    /// The newest reports, and how many there are of each player reported (for whoever runs the server).
    pub async fn reports(&self, limit: u32) -> anyhow::Result<serde_json::Value> {
        self.call(move |c| {
            let mut st = c.prepare(
                "SELECT r.at, r.world, r.reporter, r.reporter_name, r.reported, r.reported_name, r.why,
                        (SELECT COUNT(DISTINCT x.reporter) FROM reports x WHERE x.reported = r.reported), COALESCE(p.banned, 0), r.said
                 FROM reports r LEFT JOIN players p ON p.id = r.reported ORDER BY r.id DESC LIMIT ?1",
            )?;
            let rows = st.query_map([limit], |r| {
                Ok(serde_json::json!({
                    "at": r.get::<_, i64>(0)?, "world": r.get::<_, String>(1)?, "by": r.get::<_, String>(2)?, "by_name": r.get::<_, String>(3)?,
                    "player": r.get::<_, String>(4)?, "name": r.get::<_, String>(5)?, "why": r.get::<_, String>(6)?,
                    "reporters": r.get::<_, i64>(7)?, "banned": r.get::<_, i64>(8)? != 0, "said": r.get::<_, String>(9)?,
                }))
            })?;
            Ok(serde_json::Value::Array(rows.collect::<rusqlite::Result<Vec<_>>>()?))
        })
        .await
    }

    /// A player banned (or let back): → whether there is such a player.
    pub async fn ban(&self, player: String, on: bool) -> anyhow::Result<bool> {
        self.call(move |c| c.execute("UPDATE players SET banned = ?2 WHERE id = ?1", params![player, on as i64]).map(|n| n > 0)).await
    }

    // ---- what the events have earned a player (events.rs `Feats` — docs/events/REWARDS.md)

    pub async fn feats(&self, player: String) -> anyhow::Result<crate::events::Feats> {
        // (what a room wrote a moment ago is on disk first)
        self.flush().await;
        self.call(move |c| {
            let s: Option<String> = c.query_row("SELECT data FROM feats WHERE player = ?1", [player], |r| r.get(0)).optional()?;
            Ok(s.and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default())
        })
        .await
    }

    /// A player's feats kept (written behind, with the rooms' things).
    pub fn put_feats(&self, player: &str, f: &crate::events::Feats) {
        DBM.queued.fetch_add(1, Relaxed);
        let _ = self.tx.send(Write::Feats(player.into(), serde_json::to_string(f).expect("feats")));
    }

    // ---- upkeep

    /// THE DATABASE COPIED to `to` as it stands (SQLite's `VACUUM INTO`: a whole, consistent file, made through a
    /// connection of its own — the rooms write on meanwhile). `to` must not exist.
    pub async fn backup_to(&self, to: std::path::PathBuf) -> anyhow::Result<()> {
        self.flush().await;
        let path = self.path.clone();
        tokio::task::spawn_blocking(move || -> anyhow::Result<()> {
            let c = Connection::open(path.as_path())?;
            c.busy_timeout(Duration::from_secs(30))?;
            c.execute("VACUUM INTO ?1", [to.to_string_lossy().as_ref()])?;
            Ok(())
        })
        .await?
    }

    /// The rows of rooms closed more than `days` ago, dropped (their stats have been read by then).
    pub async fn prune_closed(&self, days: u64) -> anyhow::Result<usize> {
        let before = now_ms().saturating_sub(days * 86_400_000) as i64;
        self.call(move |c| c.execute("DELETE FROM worlds WHERE closed IS NOT NULL AND closed < ?1", [before])).await
    }

    /// (the health page, the tests) the rooms closed so far.
    /// THE HEALTH PAGE's (health.rs, every 30 s): the file, and the players and rooms stored — by the tables' last
    /// rowid (no row is ever deleted from players; worlds' closed rooms are pruned: an upper bound), never a COUNT
    /// over the whole table; the time a trivial query takes (the database answering).
    pub fn file(&self) -> std::path::PathBuf {
        self.path.as_ref().clone()
    }

    pub async fn health_counts(&self) -> anyhow::Result<(i64, i64, f64)> {
        let t0 = std::time::Instant::now();
        self.call(move |c| {
            let p: i64 = c.query_row("SELECT COALESCE(MAX(rowid), 0) FROM players", [], |r| r.get(0))?;
            let w: i64 = c.query_row("SELECT COALESCE(MAX(rowid), 0) FROM worlds", [], |r| r.get(0))?;
            Ok((p, w, t0.elapsed().as_secs_f64() * 1000.0))
        })
        .await
    }

    pub async fn closed_count(&self) -> anyhow::Result<u32> {
        self.call(move |c| c.query_row("SELECT COUNT(*) FROM worlds WHERE closed IS NOT NULL", [], |r| r.get(0))).await
    }

    /// FRIENDS: the players `player` has shared a world with that wasn't public (a code passed between them).
    pub async fn is_friend(&self, player: String, other: String) -> anyhow::Result<bool> {
        if player == other {
            return Ok(true);
        }
        self.call(move |c| {
            c.query_row(
                "SELECT 1 FROM members a JOIN members b ON a.world = b.world JOIN worlds w ON w.id = a.world
                 WHERE a.player = ?1 AND b.player = ?2 AND w.visibility <> 'public' LIMIT 1",
                [player, other],
                |_| Ok(()),
            )
            .optional()
            .map(|o| o.is_some())
        })
        .await
    }

    /// The CLOSED FRIEND SESSIONS `player` may enter: hosted by a friend (above), not their own.
    pub async fn friends_worlds(&self, player: String) -> anyhow::Result<Vec<Session>> {
        self.call(move |c| {
            let mut st = c.prepare_cached(&format!(
                "{SESSION} WHERE w.visibility = 'friends' AND w.closed IS NULL AND w.owner <> ?1 AND w.owner IN (
                   SELECT b.player FROM members a JOIN members b ON a.world = b.world JOIN worlds x ON x.id = a.world
                   WHERE a.player = ?1 AND x.visibility <> 'public') ORDER BY w.created DESC LIMIT 100"
            ))?;
            let rows = st.query_map([player], session_row)?;
            rows.collect()
        })
        .await
    }
}

/// A world as a SESSION: the world, its kind (public / friends / invite / solo), its owner's name.
#[derive(Clone, Debug)]
pub struct Session {
    pub info: WorldInfo,
    pub vis: String,
    pub owner_name: String,
}

const SESSION: &str = "SELECT w.id, w.code, w.name, w.map, w.owner, w.rules, w.visibility, COALESCE(p.name, '') FROM worlds w LEFT JOIN players p ON p.id = w.owner";

fn session_row(r: &rusqlite::Row) -> rusqlite::Result<Session> {
    Ok(Session { info: world_row(r)?, vis: r.get(6)?, owner_name: r.get(7)? })
}

fn world_row(r: &rusqlite::Row) -> rusqlite::Result<WorldInfo> {
    let rules: String = r.get(5)?;
    Ok(WorldInfo {
        id: r.get(0)?,
        code: r.get(1)?,
        name: r.get(2)?,
        map: r.get(3)?,
        owner: r.get(4)?,
        // (a world made when a room held 16: ten now)
        rules: {
            let mut r = serde_json::from_str::<Rules>(&rules).unwrap_or_default();
            r.max_players = r.max_players.clamp(1, crate::world::MAX_ROOM);
            r
        },
        visibility: r.get(6)?,
    })
}

fn writer(conn: Arc<Mutex<Connection>>, rx: mpsc::Receiver<Write>) {
    let mut pending: HashMap<Key, Option<String>> = HashMap::new();
    let commit = |pending: &mut HashMap<Key, Option<String>>| {
        if pending.is_empty() {
            return;
        }
        let t0 = std::time::Instant::now();
        let rows = pending.len() as u64;
        let mut c = conn.lock().unwrap();
        let r = (|| -> rusqlite::Result<()> {
            let tx = c.transaction()?;
            {
                let mut put = tx.prepare_cached(
                    "INSERT INTO things (world, kind, id, data) VALUES (?1, ?2, ?3, ?4)
                     ON CONFLICT(world, kind, id) DO UPDATE SET data = excluded.data",
                )?;
                let mut del = tx.prepare_cached("DELETE FROM things WHERE world = ?1 AND kind = ?2 AND id = ?3")?;
                for ((w, k, id), d) in pending.iter() {
                    match d {
                        Some(d) => put.execute(params![w, k, id, d])?,
                        None => del.execute(params![w, k, id])?,
                    };
                }
            }
            tx.commit()
        })();
        match &r {
            Ok(()) => DBM.committed(rows, t0.elapsed()),
            Err(e) => {
                DBM.failed(e);
                tracing::error!("db write of {} rows failed: {e}", pending.len());
            }
        }
        pending.clear();
    };
    let mut last = std::time::Instant::now();
    loop {
        let got = rx.recv_timeout(Duration::from_millis(250));
        if matches!(got, Ok(Write::Put { .. } | Write::Del { .. } | Write::Report(_) | Write::Feats(..))) {
            DBM.taken.fetch_add(1, Relaxed);
        }
        match got {
            Ok(Write::Put { world, kind, id, data }) => {
                pending.insert((world, kind, id), Some(data));
            }
            Ok(Write::Del { world, kind, id }) => {
                pending.insert((world, kind, id), None);
            }
            Ok(Write::Report(r)) => {
                let c = conn.lock().unwrap();
                if let Err(e) = c.execute(
                    "INSERT INTO reports (at, world, reporter, reporter_name, reported, reported_name, why, said) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                    params![now_ms() as i64, r[0], r[1], r[2], r[3], r[4], r[5], r[6]],
                ) {
                    DBM.failed(&e);
                    tracing::error!("a report not kept: {e}");
                } else {
                    DBM.single();
                }
            }
            Ok(Write::Feats(player, data)) => {
                let c = conn.lock().unwrap();
                if let Err(e) = c.execute(
                    "INSERT INTO feats (player, data, updated) VALUES (?1, ?2, ?3) ON CONFLICT(player) DO UPDATE SET data = excluded.data, updated = excluded.updated",
                    params![player, data, now_ms() as i64],
                ) {
                    DBM.failed(&e);
                    tracing::error!("a player's feats not kept: {e}");
                } else {
                    DBM.single();
                }
            }
            Ok(Write::Flush(done)) => {
                commit(&mut pending);
                let _ = done.send(());
            }
            Err(mpsc::RecvTimeoutError::Timeout) => commit(&mut pending),
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                commit(&mut pending);
                return;
            }
        }
        // (a steady stream of writes never times out: commit every 250 ms anyway, or at 1000 rows)
        if pending.len() >= 1000 || last.elapsed() >= Duration::from_millis(250) {
            commit(&mut pending);
        }
        if pending.is_empty() {
            last = std::time::Instant::now();
        }
        DBM.pending.store(pending.len() as u64, Relaxed);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A player's rooms are found by the player's own index, never by a walk over every member (2026-12-11).
    #[test]
    fn a_players_rooms_by_index() {
        let path = std::env::temp_dir().join(format!("overhill-plan-{}.db", crate::util::rand_id(8)));
        let db = Db::open(&path).unwrap();
        let c = db.conn.lock().unwrap();
        let plan = |q: &str| -> String {
            let mut st = c.prepare(&format!("EXPLAIN QUERY PLAN {q}")).unwrap();
            let rows = st.query_map([], |r| r.get::<_, String>(3)).unwrap();
            rows.map(|r| r.unwrap()).collect::<Vec<_>>().join(" | ")
        };
        for q in [
            format!("{SESSION} JOIN members m ON m.world = w.id WHERE m.player = 'p' AND w.closed IS NULL ORDER BY m.joined DESC"),
            "SELECT 1 FROM members a JOIN members b ON a.world = b.world JOIN worlds w ON w.id = a.world WHERE a.player = 'p' AND b.player = 'q' AND w.visibility <> 'public' LIMIT 1".into(),
        ] {
            let p = plan(&q);
            assert!(p.contains("members_player"), "{q}\n  → {p}");
            assert!(!p.contains("SCAN m ") && !p.contains("SCAN a "), "{q}\n  → {p}");
        }
        drop(c);
        let _ = std::fs::remove_file(&path);
    }
}
