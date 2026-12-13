//! THE HTTP API and the WebSocket upgrade (backend/README.md lists them).

use std::{
    collections::HashMap,
    net::{IpAddr, SocketAddr},
    sync::{Arc, Mutex, atomic::Ordering::Relaxed},
    time::{Duration, Instant},
};

use axum::{
    Json, Router,
    extract::{
        ConnectInfo, FromRequestParts, Path, Query, State,
        ws::{Message, WebSocket, WebSocketUpgrade},
    },
    http::{HeaderValue, StatusCode, request::Parts},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use futures_util::{SinkExt, StreamExt};
use serde::Deserialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tokio::sync::{mpsc, oneshot};

use crate::{
    App, catalog, health,
    db::{PlayerRow, Session},
    filter,
    map::MAPS,
    proto,
    stats::Stats,
    udp::{Attach, Got, Link, Pkt, Udp},
    wire,
    util::{clean_name, hex, rand_code, rand_hex32, rand_id},
    world::{Cmd, MAX_ROOM, Out, Rules, WorldHandle, WorldInfo},
};

type Shared = Arc<App>;

pub struct AppError(StatusCode, String);

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        (self.0, Json(json!({ "error": self.1 }))).into_response()
    }
}

impl From<anyhow::Error> for AppError {
    fn from(e: anyhow::Error) -> AppError {
        tracing::error!("{e:#}");
        AppError(StatusCode::INTERNAL_SERVER_ERROR, "server error".into())
    }
}

fn bad(msg: &str) -> AppError {
    AppError(StatusCode::BAD_REQUEST, msg.into())
}

type Res<T> = Result<T, AppError>;

pub fn token_hash(token: &str) -> String {
    hex(&Sha256::digest(token.as_bytes()))
}

/// The player a request is from (`Authorization: Bearer <token>`).
pub struct Player(pub PlayerRow);

impl FromRequestParts<Shared> for Player {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, app: &Shared) -> Res<Player> {
        let token = parts
            .headers
            .get("authorization")
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.strip_prefix("Bearer "))
            .ok_or(AppError(StatusCode::UNAUTHORIZED, "sign in first".into()))?;
        player_of(app, token).await
    }
}

async fn player_of(app: &Shared, token: &str) -> Res<Player> {
    let p = app.db.player_by_token(token_hash(token.trim())).await?.ok_or(AppError(StatusCode::UNAUTHORIZED, "unknown player".into()))?;
    if p.banned {
        return Err(AppError(StatusCode::FORBIDDEN, "this account is banned".into()));
    }
    Ok(Player(p))
}

/// WHO ASKS (their address): the socket's — or, behind our own proxy (Caddy on the loopback), the last address it
/// wrote in `X-Forwarded-For`. Never a header a stranger sent us directly.
pub struct Caller(pub IpAddr);

impl FromRequestParts<Shared> for Caller {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, _: &Shared) -> Res<Caller> {
        let peer = parts.extensions.get::<ConnectInfo<SocketAddr>>().map(|c| c.0.ip());
        let Some(peer) = peer else { return Ok(Caller(IpAddr::from([127, 0, 0, 1]))) };
        if peer.is_loopback()
            && let Some(f) = parts.headers.get("x-forwarded-for").and_then(|v| v.to_str().ok())
            && let Some(ip) = f.rsplit(',').next().and_then(|a| a.trim().parse().ok())
        {
            return Ok(Caller(ip));
        }
        Ok(Caller(peer))
    }
}

/// HOW OFTEN ONE ADDRESS MAY ASK (2026-11-30 — ready for strangers): new accounts and matchmaking, the two requests
/// that make rows. A bucket an address and a kind: `per_min` a minute, as many at once. (A school's Chromebooks share
/// an address: the limits are a classroom's worth, not a player's. The load test raises them — its bots are one address.)
#[derive(Default)]
pub struct Gate {
    seen: Mutex<HashMap<(IpAddr, u8), (f32, Instant)>>,
}

impl Gate {
    /// May `ip` do `kind` now?
    pub fn pass(&self, ip: IpAddr, kind: u8, per_min: u32, now: Instant) -> bool {
        let cap = per_min as f32;
        let mut m = self.seen.lock().unwrap();
        // (the book kept small: addresses not heard from for ten minutes forgotten once it has grown)
        if m.len() > 20_000 {
            m.retain(|_, (_, at)| now.saturating_duration_since(*at).as_secs() < 600);
        }
        let (tokens, at) = m.entry((ip, kind)).or_insert((cap, now));
        *tokens = (*tokens + now.saturating_duration_since(*at).as_secs_f32() * cap / 60.0).min(cap);
        *at = now;
        if *tokens >= 1.0 {
            *tokens -= 1.0;
            true
        } else {
            false
        }
    }
}

const GATE_SIGNUP: u8 = 0;
const GATE_FIND: u8 = 1;
const GATE_RTC: u8 = 2;

fn gate(app: &Shared, ip: IpAddr, kind: u8) -> Res<()> {
    let per_min = if kind == GATE_SIGNUP { app.limits.signups_per_min } else { app.limits.finds_per_min };
    // (a game asks again only when its channel is lost: as many as matchmaking's)
    if app.gate.pass(ip, kind, per_min, Instant::now()) {
        Ok(())
    } else {
        app.stats.refused.fetch_add(1, Relaxed);
        Err(AppError(StatusCode::TOO_MANY_REQUESTS, "too many requests — wait a minute".into()))
    }
}

