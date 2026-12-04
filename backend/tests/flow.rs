//! Two players over real HTTP and WebSockets: sign up, make and join a world, see each other drive, fell a tree,
//! haul the logs in the trailer, claim land, stock it, build, get raided while away, and find it all still there
//! after the server restarts.

use std::{path::PathBuf, time::Duration};

use futures_util::{SinkExt, StreamExt};
use overhill_server::{
    Config, Server,
    proto::{self, Entity},
    wire,
    start,
};
use serde_json::{Value, json};
use tokio_tungstenite::{MaybeTlsStream, WebSocketStream, connect_async, tungstenite::Message};

type Ws = WebSocketStream<MaybeTlsStream<tokio::net::TcpStream>>;

async fn server(db: &std::path::Path) -> Server {
    start(Config::new("127.0.0.1:0".parse().unwrap(), db.to_path_buf(), PathBuf::from("no-maps-here"))).await.unwrap()
}

struct Http {
    base: String,
    c: reqwest::Client,
}

impl Http {
    async fn post(&self, path: &str, token: Option<&str>, body: Value) -> (u16, Value) {
        let mut r = self.c.post(format!("{}{path}", self.base)).json(&body);
        if let Some(t) = token {
            r = r.bearer_auth(t);
        }
        let res = r.send().await.unwrap();
        (res.status().as_u16(), res.json().await.unwrap_or(Value::Null))
    }
    async fn get(&self, path: &str, token: &str) -> (u16, Value) {
        let res = self.c.get(format!("{}{path}", self.base)).bearer_auth(token).send().await.unwrap();
        (res.status().as_u16(), res.json().await.unwrap_or(Value::Null))
    }
    async fn put(&self, path: &str, token: &str, body: Value) -> u16 {
        self.c.put(format!("{}{path}", self.base)).bearer_auth(token).json(&body).send().await.unwrap().status().as_u16()
    }
}

struct Client {
    ws: Ws,
    sid: u32,
    welcome: Value,
    req: u32,
    /// Events that came while waiting for an answer (`ask`), for `until`.
    backlog: std::collections::VecDeque<Value>,
}

impl Client {
    async fn connect(addr: &str, world: &str, token: &str) -> Client {
        let (ws, _) = connect_async(format!("ws://{addr}/v1/worlds/{world}/ws?token={token}")).await.unwrap();
        let mut c = Client { ws, sid: 0, welcome: Value::Null, req: 0, backlog: Default::default() };
        let w = c.until("welcome").await;
        c.sid = w["you"]["sid"].as_u64().unwrap() as u32;
        c.welcome = w;
        c
    }

    /// The next text event of type `t` (others skipped).
    async fn until(&mut self, t: &str) -> Value {
        while let Some(v) = self.backlog.pop_front() {
            if v["t"] == t {
                return v;
            }
        }
        let t = t.to_string();
        tokio::time::timeout(Duration::from_secs(5), async {
            loop {
                if let Some(v) = self.next_event().await
                    && v["t"] == t
                {
                    return v;
                }
            }
        })
        .await
        .unwrap_or_else(|_| panic!("no {t} event"))
    }

    /// The next frame as an event (None: a poses frame, skipped).
    async fn next_event(&mut self) -> Option<Value> {
        match self.ws.next().await.expect("closed").expect("ws") {
            Message::Binary(b) if b.first() != Some(&proto::TAG_POSES) => Some(wire::decode_ev(&b).expect("an event the schema reads")),
            Message::Text(_) => panic!("the server sent text"),
            _ => None,
        }
    }

    /// The next poses frame.
    async fn poses(&mut self) -> Vec<(u16, Vec<Entity>)> {
        tokio::time::timeout(Duration::from_secs(5), async {
            loop {
                if let Message::Binary(b) = self.ws.next().await.expect("closed").expect("ws")
                    && b.first() == Some(&proto::TAG_POSES)
                {
                    return proto::parse_poses(&b).expect("poses frame").1;
                }
            }
        })
        .await
        .expect("no poses")
    }

    /// Sends an intent and waits for its answer: Ok(()) or Err(message).
    async fn ask(&mut self, mut msg: Value) -> Result<(), String> {
        self.req += 1;
        let req = self.req;
        msg["req"] = json!(req);
        self.ws.send(Message::Binary(wire::encode_intent(&msg).unwrap().into())).await.unwrap();
        tokio::time::timeout(Duration::from_secs(5), async {
            loop {
                if let Some(v) = self.next_event().await {
                    if v["req"] == json!(req) {
                        return if v["t"] == "ok" { Ok(()) } else { Err(v["msg"].as_str().unwrap_or("").to_string()) };
                    }
                    self.backlog.push_back(v);
                }
            }
        })
        .await
        .expect("no answer")
    }

    async fn at(&mut self, x: f32, z: f32, trailer: bool) {
        let mut e = vec![Entity::new(0, 1, proto::FLAG_TELEPORT, [x, 0.0, z], [0.0, 0.0, 0.0, 1.0])];
        if trailer {
            e.push(Entity::new(2, proto::KIND_TRAILER, 2, [x, 0.0, z - 5.0], [0.0, 0.0, 0.0, 1.0]));
        }
        self.ws.send(Message::Binary(proto::pose_frame(&e).into())).await.unwrap();
    }
}

