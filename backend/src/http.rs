//! THE HTTP API and the WebSocket upgrade (backend/README.md lists them).

use std::sync::Arc;

use axum::{
    Json, Router,
    extract::{
        FromRequestParts, Path, Query, State,
        ws::{Message, WebSocket, WebSocketUpgrade},
    },
    http::{StatusCode, request::Parts},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use futures_util::{SinkExt, StreamExt};
use serde::Deserialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tokio::sync::{mpsc, oneshot};

use crate::{
    App, catalog,
    db::{PlayerRow, Session},
    map::MAPS,
    proto, wire,
    util::{clean_name, hex, rand_code, rand_hex32, rand_id},
    world::{Cmd, Out, Rules, WorldHandle, WorldInfo},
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
    app.db
        .player_by_token(token_hash(token.trim()))
        .await?
        .map(Player)
        .ok_or(AppError(StatusCode::UNAUTHORIZED, "unknown player".into()))
}

pub fn router(app: Shared) -> Router {
    Router::new()
        .route("/health", get(|| async { "ok" }))
        .route("/v1/catalog", get(|| async { Json(catalog::catalog_json()) }))
        .route("/v1/players", post(create_player))
        .route("/v1/me", get(me).patch(rename))
        .route("/v1/saves/{player}", get(get_save).put(put_save))
        .route("/v1/worlds", get(list_worlds).post(create_world))
        .route("/v1/worlds/join", post(join_world))
        .route("/v1/worlds/{id}/enter", post(enter_world))
        .route("/v1/sessions/public", post(find_public))
        .route("/v1/sessions/friends", get(friends_sessions))
        .route("/v1/worlds/{id}/ws", get(ws))
        .layer(tower_http::cors::CorsLayer::permissive())
        .with_state(app)
}

#[derive(Deserialize)]
struct NameBody {
    name: String,
}

async fn create_player(State(app): State<Shared>, Json(b): Json<NameBody>) -> Res<Json<Value>> {
    let name = clean_name(&b.name, 20).ok_or(bad("a name is 1–20 characters"))?;
    let (id, token) = (rand_id(12), rand_hex32());
    app.db.create_player(id.clone(), name.clone(), token_hash(&token)).await?;
    Ok(Json(json!({ "id": id, "name": name, "token": token })))
}

async fn me(Player(p): Player) -> Json<PlayerRow> {
    Json(p)
}

async fn rename(State(app): State<Shared>, Player(p): Player, Json(b): Json<NameBody>) -> Res<Json<PlayerRow>> {
    let name = clean_name(&b.name, 20).ok_or(bad("a name is 1–20 characters"))?;
    app.db.rename_player(p.id.clone(), name.clone()).await?;
    Ok(Json(PlayerRow { id: p.id, name }))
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

/// FIND A PUBLIC SESSION (GTA's matchmaking): the public world with the most players in it that still has room; none
/// with anybody in — the newest empty one (two who look at once meet there); every one full, or none yet — a new one.
async fn find_public(State(app): State<Shared>, Player(p): Player) -> Res<Json<Value>> {
    let mut best: Option<(u32, Session)> = None;
    let mut empty: Option<Session> = None;
    for s in app.db.public_worlds().await? {
        let n = app.hub.online(&s.info.id).await;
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
            let info = WorldInfo { id: rand_id(10), code: rand_code(), name: "Public session".into(), map: "valley".into(), owner: p.id.clone(), rules: Rules::default() };
            let info = app.db.create_world(info, "public").await?;
            app.db.session(info.id).await?.ok_or(AppError(StatusCode::INTERNAL_SERVER_ERROR, "the session went".into()))?
        }
    };
    app.db.add_member(s.info.id.clone(), p.id).await?;
    Ok(Json(world_json(&app, &s).await))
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
    let name = clean_name(&b.name, 32).ok_or(bad("a world's name is 1–32 characters"))?;
    if !MAPS.contains(&b.map.as_str()) && !(cfg!(debug_assertions) && b.map == "flat") {
        return Err(bad("no such map"));
    }
    let vis = kind_of(b.visibility.as_deref())?;
    let mut rules = b.rules.unwrap_or_default();
    rules.max_players = if vis == "solo" { 1 } else { rules.max_players.clamp(1, 16) };
    rules.claim_min_r = rules.claim_min_r.clamp(4.0, 40.0);
    rules.claim_max_r = rules.claim_max_r.clamp(rules.claim_min_r, 120.0);
    rules.claims_per_player = rules.claims_per_player.clamp(1, 4);
    let info = WorldInfo { id: rand_id(10), code: rand_code(), name, map: b.map, owner: p.id, rules };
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
    let world = app.hub.get(&app.db, &app.maps, &id).await?.ok_or(AppError(StatusCode::NOT_FOUND, "no such world".into()))?;
    Ok(up.max_message_size(256 * 1024).on_upgrade(move |s| conn(s, world, p)))
}

/// One player's connection: their messages in, the world's out.
async fn conn(socket: WebSocket, world: WorldHandle, p: PlayerRow) {
    let (out_tx, mut out_rx) = mpsc::channel::<Out>(512);
    let (reply, joined) = oneshot::channel();
    let (mut sink, mut stream) = socket.split();
    if world.tx.send(Cmd::Join { pid: p.id.clone(), name: p.name.clone(), tx: out_tx, reply }).await.is_err() {
        return;
    }
    let sid = match joined.await {
        Ok(Ok(sid)) => sid,
        Ok(Err(why)) => {
            let _ = sink.send(Message::Close(Some(axum::extract::ws::CloseFrame { code: 4000, reason: why.into() }))).await;
            return;
        }
        Err(_) => return,
    };
    'conn: loop {
        tokio::select! {
            out = out_rx.recv() => {
                // (everything queued goes out in one write: feed them all, flush once)
                let mut next = out;
                loop {
                    match next {
                        Some(Out::Event(b) | Out::Bin(b)) => if sink.feed(Message::Binary(b)).await.is_err() { break 'conn },
                        Some(Out::Close(why)) => {
                            let _ = sink.send(Message::Close(Some(axum::extract::ws::CloseFrame { code: 4001, reason: why.into() }))).await;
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
                    if b.first() == Some(&proto::TAG_POSE) {
                        if let Some((t, ents)) = proto::parse_pose_t(&b)
                            && world.tx.send(Cmd::Pose { sid, t, ents }).await.is_err() { break }
                    } else if let Some(env) = wire::decode_intent(&b) {
                        if world.tx.send(Cmd::Msg { sid, env }).await.is_err() { break }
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
    }
    let _ = world.tx.send(Cmd::Leave { sid }).await;
}