/// DRAINING (a restart on its way): nobody new is let in — who's in plays on, and their own lines come back.
fn open_door(app: &Shared) -> Res<()> {
    if app.draining.load(Relaxed) {
        return Err(AppError(StatusCode::SERVICE_UNAVAILABLE, "The server is restarting for an update — try again in a minute".into()));
    }
    Ok(())
}

/// WHOEVER RUNS THE SERVER (`Authorization: Bearer <OVERHILL_ADMIN>`): the reports, a ban. No token set: no such pages.
pub struct Admin;

impl FromRequestParts<Shared> for Admin {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, app: &Shared) -> Res<Admin> {
        let want = app.limits.admin.as_deref().filter(|t| t.len() >= 16).ok_or(AppError(StatusCode::NOT_FOUND, "not found".into()))?;
        let got = parts.headers.get("authorization").and_then(|v| v.to_str().ok()).and_then(|v| v.strip_prefix("Bearer ")).unwrap_or("");
        // (compared by their hashes: no telling by the time it takes how much of the token was right)
        if token_hash(got) == token_hash(want) { Ok(Admin) } else { Err(AppError(StatusCode::UNAUTHORIZED, "not for you".into())) }
    }
}

/// The pages allowed to call the API (`OVERHILL_ORIGINS`: a list; a `*` stands for one label or more of a host —
/// `https://*.crazygames.com`). None named: any page (development) — the API takes a token in a header, never a cookie.
fn cors(origins: &[String]) -> tower_http::cors::CorsLayer {
    use tower_http::cors::{AllowOrigin, Any, CorsLayer};
    if origins.is_empty() {
        return CorsLayer::permissive();
    }
    let list: Vec<String> = origins.to_vec();
    CorsLayer::new()
        .allow_methods(Any)
        .allow_headers(Any)
        .allow_origin(AllowOrigin::predicate(move |o: &HeaderValue, _| o.to_str().is_ok_and(|o| list.iter().any(|want| origin_matches(want, o)))))
}

pub fn origin_matches(want: &str, origin: &str) -> bool {
    match want.split_once('*') {
        None => want == origin,
        // (the star: something, and nothing that leaves the host — no slash, no at-sign)
        Some((head, tail)) => {
            origin.len() > head.len() + tail.len() && origin.starts_with(head) && origin.ends_with(tail) && {
                let mid = &origin[head.len()..origin.len() - tail.len()];
                !mid.is_empty() && mid.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '.')
            }
        }
    }
}

pub fn router(app: Shared) -> Router {
    Router::new()
        // THE HEALTH PAGE AND ITS API (health.rs): the page for anyone (it holds no figures), the figures behind the
        // admin token; the liveness and readiness probes for machines; /monitor the players' page by another name
        .route("/health", get(health::page))
        .route("/healthz", get(health::healthz))
        .route("/api/health/login", post(health::login))
        .route("/api/health/logout", post(health::logout))
        .route("/api/health/system", get(health::api_system))
        .route("/api/health/history", get(health::api_history))
        .route("/api/health/stream", get(health::api_stream))
        // THE MONITOR (2026-12-13 — the user: "only 2 urls": /health and /monitor): the page for anyone (no figures in it),
        // the players' games and the rooms behind the admin token; each game's report in (reports.rs — plain text, no
        // preflight: from CrazyGames' frame as from our own page)
        .route("/monitor", get(monitor_page))
        .route("/api/monitor", get(monitor_api))
        .route("/v1/report", post(report).layer(axum::extract::DefaultBodyLimit::max(16 * 1024)))
        .route("/v1/status", get(status))
        .route("/v1/catalog", get(|| async { Json(catalog::catalog_json()) }))
        .route("/v1/players", post(create_player))
        .route("/v1/me", get(me).patch(rename))
        .route("/v1/me/rewards", get(my_rewards))
        .route("/v1/me/look", axum::routing::put(my_look))
        .route("/v1/saves/{player}", get(get_save).put(put_save))
        .route("/v1/worlds", get(list_worlds).post(create_world))
        .route("/v1/worlds/join", post(join_world))
        .route("/v1/worlds/{id}/enter", post(enter_world))
        .route("/v1/sessions/public", post(find_public))
        .route("/v1/sessions/friends", get(friends_sessions))
        .route("/v1/worlds/{id}/ws", get(ws))
        .route("/v1/worlds/{id}/rtc", post(rtc))
        .route("/v1/admin/reports", get(admin_reports))
        .route("/v1/admin/ban", post(admin_ban))
        .route("/v1/admin/event", post(admin_event))
        .layer(cors(&app.limits.origins))
        // (every request counted by its route — health.rs; outermost, so the refused and the preflights count too)
        .layer(axum::middleware::from_fn_with_state(app.clone(), health::track))
        .with_state(app)
}

#[derive(Deserialize)]
struct NameBody {
    name: String,
}

/// A name as it may be shown: the player's own — or, if it holds a word a public game can't show (filter.rs), one of
/// ours ("Ranger 4821"); the game shows what comes back.
fn shown_name(name: String) -> String {
    if filter::bad(&name) { filter::fallback_name() } else { name }
}

async fn create_player(State(app): State<Shared>, Caller(ip): Caller, Json(b): Json<NameBody>) -> Res<Json<Value>> {
    gate(&app, ip, GATE_SIGNUP)?;
    let name = shown_name(clean_name(&b.name, 20).ok_or(bad("a name is 1–20 characters"))?);
    let (id, token) = (rand_id(12), rand_hex32());
    app.db.create_player(id.clone(), name.clone(), token_hash(&token)).await?;
    Ok(Json(json!({ "id": id, "name": name, "token": token })))
}