#[tokio::test]
async fn two_players_build_and_raid() {
    let db = std::env::temp_dir().join(format!("overhill-flow-{}.db", overhill_server::util::rand_id(8)));
    let srv = server(&db).await;
    let addr = srv.addr.to_string();
    let http = Http { base: format!("http://{addr}"), c: reqwest::Client::new() };

    // ---- accounts, saves, worlds
    let (s, a) = http.post("/v1/players", None, json!({ "name": "Asha" })).await;
    assert_eq!(s, 200);
    let (_, b) = http.post("/v1/players", None, json!({ "name": "Ravi" })).await;
    let (at, bt) = (a["token"].as_str().unwrap().to_string(), b["token"].as_str().unwrap().to_string());
    let aid = a["id"].as_str().unwrap();
    assert_eq!(http.post("/v1/players", None, json!({ "name": "  " })).await.0, 400);
    assert_eq!(http.get("/v1/me", "nope").await.0, 401);

    let save = json!({ "v": 1, "map": "valley", "car": "gwagen", "x": 1.0, "z": 2.0, "heading": 0.0, "hour": 9.0 });
    assert_eq!(http.put(&format!("/v1/saves/{aid}"), &at, save.clone()).await, 204);
    assert_eq!(http.get(&format!("/v1/saves/{aid}"), &at).await, (200, save));
    assert_eq!(http.get(&format!("/v1/saves/{aid}"), &bt).await.0, 403);

    let (s, w) = http.post("/v1/worlds", Some(&at), json!({ "name": "Over the ridge", "map": "flat" })).await;
    assert_eq!(s, 200, "{w}");
    let (wid, code) = (w["id"].as_str().unwrap().to_string(), w["code"].as_str().unwrap().to_string());
    assert_eq!(http.post("/v1/worlds", Some(&at), json!({ "name": "x", "map": "moon" })).await.0, 400);
    // ravi isn't a member until he joins with the code
    assert!(connect_async(format!("ws://{addr}/v1/worlds/{wid}/ws?token={bt}")).await.is_err());
    let (s, _) = http.post("/v1/worlds/join", Some(&bt), json!({ "code": code.to_lowercase() })).await;
    assert_eq!(s, 200);
    let (_, list) = http.get("/v1/worlds", &bt).await;
    assert_eq!(list[0]["id"], json!(wid));
    let (_, cat) = http.get("/v1/catalog", &bt).await;
    assert!(cat["pieces"].as_array().unwrap().len() > 20);

    // ---- into the world: see each other
    let mut ca = Client::connect(&addr, &wid, &at).await;
    let mut cb = Client::connect(&addr, &wid, &bt).await;
    let j = ca.until("joined").await;
    assert_eq!(j["name"], "Ravi");
    ca.at(150.0, 100.0, true).await;
    cb.at(300.0, 300.0, false).await;
    let seen = loop {
        let p = cb.poses().await;
        if let Some(e) = p.iter().filter(|(s, _)| *s as u32 == ca.sid).flat_map(|(_, es)| es).find(|e| e.slot == 2) {
            break *e;
        }
    };
    assert_eq!(seen.kind, proto::KIND_TRAILER);
    assert_eq!(seen.p, [150.0, 0.0, 95.0]);

    // ---- gather: fell a tree, logs into the trailer
    ca.ask(json!({ "t": "cut_tree", "tree": 41, "x": 152.0, "z": 100.0, "h": 24.0 })).await.unwrap();
    let drop = cb.until("drop").await["drop"].clone();
    assert_eq!(drop["qty"], 6);
    ca.ask(json!({ "t": "pick", "drop": drop["id"], "to": "trailer" })).await.unwrap();
    assert_eq!(cb.ask(json!({ "t": "cut_tree", "tree": 41, "x": 152.0, "z": 100.0, "h": 16.0 })).await.unwrap_err(), "that tree is already down");

    // ---- claim, stock, build
    ca.at(100.0, 100.0, true).await;
    ca.ask(json!({ "t": "claim", "x": 100.0, "z": 100.0, "r": 20.0 })).await.unwrap();
    let claim = cb.until("claim").await["claim"].clone();
    let cid = claim["id"].as_str().unwrap().to_string();
    assert_eq!(claim["owner_name"], "Asha");
    ca.ask(json!({ "t": "deposit", "claim": cid, "from": "trailer", "bag": { "wood": 6, "stone": 0, "metal": 0 } })).await.unwrap();
    ca.ask(json!({ "t": "place", "kind": "wall_log", "x": 104.0, "y": 0.0, "z": 100.0, "rot": 1.57, "variant": 0 })).await.unwrap();
    let piece = cb.until("piece").await["piece"].clone();
    assert_eq!(piece["kind"], "wall_log");
    ca.ask(json!({ "t": "pave", "mat": "dirt", "x": 100.0, "z": 96.0, "r": 2.0 })).await.unwrap();
    ca.ask(json!({ "t": "shape", "op": "flatten", "x": 96.0, "z": 100.0, "r": 4.0, "strength": 1.0, "y": 0.5 })).await.unwrap();
    assert!(!cb.until("cells").await["cells"].as_array().unwrap().is_empty());

    // ---- the guard: ravi can't take while asha is home; she drives off; he raids
    cb.at(110.0, 110.0, false).await;
    let e = cb.ask(json!({ "t": "take", "claim": cid, "to": "carry", "bag": { "wood": 2, "stone": 0, "metal": 0 } })).await.unwrap_err();
    assert!(e.contains("guarded"), "{e}");
    ca.at(800.0, 800.0, true).await;
    // (the first guard event is the claim's own: on)
    while cb.until("guard").await["on"] != false {}
    cb.ask(json!({ "t": "take", "claim": cid, "to": "carry", "bag": { "wood": 2, "stone": 0, "metal": 0 } })).await.unwrap();
    let raid = ca.until("raid").await;
    assert_eq!(raid["by_name"], "Ravi");
    assert_eq!(raid["bag"]["wood"], 2);
    assert_eq!(cb.ask(json!({ "t": "take", "claim": cid, "to": "carry", "bag": { "wood": 1, "stone": 0, "metal": 0 } })).await.unwrap_err(), "the stockpile is empty");
    cb.ask(json!({ "t": "cut_tree", "tree": 42, "x": 112.0, "z": 110.0, "h": 8.0 })).await.unwrap();
    let logs = cb.until("drop").await["drop"]["id"].clone();
    cb.ask(json!({ "t": "pick", "drop": logs, "to": "carry" })).await.unwrap(); // (2 in hand + the tree's 2: full)
    assert_eq!(cb.ask(json!({ "t": "mine", "node": "rock:9", "x": 110.0, "z": 112.0, "size": 4 })).await.unwrap_err(), "your hands are full");

    // ---- restart: it's all still there
    drop_clients(ca, cb).await;
    srv.stop().await;
    let srv = server(&db).await;
    let addr = srv.addr.to_string();
    let ca = Client::connect(&addr, &wid, &at).await;
    let st = &ca.welcome["state"];
    assert_eq!(st["claims"][0]["id"], json!(cid));
    assert_eq!(st["claims"][0]["stock"]["wood"], 0, "6 in, 4 for the wall, 2 raided");
    assert_eq!(st["pieces"][0]["kind"], "wall_log");
    let mut stumps: Vec<u64> = st["stumps"].as_array().unwrap().iter().map(|s| s["tree"].as_u64().unwrap()).collect();
    stumps.sort();
    assert_eq!(stumps, [41, 42]);
    assert_eq!(st["paint"][0][1][0]["mat"], "dirt");
    assert!(!st["cells"][0][1].as_array().unwrap().is_empty());
    let cb = Client::connect(&addr, &wid, &bt).await;
    assert_eq!(cb.welcome["inv"]["carry"]["wood"], 4);
    drop_clients(ca, cb).await;
    srv.stop().await;
    let _ = std::fs::remove_file(&db);
}

async fn drop_clients(mut a: Client, mut b: Client) {
    let _ = a.ws.close(None).await;
    let _ = b.ws.close(None).await;
    tokio::time::sleep(Duration::from_millis(100)).await;
}

/// A player signed up: (id, token).
async fn sign_up(http: &Http, name: &str) -> (String, String) {
    let (s, p) = http.post("/v1/players", None, json!({ "name": name })).await;
    assert_eq!(s, 200, "{p}");
    (p["id"].as_str().unwrap().to_string(), p["token"].as_str().unwrap().to_string())
}

/// TEN A ROOM, ROOMS THAT COME AND GO (docs/NEXT_coop.md §1): the eleventh to look for a public session gets a new
/// room; a room by its code says it's full; a public room nobody has been in for two minutes is closed — the clock
/// moved on by hand (`Hub::sweep` takes it).
#[tokio::test]
async fn ten_a_room_and_rooms_that_close() {
    use std::time::Instant;
    let db = std::env::temp_dir().join(format!("overhill-rooms-{}.db", overhill_server::util::rand_id(8)));
    let srv = server(&db).await;
    let addr = srv.addr.to_string();
    let http = Http { base: format!("http://{addr}"), c: reqwest::Client::new() };

    // ---- five look at once (nobody's socket is up yet): four are sent to one room, the fifth to a new one
    let mut tokens = vec![];
    let mut rooms = vec![];
    for k in 0..5 {
        let (_, t) = sign_up(&http, &format!("P{k}")).await;
        let (s, w) = http.post("/v1/sessions/public", Some(&t), json!({})).await;
        assert_eq!(s, 200, "{w}");
        assert_eq!(w["rules"]["max_players"], 4, "a room holds four");
        assert_eq!(w["visibility"], "public");
        rooms.push(w["id"].as_str().unwrap().to_string());
        tokens.push(t);
    }
    assert!(rooms[..4].iter().all(|r| *r == rooms[0]), "the first four share a room: {rooms:?}");
    assert_ne!(rooms[4], rooms[0], "the fifth gets a new one");

    // ---- the four come in: all there, each in a bay of their own; a fifth socket is told the session is full
    let mut clients = vec![];
    for t in &tokens[..4] {
        clients.push(Client::connect(&addr, &rooms[0], t).await);
    }
    let last = clients.last().unwrap();
    assert_eq!(last.welcome["state"]["players"].as_array().unwrap().len(), 4);
    // (the sixth looks: the first room is full, the fifth's has a seat held — they meet there)
    let (_, t12) = sign_up(&http, "P5").await;
    let (_, w) = http.post("/v1/sessions/public", Some(&t12), json!({})).await;
    assert_eq!(w["id"], json!(rooms[4]), "the fullest room with a seat left");
    // (straight at the full room by its id: refused, plainly)
    let (s, e) = http.post(&format!("/v1/worlds/{}/enter", rooms[0]), Some(&t12), json!({})).await;
    assert_eq!(s, 409);
    assert!(e["error"].as_str().unwrap().contains("full (4 / 4)"), "{e}");

    // ---- by its code: a room made for 16 holds four; one made for two is full at two
    let (_, big) = http.post("/v1/worlds", Some(&tokens[0]), json!({ "name": "Big", "map": "flat", "rules": { "max_players": 16 } })).await;
    assert_eq!(big["rules"]["max_players"], 4);
    let (_, duo) = http.post("/v1/worlds", Some(&tokens[0]), json!({ "name": "Duo", "map": "flat", "rules": { "max_players": 2 } })).await;
    let (duo_id, code) = (duo["id"].as_str().unwrap().to_string(), duo["code"].as_str().unwrap().to_string());
    let (_, ta) = sign_up(&http, "Asha").await;
    let (_, tb) = sign_up(&http, "Ravi").await;
    assert_eq!(http.post("/v1/worlds/join", Some(&ta), json!({ "code": code })).await.0, 200);
    let d0 = Client::connect(&addr, &duo_id, &tokens[0]).await;
    let d1 = Client::connect(&addr, &duo_id, &ta).await;
    let (s, e) = http.post("/v1/worlds/join", Some(&tb), json!({ "code": code })).await;
    assert_eq!(s, 409, "{e}");
    assert!(e["error"].as_str().unwrap().contains("full"), "{e}");
    // (one of the two, already in, may ask again — a reload)
    assert_eq!(http.post("/v1/worlds/join", Some(&ta), json!({ "code": code })).await.0, 200);
    drop_clients(d0, d1).await;

    // ---- everyone leaves the first room: still there a minute on, closed after two
    for mut c in clients {
        let _ = c.ws.close(None).await;
    }
    tokio::time::sleep(Duration::from_millis(200)).await;
    let hub = &srv.app.hub;
    let now = Instant::now();
    assert!(hub.sweep(&srv.app.db, now).await.unwrap().is_empty(), "just emptied: kept");
    assert!(hub.sweep(&srv.app.db, now + Duration::from_secs(60)).await.unwrap().is_empty(), "a minute empty: kept");
    let closed = hub.sweep(&srv.app.db, now + Duration::from_secs(121)).await.unwrap();
    assert!(closed.contains(&rooms[0]), "two minutes empty: closed — {closed:?}");
    assert_eq!(srv.app.db.closed_count().await.unwrap() as usize, closed.len());
    // (gone for everyone: not entered, no socket, not found again — the next to look gets another room)
    assert_eq!(http.post(&format!("/v1/worlds/{}/enter", rooms[0]), Some(&tokens[1]), json!({})).await.0, 404);
    assert!(connect_async(format!("ws://{addr}/v1/worlds/{}/ws?token={}", rooms[0], tokens[1])).await.is_err());
    let (_, w) = http.post("/v1/sessions/public", Some(&tokens[1]), json!({})).await;
    assert_ne!(w["id"], json!(rooms[0]));
    // (a room by its code is never swept: the friends' worlds are kept)
    assert_eq!(http.post(&format!("/v1/worlds/{duo_id}/enter"), Some(&tokens[0]), json!({})).await.0, 200);
    // (a room somebody is in is never closed, however long)
    let stay = Client::connect(&addr, w["id"].as_str().unwrap(), &tokens[1]).await;
    let closed = hub.sweep(&srv.app.db, Instant::now() + Duration::from_secs(3600)).await.unwrap();
    assert!(!closed.contains(&w["id"].as_str().unwrap().to_string()));
    drop(stay);
    srv.stop().await;
    let _ = std::fs::remove_file(&db);
}