async fn me(Player(p): Player) -> Json<PlayerRow> {
    Json(p)
}

async fn rename(State(app): State<Shared>, Player(p): Player, Json(b): Json<NameBody>) -> Res<Json<PlayerRow>> {
    let name = shown_name(clean_name(&b.name, 20).ok_or(bad("a name is 1–20 characters"))?);
    app.db.rename_player(p.id.clone(), name.clone()).await?;
    Ok(Json(PlayerRow { id: p.id, name, banned: false }))
}

/// WHAT THE EVENTS HAVE EARNED YOU (docs/events/REWARDS.md): played, won (and of which kind: race, climb, king, hide),
/// the rewards unlocked (their ids — proto/events.json names them), the title and gear worn.
async fn my_rewards(State(app): State<Shared>, Player(p): Player) -> Res<Json<crate::events::Feats>> {
    Ok(Json(app.db.feats(p.id).await?))
}

#[derive(Deserialize)]
struct LookBody {
    #[serde(default)]
    title: String,
    #[serde(default)]
    gear: Vec<String>,
}

/// WORN, chosen outside a session (the garage on the title screen; in a session the room's `wear` does it, and
/// everyone sees): a title ("": none) and gear — each must be unlocked.
async fn my_look(State(app): State<Shared>, Player(p): Player, Json(b): Json<LookBody>) -> Res<Json<crate::events::Feats>> {
    let mut f = app.db.feats(p.id.clone()).await?;
    f.wear(&b.title, &b.gear).map_err(|e| bad(&e))?;
    app.db.put_feats(&p.id, &f);
    Ok(Json(f))
}

fn own(p: &PlayerRow, id: &str) -> Res<()> {
    if p.id == id { Ok(()) } else { Err(AppError(StatusCode::FORBIDDEN, "not your save".into())) }
}

async fn get_save(State(app): State<Shared>, Player(p): Player, Path(id): Path<String>) -> Res<Response> {
    own(&p, &id)?;
    match app.db.get_save(id).await? {
        Some(s) => Ok(([("content-type", "application/json")], s).into_response()),
        None => Ok(AppError(StatusCode::NOT_FOUND, "no save".into()).into_response()),
    }
}

/// `save.ts`' Progress, as it is (an object with `v`), ≤ 64 KB.
async fn put_save(State(app): State<Shared>, Player(p): Player, Path(id): Path<String>, Json(v): Json<Value>) -> Res<StatusCode> {
    own(&p, &id)?;
    if !v.is_object() || v.get("v").is_none() {
        return Err(bad("a save is an object with a version (v)"));
    }
    let s = v.to_string();
    if s.len() > 64 * 1024 {
        return Err(bad("that save is too big"));
    }
    app.db.put_save(id, s).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn world_json(app: &Shared, s: &Session) -> Value {
    let w = &s.info;
    json!({ "id": w.id, "code": w.code, "name": w.name, "map": w.map, "owner": w.owner, "rules": w.rules,
            "online": app.hub.online(&w.id).await, "visibility": s.vis, "owner_name": s.owner_name })
}

async fn session_json(app: &Shared, id: &str) -> Res<Json<Value>> {
    let s = app.db.session(id.to_string()).await?.ok_or(AppError(StatusCode::NOT_FOUND, "no such world".into()))?;
    Ok(Json(world_json(app, &s).await))
}

async fn list_worlds(State(app): State<Shared>, Player(p): Player) -> Res<Json<Value>> {
    let mut out = vec![];
    for s in app.db.worlds_of(p.id).await? {
        out.push(world_json(&app, &s).await);
    }
    Ok(Json(Value::Array(out)))
}

/// THE SESSION KINDS (GTA Online's): PUBLIC — anyone is put in one (FIND A PUBLIC SESSION); FRIENDS — a closed friend
/// session, open to the host's friends (the players they've shared a world with by its code); INVITE — by its code only;
/// SOLO — yours alone (one player).
const KINDS: [&str; 4] = ["public", "friends", "invite", "solo"];

fn kind_of(v: Option<&str>) -> Res<&'static str> {
    let v = v.unwrap_or("invite");
    KINDS.iter().copied().find(|k| *k == v).ok_or(bad("no such kind of session"))
}

/// FIND A PUBLIC SESSION (GTA's matchmaking): the public room with the most players in it — or on their way to it —
/// that still has room; none with anybody in — the newest empty one (two who look at once meet there); every one full,
/// or none yet — a new one. The seat is HELD for them till their socket comes (`Hub::hold`): the eleventh to look gets
/// a new room, not a full one. (Rooms nobody has been in for 2 minutes are closed — `Hub::sweep` — and never listed.)
async fn find_public(State(app): State<Shared>, Caller(ip): Caller, Player(p): Player) -> Res<Json<Value>> {
    open_door(&app)?;
    gate(&app, ip, GATE_FIND)?;
    let now = Instant::now();
    let mut best: Option<(u32, Session)> = None;
    let mut empty: Option<Session> = None;
    // (never back into a room they were put out of)
    let kicked = app.db.kicked_from(p.id.clone()).await?;
    for s in app.db.public_worlds().await? {
        if kicked.contains(&s.info.id) {
            continue;
        }
        let n = app.hub.filling(&s.info.id, now).await;
        if n >= s.info.rules.max_players {
            continue;
        }
        if n == 0 {
            empty.get_or_insert(s);
        } else if best.as_ref().is_none_or(|(m, _)| n > *m) {
            best = Some((n, s));
        }
    }
    let s = match best.map(|(_, s)| s).or(empty) {
        Some(s) => s,
        None => {
            let info = WorldInfo { id: rand_id(10), code: rand_code(), name: "Public session".into(), map: "valley".into(), owner: p.id.clone(), rules: Rules::default(), visibility: "public".into() };
            let info = app.db.create_world(info, "public").await?;
            app.db.session(info.id).await?.ok_or(AppError(StatusCode::INTERNAL_SERVER_ERROR, "the session went".into()))?
        }
    };
    app.hub.hold(&s.info.id, &p.id, now);
    app.db.add_member(s.info.id.clone(), p.id).await?;
    Ok(Json(world_json(&app, &s).await))
}