/// READY FOR STRANGERS (docs/NEXT_coop.md §3): names read (a bad one replaced), an address's sign-ups and matchmaking
/// held to a rate, a socket's flood cut off, a vote puts a player out of a public session and matchmaking sends them
/// elsewhere, a report kept for whoever runs the server, a ban; the database copied; a draining stop tells everyone
/// and lets them go at its end.
#[tokio::test]
async fn ready_for_strangers() {
    let db = std::env::temp_dir().join(format!("overhill-strangers-{}.db", overhill_server::util::rand_id(8)));
    let mut cfg = Config::new("127.0.0.1:0".parse().unwrap(), db.clone(), PathBuf::from("no-maps-here"));
    cfg.limits.signups_per_min = 8;
    cfg.limits.finds_per_min = 30;
    cfg.limits.admin = Some("an-admin-token-of-some-length".into());
    let srv = start(cfg).await.unwrap();
    let addr = srv.addr.to_string();
    let http = Http { base: format!("http://{addr}"), c: reqwest::Client::new() };

    // ---- names: a bad one is replaced by one of ours; an innocent one kept
    let (s, p) = http.post("/v1/players", None, json!({ "name": "xX_fuck_Xx" })).await;
    assert_eq!(s, 200);
    assert!(p["name"].as_str().unwrap().starts_with("Ranger "), "{p}");
    let (ia, ta) = sign_up(&http, "Asha").await;
    let (ib, tb) = sign_up(&http, "Ravi").await;
    let (ic, tc) = sign_up(&http, "Meera").await;
    let (id, td) = sign_up(&http, "Dev").await;
    let renamed = http.c.patch(format!("{}/v1/me", http.base)).bearer_auth(&ta).json(&json!({ "name": "sh1t head" })).send().await.unwrap().json::<Value>().await.unwrap();
    assert!(renamed["name"].as_str().unwrap().starts_with("Ranger "), "{renamed}");
    assert_eq!(http.post("/v1/worlds", Some(&ta), json!({ "name": "b!tch valley", "map": "flat" })).await.0, 400);

    // ---- the rate an address may sign up at: 8 a minute here — five are in, three more pass, the next is refused
    for k in 0..3 {
        assert_eq!(http.post("/v1/players", None, json!({ "name": format!("Extra {k}") })).await.0, 200);
    }
    let (s, e) = http.post("/v1/players", None, json!({ "name": "One too many" })).await;
    assert_eq!(s, 429, "{e}");

    // ---- four strangers in a public session
    let mut room = String::new();
    for t in [&ta, &tb, &tc, &td] {
        let (s, w) = http.post("/v1/sessions/public", Some(t), json!({})).await;
        assert_eq!(s, 200, "{w}");
        room = w["id"].as_str().unwrap().to_string();
    }
    let mut a = Client::connect(&addr, &room, &ta).await;
    let mut b = Client::connect(&addr, &room, &tb).await;
    let mut c = Client::connect(&addr, &room, &tc).await;
    let mut d = Client::connect(&addr, &room, &td).await;
    assert_eq!(a.welcome["world"]["visibility"], "public");

    // ---- chat (2026-12-03: typed chat among strangers too): read — a bad word and a link starred out; the same line
    //      again refused; a quick phrase reaches the others; said too fast: "slow down"
    d.ask(json!({ "t": "chat", "text": "go to free-skins.com you ass" })).await.unwrap();
    let ch = b.until("chat").await;
    assert_eq!((ch["sid"].as_u64(), ch["name"].as_str(), ch["text"].as_str()), (Some(d.sid as u64), Some("Dev"), Some("go to *** you ***")));
    assert!(d.ask(json!({ "t": "chat", "text": "GO TO FREE-SKINS.COM YOU ASS" })).await.unwrap_err().contains("just said"));
    assert!(d.ask(json!({ "t": "chat", "text": "x".repeat(141) })).await.unwrap_err().contains("too long"));
    assert!(d.ask(json!({ "t": "chat", "text": "   " })).await.is_err());
    a.ask(json!({ "t": "say", "phrase": 2 })).await.unwrap();
    let said = b.until("said").await;
    assert_eq!((said["sid"].as_u64(), said["phrase"].as_u64()), (Some(a.sid as u64), Some(2)));
    assert!(a.ask(json!({ "t": "say", "phrase": 99 })).await.is_err());
    a.ask(json!({ "t": "say", "phrase": 1 })).await.unwrap();
    a.ask(json!({ "t": "say", "phrase": 1 })).await.unwrap();
    assert!(a.ask(json!({ "t": "say", "phrase": 1 })).await.unwrap_err().contains("slow down"));

    // ---- a report: kept, once
    b.ask(json!({ "t": "report", "sid": d.sid, "why": "griefing" })).await.unwrap();
    assert!(b.ask(json!({ "t": "report", "sid": d.sid, "why": "name" })).await.is_err());
    c.ask(json!({ "t": "report", "sid": d.sid, "why": "cheating" })).await.unwrap();

    // ---- a vote: of the three others two must want D out — one vote is told to all, the second puts D out
    a.ask(json!({ "t": "kick", "sid": d.sid })).await.unwrap();
    let v = c.until("vote").await;
    assert_eq!((v["sid"].as_u64(), v["votes"].as_u64(), v["need"].as_u64()), (Some(d.sid as u64), Some(1), Some(2)));
    assert!(a.ask(json!({ "t": "kick", "sid": a.sid })).await.is_err(), "not yourself");
    b.ask(json!({ "t": "kick", "sid": d.sid })).await.unwrap();
    assert!(c.until("notice").await["text"].as_str().unwrap().contains("Dev was voted out"));
    // (D's socket is closed with the reason; D can't come back; matchmaking sends D to another room)
    let closed = tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            match d.ws.next().await {
                Some(Ok(Message::Close(f))) => return f.map(|f| f.reason.to_string()).unwrap_or_default(),
                Some(Ok(_)) => continue,
                _ => return String::new(),
            }
        }
    })
    .await
    .unwrap();
    assert!(closed.contains("kicked"), "{closed:?}");
    tokio::time::sleep(Duration::from_millis(400)).await; // (the kick's row is written behind)
    assert_eq!(http.post(&format!("/v1/worlds/{room}/enter"), Some(&td), json!({})).await.0, 403);
    assert!(connect_async(format!("ws://{addr}/v1/worlds/{room}/ws?token={td}")).await.is_err());
    let (_, w) = http.post("/v1/sessions/public", Some(&td), json!({})).await;
    assert_ne!(w["id"], json!(room), "matchmaking sends the kicked elsewhere");

    // ---- whoever runs the server: the reports (not without the token), a ban
    assert_eq!(http.get("/v1/admin/reports", "nope").await.0, 401);
    let (s, reports) = http.get("/v1/admin/reports", "an-admin-token-of-some-length").await;
    assert_eq!(s, 200);
    let rs = reports.as_array().unwrap();
    assert_eq!(rs.len(), 2, "{reports}");
    assert!(rs.iter().all(|r| r["player"] == json!(id) && r["name"] == "Dev" && r["reporters"] == 2));
    assert!(rs.iter().any(|r| r["by"] == json!(ib) && r["why"] == "griefing") && rs.iter().any(|r| r["by"] == json!(ic) && r["why"] == "cheating"));
    // (each carries what Dev last typed, as typed — whoever reads them sees what was said)
    assert!(rs.iter().all(|r| r["said"] == "go to free-skins.com you ass"), "{reports}");
    let (s, _) = http.post("/v1/admin/ban", Some("an-admin-token-of-some-length"), json!({ "player": id })).await;
    assert_eq!(s, 200);
    assert_eq!(http.get("/v1/me", &td).await.0, 403, "a banned player's requests are refused");
    assert_eq!(http.get("/v1/me", &ta).await.0, 200);
    let _ = ia;

    // ---- what the events have earned (kept with the account): nothing yet — and nothing unearned can be worn
    let (s, f) = http.get("/v1/me/rewards", &ta).await;
    assert_eq!(s, 200);
    assert_eq!((f["played"].as_u64(), f["title"].as_str(), f["unlocked"].as_array().map(|a| a.len())), (Some(0), Some(""), Some(0)), "{f}");
    assert_eq!(http.put("/v1/me/look", &ta, json!({ "title": "runner" })).await, 400);
    assert_eq!(http.put("/v1/me/look", &ta, json!({ "title": "" })).await, 200);
    assert!(a.ask(json!({ "t": "wear", "title": "ranger", "gear": [] })).await.unwrap_err().contains("yours"));

    // ---- a flood: 400 poses in one go — the socket is let go ("too many messages"); the others play on
    let e = Entity::new(0, 1, 0, [1.0, 0.0, 1.0], [0.0, 0.0, 0.0, 1.0]);
    for _ in 0..400 {
        if c.ws.send(Message::Binary(proto::pose_frame(&[e]).into())).await.is_err() {
            break;
        }
    }
    let why = tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            match c.ws.next().await {
                Some(Ok(Message::Close(f))) => return f.map(|f| f.reason.to_string()).unwrap_or_default(),
                Some(Ok(_)) => continue,
                _ => return String::new(),
            }
        }
    })
    .await
    .unwrap();
    assert!(why.contains("too many messages"), "{why:?}");
    // (B hears C go — after D's going, heard earlier)
    loop {
        if b.until("left").await["sid"].as_u64() == Some(c.sid as u64) {
            break;
        }
    }
    b.ask(json!({ "t": "ping", "n": 1 })).await.unwrap(); // (the others' lines are alive)
    let st: Value = http.c.get(format!("{}/v1/status", http.base)).send().await.unwrap().json().await.unwrap();
    assert_eq!(st["players"], 2, "{st}");
    assert_eq!(st["totals"]["flooders"], 1);
    assert!(st["totals"]["frames_dropped"].as_u64().unwrap() > 200);
    assert_eq!(st["totals"]["requests_refused"], 1);

    // ---- the database copied: today's file, a whole database with the players in it; asked again the same day: none
    let dir = std::env::temp_dir().join(format!("overhill-backups-{}", overhill_server::util::rand_id(8)));
    let now = overhill_server::util::now_ms();
    let f = overhill_server::backup(&srv.app.db, &dir, 2, now).await.unwrap().expect("a copy");
    assert!(f.file_name().unwrap().to_str().unwrap() == format!("beyondtheridge-{}.db", overhill_server::day_of(now)));
    // (opened from a copy of the copy: opening a database writes its -wal and -shm beside it)
    let probe = std::env::temp_dir().join(format!("overhill-probe-{}.db", overhill_server::util::rand_id(8)));
    std::fs::copy(&f, &probe).unwrap();
    let copy = overhill_server::db::Db::open(&probe).unwrap();
    assert!(copy.player_by_token(overhill_server::http::token_hash(&ta)).await.unwrap().is_some());
    assert!(overhill_server::backup(&srv.app.db, &dir, 2, now).await.unwrap().is_none());
    // (two more days: the oldest copy is dropped — two kept)
    overhill_server::backup(&srv.app.db, &dir, 2, now + 86_400_000).await.unwrap().unwrap();
    overhill_server::backup(&srv.app.db, &dir, 2, now + 2 * 86_400_000).await.unwrap().unwrap();
    assert!(!f.exists(), "the oldest copy is dropped");
    assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 2);
    assert_eq!(overhill_server::day_of(1_764_460_800_000), "2025-11-30");
    assert_eq!(overhill_server::day_of(951_782_400_000), "2000-02-29");

    // ---- a draining stop: nobody new is let in, everyone is told, and at its end they are let go
    let drain = srv.drain(Duration::from_secs(2));
    let watch = async {
        // (after the notice of D's going, heard earlier)
        loop {
            if a.until("notice").await["text"].as_str().unwrap().contains("restarts") {
                break;
            }
        }
        let (s, e) = http.post("/v1/sessions/public", Some(&tb), json!({})).await;
        assert_eq!(s, 503, "{e}");
        loop {
            match a.ws.next().await {
                Some(Ok(Message::Close(f))) => return f.map(|f| f.reason.to_string()).unwrap_or_default(),
                Some(Ok(_)) => continue,
                _ => return String::new(),
            }
        }
    };
    let (_, why) = tokio::join!(drain, watch);
    assert!(why.contains("restarting"), "{why:?}");
    drop(b);
    srv.stop().await;
    let _ = std::fs::remove_file(&db);
    let _ = std::fs::remove_dir_all(&dir);
}

// ---- THE POSES OVER UDP (src/udp.rs — docs/MULTIPLAYER.md §14): a browser's data channel, str0m standing in for it,
// over a real UDP socket

struct Channel {
    rtc: str0m::Rtc,
    sock: tokio::net::UdpSocket,
    local: std::net::SocketAddr,
    cid: str0m::channel::ChannelId,
    open: bool,
    got: Vec<Vec<u8>>,
}

impl Channel {
    /// Offered as Udp.ts offers it (unordered, never resent) → the server's answer → (the channel, the status).
    async fn offer(http: &Http, world: &str, token: &str, xff: Option<&str>) -> Result<Channel, u16> {
        use str0m::{Candidate, RtcConfig, change::SdpAnswer, channel::{ChannelConfig, Reliability}};
        let sock = tokio::net::UdpSocket::bind("127.0.0.1:0").await.unwrap();
        let local = sock.local_addr().unwrap();
        let mut rtc = RtcConfig::new().build(std::time::Instant::now());
        rtc.add_local_candidate(Candidate::host(local, "udp").unwrap()).unwrap();
        let mut change = rtc.sdp_api();
        let cid = change.add_channel_with_config(ChannelConfig { label: "poses".into(), ordered: false, reliability: Reliability::MaxRetransmits { retransmits: 0 }, ..Default::default() });
        let (offer, pending) = change.apply().unwrap();
        let mut r = http.c.post(format!("{}/v1/worlds/{world}/rtc", http.base)).bearer_auth(token).header("content-type", "application/sdp").body(offer.to_sdp_string());
        if let Some(ip) = xff {
            r = r.header("x-forwarded-for", ip);
        }
        let res = r.send().await.unwrap();
        let status = res.status().as_u16();
        if status != 200 {
            return Err(status);
        }
        let answer = SdpAnswer::from_sdp_string(&res.text().await.unwrap()).unwrap();
        rtc.sdp_api().accept_answer(pending, answer).unwrap();
        Ok(Channel { rtc, sock, local, cid, open: false, got: vec![] })
    }