/// "The session is full", said plainly (a room holds `max` — ten): to whoever isn't in it already (one who is may be
/// coming back — a reload, a dropped line: the room itself lets their old connection go).
async fn room_for(app: &Shared, s: &Session, pid: &str, member: bool) -> Res<()> {
    open_door(app)?;
    if app.db.is_kicked(s.info.id.clone(), pid.to_string()).await? {
        return Err(AppError(StatusCode::FORBIDDEN, "You were kicked from that session".into()));
    }
    let n = app.hub.online(&s.info.id).await;
    if !member && n >= s.info.rules.max_players {
        return Err(AppError(StatusCode::CONFLICT, format!("That session is full ({n} / {})", s.info.rules.max_players)));
    }
    Ok(())
}

/// The CLOSED FRIEND SESSIONS you may enter — your friends' — with who's in each now.
async fn friends_sessions(State(app): State<Shared>, Player(p): Player) -> Res<Json<Value>> {
    let mut out = vec![];
    for s in app.db.friends_worlds(p.id).await? {
        out.push(world_json(&app, &s).await);
    }
    Ok(Json(Value::Array(out)))
}

/// INTO A SESSION by its id: a public one — anyone; a friends' — the host's friends; an invite-only or solo one — only
/// who's in it already (its code is the way in: JOIN).
async fn enter_world(State(app): State<Shared>, Player(p): Player, Path(id): Path<String>) -> Res<Json<Value>> {
    let s = app.db.session(id.clone()).await?.ok_or(AppError(StatusCode::NOT_FOUND, "no such world".into()))?;
    let member = app.db.is_member(id.clone(), p.id.clone()).await?;
    let ok = member
        || s.vis == "public"
        || (s.vis == "friends" && app.db.is_friend(p.id.clone(), s.info.owner.clone()).await?);
    if !ok {
        return Err(AppError(StatusCode::FORBIDDEN, if s.vis == "solo" { "that's a solo session".into() } else { "you need its code".into() }));
    }
    room_for(&app, &s, &p.id, member).await?;
    app.db.add_member(id, p.id).await?;
    Ok(Json(world_json(&app, &s).await))
}

#[derive(Deserialize)]
struct NewWorld {
    name: String,
    #[serde(default = "valley")]
    map: String,
    #[serde(default)]
    rules: Option<Rules>,
    /// public / friends / invite (the default) / solo
    #[serde(default)]
    visibility: Option<String>,
}

fn valley() -> String {
    "valley".into()
}

async fn create_world(State(app): State<Shared>, Player(p): Player, Json(b): Json<NewWorld>) -> Res<Json<Value>> {
    open_door(&app)?;
    let name = clean_name(&b.name, 32).ok_or(bad("a world's name is 1–32 characters"))?;
    if filter::bad(&name) {
        return Err(bad("pick another name for the session"));
    }
    if !MAPS.contains(&b.map.as_str()) && !(cfg!(debug_assertions) && b.map == "flat") {
        return Err(bad("no such map"));
    }
    let vis = kind_of(b.visibility.as_deref())?;
    let mut rules = b.rules.unwrap_or_default();
    rules.max_players = if vis == "solo" { 1 } else { rules.max_players.clamp(1, MAX_ROOM) };
    rules.claim_min_r = rules.claim_min_r.clamp(4.0, 40.0);
    rules.claim_max_r = rules.claim_max_r.clamp(rules.claim_min_r, 120.0);
    rules.claims_per_player = rules.claims_per_player.clamp(1, 4);
    let info = WorldInfo { id: rand_id(10), code: rand_code(), name, map: b.map, owner: p.id, rules, visibility: vis.into() };
    let w = app.db.create_world(info, vis).await?;
    session_json(&app, &w.id).await
}

#[derive(Deserialize)]
struct Code {
    code: String,
}

async fn join_world(State(app): State<Shared>, Player(p): Player, Json(b): Json<Code>) -> Res<Json<Value>> {
    let code = b.code.trim().to_uppercase();
    let w = app.db.world_by_code(code).await?.ok_or(AppError(StatusCode::NOT_FOUND, "no world with that code".into()))?;
    let s = app.db.session(w.id.clone()).await?.ok_or(AppError(StatusCode::NOT_FOUND, "no world with that code".into()))?;
    if s.vis == "solo" && s.info.owner != p.id {
        return Err(AppError(StatusCode::FORBIDDEN, "that's a solo session".into()));
    }
    let member = app.db.is_member(w.id.clone(), p.id.clone()).await?;
    room_for(&app, &s, &p.id, member).await?;
    app.db.add_member(w.id.clone(), p.id).await?;
    Ok(Json(world_json(&app, &s).await))
}

#[derive(Deserialize)]
struct WsQuery {
    /// (browsers can't set headers on a WebSocket: the token comes in the query)
    token: String,
}