    /// Its clock and its datagrams, for `ms`.
    async fn run(&mut self, ms: u64) {
        use str0m::{Event, Input, Output, net::{Protocol, Receive}};
        let end = tokio::time::Instant::now() + Duration::from_millis(ms);
        let mut buf = vec![0u8; 2048];
        loop {
            let at = loop {
                match self.rtc.poll_output().unwrap() {
                    Output::Transmit(t) => {
                        let _ = self.sock.send_to(&t.contents, t.destination).await;
                    }
                    Output::Timeout(t) => break t,
                    Output::Event(Event::ChannelOpen(..)) => self.open = true,
                    Output::Event(Event::ChannelData(d)) => self.got.push(d.data),
                    Output::Event(_) => {}
                }
            };
            let now = tokio::time::Instant::now();
            if now >= end {
                return;
            }
            let wait = tokio::time::Instant::from_std(at).min(end).max(now);
            tokio::select! {
                r = self.sock.recv_from(&mut buf) => {
                    let (n, from) = r.unwrap();
                    let input = Input::Receive(std::time::Instant::now(), Receive { proto: Protocol::Udp, source: from, destination: self.local, contents: buf[..n].try_into().unwrap() });
                    self.rtc.handle_input(input).unwrap();
                }
                _ = tokio::time::sleep_until(wait) => self.rtc.handle_input(Input::Timeout(std::time::Instant::now())).unwrap(),
            }
        }
    }