async fn ws(State(app): State<Shared>, Path(id): Path<String>, Query(q): Query<WsQuery>, up: WebSocketUpgrade) -> Res<Response> {
    let Player(p) = player_of(&app, &q.token).await?;
    if !app.db.is_member(id.clone(), p.id.clone()).await? {
        return Err(AppError(StatusCode::FORBIDDEN, "join the world with its code first".into()));
    }
    if app.db.is_kicked(id.clone(), p.id.clone()).await? {
        return Err(AppError(StatusCode::FORBIDDEN, "you were kicked from this session".into()));
    }
    let world = app.hub.get(&app.db, &app.maps, &id).await?.ok_or(AppError(StatusCode::NOT_FOUND, "no such world".into()))?;
    // (the seat matchmaking held for them: the room counts them itself from here)
    app.hub.arrived(&id, &p.id);
    // (what the events have earned them: the room keeps it while they're in)
    let feats = app.db.feats(p.id.clone()).await?;
    let stats = app.stats.clone();
    let udp = app.udp.clone().map(|u| (u, format!("{id}/{}", p.id)));
    // (the game's largest message is a few hundred bytes: 32 KB is far more than it ever sends)
    // (and it reads them into 8 KB, not the 128 KB the library keeps by default: 120 KB a player less — 2 000 players'
    //  worth is 240 MB)
    Ok(up.max_message_size(32 * 1024).read_buffer_size(8 * 1024).on_upgrade(move |s| conn(s, world, p, feats, stats, udp)))
}

/// THE POSES OVER UDP (udp.rs): the game's offer for a data channel (its SDP, the body) → the server's answer (its SDP).
/// The player must be in the session now — the channel joins their live connection. 404: the server has no UDP port
/// (the game stays on its WebSocket).
async fn rtc(State(app): State<Shared>, Caller(ip): Caller, Player(p): Player, Path(id): Path<String>, body: String) -> Res<Response> {
    let Some(udp) = app.udp.clone() else { return Err(AppError(StatusCode::NOT_FOUND, "no UDP here".into())) };
    // (a loopback address — the developer's, or a box not told its public one — is no use to a game elsewhere)
    if udp.public().ip().is_loopback() && !ip.is_loopback() {
        return Err(AppError(StatusCode::NOT_FOUND, "no UDP here".into()));
    }
    gate(&app, ip, GATE_RTC)?;
    if body.len() > 16 * 1024 {
        return Err(bad("a bad offer"));
    }
    match udp.offer(&format!("{id}/{}", p.id), &body).await {
        Ok(answer) => Ok(([(axum::http::header::CONTENT_TYPE, "application/sdp")], answer).into_response()),
        Err(why) => Err(AppError(StatusCode::CONFLICT, why)),
    }
}

/// A socket's SENDS, RATE-LIMITED (2026-11-30 — docs/NEXT_coop.md §3: ready for strangers): the game sends 30 poses a
/// second (20 till 2026-12-03) and a handful of intents; a client that sends more is not the game. Each kind has a
/// bucket — poses 45 a second (a burst of 70), everything else 40 (a burst of 80: the room's own "slow down" answers at 30) — and what
/// comes over is DROPPED here, before it can fill the room's queue, which every player in the room shares. A flood —
/// FLOOD frames dropped, the count draining at 20 a second — and the connection is let go ("too many messages").
struct Limits {
    pose: f32,
    msg: f32,
    strikes: f32,
    at: Instant,
}

const POSE_RATE: f32 = 45.0;
const POSE_BURST: f32 = 70.0;
const INTENT_RATE: f32 = 40.0;
const INTENT_BURST: f32 = 80.0;
const FLOOD: f32 = 200.0;

impl Limits {
    fn new(now: Instant) -> Limits {
        Limits { pose: POSE_BURST, msg: INTENT_BURST, strikes: 0.0, at: now }
    }

    /// May this frame go on? (false: dropped — `flooding` says whether to let them go)
    fn take(&mut self, pose: bool, now: Instant) -> bool {
        let dt = now.saturating_duration_since(self.at).as_secs_f32();
        self.at = now;
        self.pose = (self.pose + dt * POSE_RATE).min(POSE_BURST);
        self.msg = (self.msg + dt * INTENT_RATE).min(INTENT_BURST);
        self.strikes = (self.strikes - dt * 20.0).max(0.0);
        let b = if pose { &mut self.pose } else { &mut self.msg };
        if *b >= 1.0 {
            *b -= 1.0;
            true
        } else {
            self.strikes += 1.0;
            false
        }
    }

    fn flooding(&self) -> bool {
        self.strikes > FLOOD
    }
}

/// GOODBYE (2026-11-30): the close frame with its reason, and then the player's own frames READ AND DROPPED until their
/// game closes too (or 2 s go by). Dropped at once, a socket with their unread poses in it is torn down with a reset
/// (Linux and Windows both), and the reset can take the close frame with it: a kicked or flooding player saw only "the
/// connection is gone", never why (tests/flow.rs ready_for_strangers, on Windows).
async fn goodbye(sink: &mut futures_util::stream::SplitSink<WebSocket, Message>, stream: &mut futures_util::stream::SplitStream<WebSocket>, code: u16, reason: &str) {
    let _ = sink.send(Message::Close(Some(axum::extract::ws::CloseFrame { code, reason: reason.to_string().into() }))).await;
    let _ = tokio::time::timeout(std::time::Duration::from_secs(2), async {
        while let Some(Ok(m)) = stream.next().await {
            if matches!(m, Message::Close(_)) {
                break;
            }
        }
    })
    .await;
}