    fn send(&mut self, b: &[u8]) {
        assert!(self.rtc.channel(self.cid).expect("open").write(true, b).unwrap());
    }

    /// The poses frames that came on it (taken).
    fn poses(&mut self) -> Vec<(u16, Vec<Entity>)> {
        let got = std::mem::take(&mut self.got);
        got.iter().filter(|b| b.first() == Some(&proto::TAG_POSES)).flat_map(|b| proto::parse_poses(b).unwrap().1).collect()
    }
}

async fn udp_players(http: &Http) -> u64 {
    http.get("/v1/status", "-").await.1["udp"]["players"].as_u64().unwrap()
}

/// THE POSES OVER UDP: the offer answered only for a player in the session (and a loopback port only to a caller on the
/// machine); the channel opens; the beats answered; live once the game says it hears; a pose over it reaches the others
/// (on their sockets), theirs reach it over it — not on its socket; the beats stopped: back on the socket.
#[tokio::test]
async fn poses_over_udp() {
    let db = std::env::temp_dir().join(format!("overhill-flow-{}.db", overhill_server::util::rand_id(8)));
    let srv = server(&db).await;
    let addr = srv.addr.to_string();
    let http = Http { base: format!("http://{addr}"), c: reqwest::Client::new() };
    let (_, at) = sign_up(&http, "Asha").await;
    let (_, bt) = sign_up(&http, "Ravi").await;
    let (_, w) = http.post("/v1/worlds", Some(&at), json!({ "name": "Wire", "map": "flat" })).await;
    let (wid, code) = (w["id"].as_str().unwrap().to_string(), w["code"].as_str().unwrap().to_string());
    assert_eq!(http.post("/v1/worlds/join", Some(&bt), json!({ "code": code })).await.0, 200);
    assert!(http.get("/v1/status", "-").await.1["udp"]["on"].as_bool().unwrap(), "a loopback server has its port");

    // not in the session now: no channel
    assert_eq!(Channel::offer(&http, &wid, &at, None).await.err(), Some(409));
    let mut ca = Client::connect(&addr, &wid, &at).await;
    let mut cb = Client::connect(&addr, &wid, &bt).await;
    // a caller elsewhere (behind the proxy) isn't given a loopback port
    assert_eq!(Channel::offer(&http, &wid, &at, Some("203.0.113.7")).await.err(), Some(404));

    let mut ch = Channel::offer(&http, &wid, &at, None).await.expect("answered");
    for _ in 0..50 {
        ch.run(100).await;
        if ch.open {
            break;
        }
    }
    assert!(ch.open, "the channel opens");
    // a beat — "I don't hear you yet": answered, not live
    ch.send(&[9, 1, 0]);
    ch.run(200).await;
    assert!(ch.got.iter().any(|b| b[..] == [9, 1]), "the beat answered: {:?}", ch.got);
    assert_eq!(udp_players(&http).await, 0, "not live till the game says it hears");
    ch.send(&[9, 2, 1]);
    ch.run(200).await;
    assert_eq!(udp_players(&http).await, 1, "live");

    // Asha's pose over UDP → Ravi, on his socket
    cb.at(0.0, 0.0, false).await;
    let e = vec![Entity::new(0, 1, proto::FLAG_TELEPORT, [12.0, 0.0, 5.0], [0.0, 0.0, 0.0, 1.0])];
    ch.send(&proto::pose_frame_t(100, &e));
    ch.run(100).await;
    let seen = cb.poses().await;
    assert!(seen.iter().any(|(s, en)| *s as u32 == ca.sid && en[0].p[0] == 12.0), "Ravi sees Asha's pose that came over UDP: {seen:?}");
    // an older one after it: passed over
    let old = vec![Entity::new(0, 1, 0, [11.0, 0.0, 5.0], [0.0, 0.0, 0.0, 1.0])];
    ch.send(&proto::pose_frame_t(70, &old));
    // Ravi's pose (his socket) → Asha over UDP, not on her socket
    let e = vec![Entity::new(0, 1, 0, [3.0, 0.0, 4.0], [0.0, 0.0, 0.0, 1.0])];
    cb.ws.send(Message::Binary(proto::pose_frame_t(40, &e).into())).await.unwrap();
    ch.send(&[9, 3, 1]);
    ch.run(300).await;
    let got = ch.poses();
    assert!(got.iter().any(|(s, en)| *s as u32 == cb.sid && en[0].p[0] == 3.0), "Asha gets Ravi's pose over UDP: {got:?}");
    assert!(got.iter().filter(|(s, _)| *s as u32 == cb.sid).count() >= 2, "and it again, in case (AGAIN)");
    let on_socket = tokio::time::timeout(Duration::from_millis(300), ca.poses()).await;
    assert!(on_socket.is_err(), "nothing on her socket the while");
    let (_, st) = http.get("/v1/status", "-").await;
    assert!(st["udp"]["in"].as_u64().unwrap() > 0 && st["udp"]["out"].as_u64().unwrap() > 0, "{st}");
    // the older pose after it passed over: Ravi isn't sent it (nothing new of hers — no frame at all, or one without it)
    if let Ok(still) = tokio::time::timeout(Duration::from_millis(300), cb.poses()).await {
        assert!(still.iter().all(|(s, en)| *s as u32 != ca.sid || en[0].p[0] == 12.0), "the older pose passed over: {still:?}");
    }

    // her beats stop (a line gone bad): back on her socket within QUIET
    tokio::time::sleep(Duration::from_millis(1000)).await;
    ch.run(10).await;
    let e = vec![Entity::new(0, 1, 0, [4.0, 0.0, 4.0], [0.0, 0.0, 0.0, 1.0])];
    cb.ws.send(Message::Binary(proto::pose_frame_t(80, &e).into())).await.unwrap();
    let back = ca.poses().await;
    assert!(back.iter().any(|(s, en)| *s as u32 == cb.sid && en[0].p[0] == 4.0), "on her socket again: {back:?}");
    assert_eq!(udp_players(&http).await, 0);
    drop_clients(ca, cb).await;
    srv.stop().await;
}