/// One player's connection: their messages in, the world's out.
async fn conn(socket: WebSocket, world: WorldHandle, p: PlayerRow, feats: crate::events::Feats, stats: Arc<Stats>, udp: Option<(Arc<Udp>, String)>) {
    let (out_tx, mut out_rx) = mpsc::channel::<Out>(512);
    let (reply, joined) = oneshot::channel();
    let (mut sink, mut stream) = socket.split();
    // THE POSES OVER UDP (udp.rs): ready for the game's offer before it's welcomed — it asks the moment it is
    let reg = udp.as_ref().map(|(u, key)| u.register(key));
    let unreg = |ufrags: &[String]| {
        if let (Some((u, key)), Some((id, _))) = (&udp, &reg) {
            u.unregister(key, *id, ufrags);
        }
    };
    if world.tx.send(Cmd::Join { pid: p.id.clone(), name: p.name.clone(), feats, tx: out_tx, reply }).await.is_err() {
        unreg(&[]);
        return;
    }
    let sid = match joined.await {
        Ok(Ok(sid)) => sid,
        Ok(Err(why)) => {
            unreg(&[]);
            goodbye(&mut sink, &mut stream, 4000, &why).await;
            return;
        }
        Err(_) => {
            unreg(&[]);
            return;
        }
    };
    stats.conns.fetch_add(1, Relaxed);
    let mut limits = Limits::new(Instant::now());
    // (a channel the game may open beside this socket — the poses go on it while it's live, on the socket the moment
    //  it isn't)
    let (mut attach_rx, reg_id) = match reg {
        Some((id, rx)) => (Some(rx), id),
        None => (None, 0),
    };
    let mut link: Option<Link> = None;
    let mut link_rx: Option<mpsc::Receiver<Pkt>> = None;
    let mut ufrags: Vec<String> = vec![];
    // (what the room was last told: whether this player's poses go over UDP)
    let mut on_udp = false;
    let mut check = Instant::now();
    'conn: loop {
        // (the channel's clock — str0m's next timeout —, and a look every 250 ms whether it has gone quiet)
        let wake = match &link {
            Some(l) => l.at.min(check + Duration::from_millis(250)),
            None => Instant::now() + Duration::from_secs(3600),
        };
        let mut got: Option<Got> = None;
        tokio::select! {
            a = async { match attach_rx.as_mut() { Some(r) => r.recv().await, None => std::future::pending().await } } => match a {
                Some(Attach { link: l, rx }) => {
                    // (a new channel — the game reconnected it: the old one forgotten)
                    if let (Some((u, _)), Some(old)) = (&udp, link.take()) {
                        u.unregister_link(&old.ufrag);
                    }
                    ufrags.push(l.ufrag.clone());
                    link = Some(l);
                    link_rx = Some(rx);
                }
                None => attach_rx = None,
            },
            pkt = async { match link_rx.as_mut() { Some(r) => r.recv().await, None => std::future::pending().await } } => match (pkt, link.as_mut()) {
                (Some(pkt), Some(l)) => {
                    stats.udp_in.fetch_add(1, Relaxed);
                    got = Some(l.input(pkt, Instant::now()));
                }
                _ => got = Some(Got { dead: true, ..Default::default() }),
            },
            _ = tokio::time::sleep_until(wake.into()) => {
                let now = Instant::now();
                check = now;
                if let Some(l) = link.as_mut() {
                    got = Some(if now >= l.at { l.tick(now) } else { Got::default() });
                }
            },
            out = out_rx.recv() => {
                // (everything queued goes out in one write: feed them all, flush once)
                let mut next = out;
                loop {
                    match next {
                        Some(Out::Bin(b)) if on_udp && link.as_mut().is_some_and(|l| l.send(&b, Instant::now())) => {
                            stats.udp_out.fetch_add(1, Relaxed);
                            stats.frames_out.fetch_add(1, Relaxed);
                            stats.bytes_out.fetch_add(b.len() as u64, Relaxed);
                        }
                        Some(Out::Event(b) | Out::Bin(b)) => {
                            stats.frames_out.fetch_add(1, Relaxed);
                            stats.bytes_out.fetch_add(b.len() as u64, Relaxed);
                            if sink.feed(Message::Binary(b)).await.is_err() { break 'conn }
                        }
                        Some(Out::Close(why)) => {
                            goodbye(&mut sink, &mut stream, 4001, &why).await;
                            break 'conn;
                        }
                        None => break 'conn,
                    }
                    match out_rx.try_recv() {
                        Ok(o) => next = Some(o),
                        Err(_) => break,
                    }
                }
                if sink.flush().await.is_err() { break }
            },
            msg = stream.next() => match msg {
                Some(Ok(Message::Binary(b))) => {
                    stats.frames_in.fetch_add(1, Relaxed);
                    stats.bytes_in.fetch_add(b.len() as u64, Relaxed);
                    let now = Instant::now();
                    let pose = b.first() == Some(&proto::TAG_POSE);
                    if !limits.take(pose, now) {
                        stats.dropped.fetch_add(1, Relaxed);
                        if limits.flooding() {
                            stats.flooders.fetch_add(1, Relaxed);
                            tracing::warn!("player {} let go: flooding", p.id);
                            goodbye(&mut sink, &mut stream, 4002, "too many messages").await;
                            break;
                        }
                        continue;
                    }
                    if pose {
                        if let Some((t, ents)) = proto::parse_pose_t(&b)
                            && world.tx.send(Cmd::Pose { sid, t, ents, at: now }).await.is_err() { break }
                    } else if let Some(env) = wire::decode_intent(&b) {
                        if world.tx.send(Cmd::Msg { sid, env, at: now }).await.is_err() { break }
                    } else {
                        let e = wire::encode_ev(&json!({ "t": "err", "req": null, "msg": "a message the server can't read — update the game" }));
                        if sink.send(Message::Binary(e.into())).await.is_err() { break }
                    }
                }
                // (text: not spoken here — everything is binary)
                Some(Ok(Message::Text(_))) => {}
                Some(Ok(Message::Close(_))) | None | Some(Err(_)) => break,
                Some(Ok(_)) => {}
            },
        }
        // WHAT THE CHANNEL BROUGHT: its poses into the room as the socket's are (the same limits); over for good, or
        // quiet, or heard again: the room told where this player's poses go now
        if let Some(g) = got {
            let now = Instant::now();
            for f in g.frames {
                stats.frames_in.fetch_add(1, Relaxed);
                stats.bytes_in.fetch_add(f.len() as u64, Relaxed);
                // (only poses come this way: an intent must arrive, and it comes on the socket)
                if f.first() != Some(&proto::TAG_POSE) {
                    continue;
                }
                if !limits.take(true, now) {
                    stats.dropped.fetch_add(1, Relaxed);
                    if limits.flooding() {
                        stats.flooders.fetch_add(1, Relaxed);
                        tracing::warn!("player {} let go: flooding", p.id);
                        goodbye(&mut sink, &mut stream, 4002, "too many messages").await;
                        break 'conn;
                    }
                    continue;
                }
                if let Some((t, ents)) = proto::parse_pose_t(&f)
                    && world.tx.send(Cmd::Pose { sid, t, ents, at: now }).await.is_err() { break 'conn }
            }
            if g.dead {
                if let (Some((u, _)), Some(old)) = (&udp, link.take()) {
                    u.unregister_link(&old.ufrag);
                }
                link_rx = None;
            }
            let live = link.as_mut().is_some_and(|l| !l.quiet(now));
            if live != on_udp {
                on_udp = live;
                stats.udp_players.fetch_add(if live { 1 } else { u64::MAX }, Relaxed);
                if world.tx.send(Cmd::Udp { sid, on: live }).await.is_err() { break 'conn }
            }
        }
    }
    if on_udp {
        stats.udp_players.fetch_sub(1, Relaxed);
    }
    if let Some((u, key)) = &udp {
        u.unregister(key, reg_id, &ufrags);
    }
    stats.conns.fetch_sub(1, Relaxed);
    let _ = world.tx.send(Cmd::Leave { sid }).await;
}

// ---- the health page

/// The process's memory in use (MB) — Linux's /proc; elsewhere not known.
fn rss_mb() -> Option<f64> {
    let s = std::fs::read_to_string("/proc/self/statm").ok()?;
    let pages: f64 = s.split_whitespace().nth(1)?.parse().ok()?;
    Some(pages * 4096.0 / 1_048_576.0)
}

/// THE SERVER AS IT STANDS (`GET /v1/status` — the health page reads it, the load test, a monitor): the rooms with
/// anyone in and the players in them, the last whole minute's waits (a message for its room: `queue`; a room's tick
/// behind its 50 ms: `late`; the tick's work: `tick` — p50 / p99 / max, ms) and traffic (`minute`: null in the first
/// minute; `running`: the minute under way, so far), the totals since the start.
async fn status(State(app): State<Shared>) -> Json<Value> {
    let (rooms, players, loaded) = app.hub.counts().await;
    let st = &app.stats;
    let closed = app.db.closed_count().await.unwrap_or(0);
    Json(json!({
        "ok": true,
        "version": env!("CARGO_PKG_VERSION"),
        "pid": std::process::id(),
        "uptime_s": app.started.elapsed().as_secs(),
        "draining": app.draining.load(Relaxed),
        "rooms": rooms,
        "players": players,
        "room_size": MAX_ROOM,
        "worlds_loaded": loaded,
        "sockets": st.conns.load(Relaxed),
        "udp": json!({ "on": app.udp.is_some(), "players": st.udp_players.load(Relaxed), "in": st.udp_in.load(Relaxed), "out": st.udp_out.load(Relaxed) }),
        "rss_mb": rss_mb(),
        "minute": st.minute(),
        "running": st.running(Instant::now()),
        "totals": {
            "joins": st.joins.load(Relaxed),
            "rooms_closed": closed,
            "frames_dropped": st.dropped.load(Relaxed),
            "flooders": st.flooders.load(Relaxed),
            "requests_refused": st.refused.load(Relaxed),
        },
    }))
}

/// THE REPORTS (the newest 200; `reporters`: how many different players have reported that one).
async fn admin_reports(State(app): State<Shared>, _: Admin) -> Res<Json<Value>> {
    Ok(Json(app.db.reports(200).await?))
}

#[derive(Deserialize)]
struct BanBody {
    player: String,
    #[serde(default = "yes")]
    on: bool,
}

fn yes() -> bool {
    true
}

/// A player banned (`on` false: let back). Their next request is refused; the room they're in lets them go when their
/// line next drops (a kick does it at once).
async fn admin_ban(State(app): State<Shared>, _: Admin, Json(b): Json<BanBody>) -> Res<Json<Value>> {
    if !app.db.ban(b.player.clone(), b.on).await? {
        return Err(AppError(StatusCode::NOT_FOUND, "no such player".into()));
    }
    Ok(Json(json!({ "player": b.player, "banned": b.on })))
}

#[derive(Deserialize)]
struct EventBody {
    world: String,
    /// Seconds from now.
    #[serde(default)]
    r#in: u32,
    /// A drop race's offer (docs/events/DROP.md — on its own clock), not the next of the others.
    #[serde(default)]
    drop: bool,
    /// (a harness) the kind it will be — a public room's own call, played kind by kind; else any but the last.
    #[serde(default)]
    kind: Option<crate::events::Pick>,
    /// (… and on this course — its index in proto/events.json)
    #[serde(default)]
    course: Option<usize>,
}

/// A room's NEXT EVENT due in `in` seconds (whoever runs the server: an event now, for a room that's waiting; the
/// harness). The room calls it as it would have by itself — a public room with two in it.
async fn admin_event(State(app): State<Shared>, _: Admin, Json(b): Json<EventBody>) -> Res<Json<Value>> {
    let world = app.hub.get(&app.db, &app.maps, &b.world).await?.ok_or(AppError(StatusCode::NOT_FOUND, "no such world".into()))?;
    let _ = world.tx.send(Cmd::EventIn { ticks: b.r#in.min(3600) * 20, drop: b.drop, kind: b.kind.and_then(|k| k.kind()), course: b.course }).await;
    Ok(Json(json!({ "world": b.world, "in": b.r#in, "drop": b.drop })))
}

/// THE MONITOR PAGE (`GET /monitor`): the players' games and the rooms, for a person (its figures behind the sign-in).
async fn monitor_page() -> axum::response::Html<&'static str> {
    axum::response::Html(include_str!("monitor.html"))
}

/// The monitor's figures: the rooms now, the players' games (reports.rs), the players' reports of each other.
async fn monitor_api(State(app): State<Shared>, _: health::HealthAdmin) -> Json<Value> {
    let (rooms, players, loaded) = app.hub.counts().await;
    let sizes = app.hub.room_sizes().await;
    let flagged = app.db.reports(50).await.unwrap_or(Value::Null);
    let r = app.reports.clone();
    let games = tokio::task::spawn_blocking(move || r.view(400)).await.unwrap_or(Value::Null);
    Json(json!({ "rooms": rooms, "players": players, "room_size": MAX_ROOM, "worlds_loaded": loaded, "room_sizes": sizes, "uptime_s": app.started.elapsed().as_secs(), "version": env!("CARGO_PKG_VERSION"), "games": games, "flagged": flagged }))
}

/// A GAME'S REPORT (reports.rs): 204, or 400 / 429.
async fn report(State(app): State<Shared>, Caller(ip): Caller, body: axum::body::Bytes) -> StatusCode {
    match app.reports.take(ip, &String::from_utf8_lossy(&body)) {
        Ok(()) => StatusCode::NO_CONTENT,
        Err("too many") => StatusCode::TOO_MANY_REQUESTS,
        Err(_) => StatusCode::BAD_REQUEST,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn origins_match_by_name_or_star() {
        assert!(origin_matches("https://play.example.com", "https://play.example.com"));
        assert!(!origin_matches("https://play.example.com", "https://play.example.com.evil.io"));
        assert!(origin_matches("https://*.crazygames.com", "https://games.crazygames.com"));
        assert!(origin_matches("https://*.crazygames.com", "https://a.b.crazygames.com"));
        assert!(!origin_matches("https://*.crazygames.com", "https://crazygames.com"));
        assert!(!origin_matches("https://*.crazygames.com", "https://evil.io/x.crazygames.com"));
        assert!(!origin_matches("https://*.crazygames.com", "http://games.crazygames.com"));
    }

    #[test]
    fn an_address_is_held_to_its_rate() {
        let g = Gate::default();
        let (a, b) = (IpAddr::from([10, 0, 0, 1]), IpAddr::from([10, 0, 0, 2]));
        let t0 = Instant::now();
        // 6 a minute: six at once, the seventh refused; another address is its own; ten seconds on, one more
        assert!((0..6).all(|_| g.pass(a, 0, 6, t0)));
        assert!(!g.pass(a, 0, 6, t0));
        assert!(g.pass(b, 0, 6, t0));
        assert!(g.pass(a, 1, 6, t0), "another kind is its own bucket");
        assert!(g.pass(a, 0, 6, t0 + std::time::Duration::from_secs(10)));
        assert!(!g.pass(a, 0, 6, t0 + std::time::Duration::from_secs(10)));
    }

    #[test]
    fn a_socket_is_held_to_its_rate() {
        let t0 = Instant::now();
        let mut l = Limits::new(t0);
        // the game's own pace — 30 poses a second for a minute (two of them in one frame now and then: a hitch), an
        // intent with every fifth — never drops one
        let mut dropped = 0;
        for k in 0..1800u32 {
            let now = t0 + std::time::Duration::from_micros(33_333 * (k as u64 / 2 * 2) + if k % 2 == 1 && k % 40 == 1 { 0 } else { 33_333 * (k as u64 % 2) });
            dropped += !l.take(true, now) as u32;
            if k % 5 == 0 {
                dropped += !l.take(false, now) as u32;
            }
        }
        assert_eq!(dropped, 0);
        assert!(!l.flooding());
        // a thousand at once: all but the burst dropped, and they are let go
        let now = t0 + std::time::Duration::from_secs(61);
        let through = (0..1000).filter(|_| l.take(true, now)).count();
        assert!(through <= POSE_BURST as usize, "{through}");
        assert!(l.flooding());
    }
}
