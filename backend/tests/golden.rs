//! THE WIRE, pinned: one of every event and intent, as bytes (hex) and as its JSON shape, in tests/golden.json. The
//! server must write each event's bytes exactly and read each intent's; the game's tests (frontend/tests/wire.test.ts)
//! check the same file the other way round: read the events, write the intents. A change to proto/wire.json that
//! breaks either side fails here or there. `GOLDEN=update cargo test --test golden` writes the file afresh.

use overhill_server::{
    catalog::{Bag, Mat},
    weapons::{Weapon, Zone},
    wire,
    events,
    world::{Claim, Ev, Inv, Loose, NodeView, Piece, PlayerView, Pond, ResultRow, Rules, StandRow, StateView, Stroke, StumpView, WorldInfo},
};
use serde_json::{Value, json};

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

fn unhex(s: &str) -> Vec<u8> {
    (0..s.len()).step_by(2).map(|i| u8::from_str_radix(&s[i..i + 2], 16).unwrap()).collect()
}

fn events() -> Vec<Value> {
    let claim = Claim { id: "c1".into(), owner: "p1".into(), owner_name: "Asha".into(), x: 100.5, z: -20.25, r: 20.0, y: 68.4375, stock: Bag::new(6, 2, 1), created: 1_762_590_000_123 };
    let piece = Piece { id: "pc".into(), kind: "wall_log".into(), owner: "p1".into(), claim: "c1".into(), x: 104.0, y: 68.5, z: -20.0, rot: 1.5, variant: 2 };
    let loose = Loose { id: "d1".into(), mat: Mat::Wood, qty: 5, x: 1.5, y: 2.0, z: -3.0, claim: None };
    let loose2 = Loose { claim: Some("c1".into()), mat: Mat::Metal, ..loose.clone() };
    let stroke = Stroke { mat: "gravel".into(), x: 1.0, z: 2.0, r: 1.5 };
    let pond = Pond { id: "po".into(), claim: "c1".into(), x: 1.0, z: 2.0, r: 6.0, level: 66.75 };
    let inv = Inv { carry: Bag::new(1, 2, 0), trailer: Bag::new(30, 0, 4) };
    let info = WorldInfo { id: "w1".into(), code: "ABC234".into(), name: "Over the ridge".into(), map: "valley".into(), owner: "p1".into(), rules: Rules::default(), visibility: "public".into() };
    let paint = vec![stroke.clone()];
    let (gear, earned) = (vec!["rack".to_string(), "lights".to_string()], vec!["ranger".to_string(), "p_ranger".to_string()]);
    let state = StateView {
        players: vec![PlayerView { sid: 1, id: "p1", name: "Asha" }, PlayerView { sid: 300, id: "p2", name: "Ravi ✓" }],
        claims: vec![&claim],
        guards: vec![("c1", true)],
        cells: vec![("c1", vec![[1024, 980, -150], [1025, 980, 32767]])],
        paint: vec![("c1", &paint)],
        pieces: vec![&piece],
        drops: vec![&loose, &loose2],
        stumps: vec![StumpView { tree: 41, x: 152.0, z: 100.0 }],
        nodes: vec![NodeView { key: "rock:9", left: 3 }],
        ponds: vec![&pond],
    };
    let evs = vec![
        Ev::Welcome { you: PlayerView { sid: 1, id: "p1", name: "Asha" }, world: &info, state, inv: &inv },
        Ev::Joined { sid: 2, id: "p2", name: "Ravi" },
        Ev::Left { sid: 2 },
        Ev::Chat { sid: 2, name: "Ravi", text: "on my way — 5 min" },
        Ev::TreeCut { tree: 123_456, x: 1.5, z: -2.5, by: 2 },
        Ev::TreeBack { tree: 7 },
        Ev::Drop { drop: &loose2 },
        Ev::DropGone { id: "d1" },
        Ev::Node { key: "scrap:mine", left: 0 },
        Ev::NodeBack { key: "rock:9" },
        Ev::Inv { inv: &inv },
        Ev::Claim { claim: &claim },
        Ev::ClaimGone { id: "c1" },
        Ev::Stock { claim: "c1", stock: Bag::new(0, 0, 0) },
        Ev::Guard { claim: "c1", on: false },
        Ev::Raid { claim: "c1", owner: "p1", by: 2, by_name: "Ravi", bag: Bag::new(2, 0, 0) },
        Ev::Piece { piece: &piece },
        Ev::PieceGone { id: "pc" },
        Ev::Cells { claim: "c1", cells: vec![[-1, 0, 1], [2047, 2048, -800]] },
        Ev::Pave { claim: "c1", stroke: &stroke },
        Ev::Pond { pond: &pond },
        Ev::PondGone { id: "po" },
        Ev::Ok { req: 300 },
        Ev::Err { req: Some(4), msg: "too far away" },
        Ev::Err { req: None, msg: "slow down" },
        Ev::Pong { n: 123_456_789 },
        Ev::Ride { sid: 2, car: "steppe", paint: "#c8462d" },
        Ev::Ride { sid: 3, car: "boar", paint: "" },
        Ev::Host { sid: 2 },
        Ev::Unlock { sid: 2, what: 0, id: 3 },
        Ev::Unlock { sid: 3, what: 1, id: 1005 },
        Ev::Fix { sid: 2, to: 3 },
        Ev::Shove { sid: 2, dvx: 1.5, dvz: -0.25, x: -230.5, z: -1237.0 },
        Ev::Fuel { sid: 2, to: 3 },
        Ev::Pilot { sid: 2, to: 3 },
        Ev::Lift { sid: 2, state: 2, to: 3, end: 1, ext: 35, wing: 22, car: "", paint: "" },
        Ev::Lift { sid: 3, state: 2, to: 0, end: 0, ext: 0, wing: 30, car: "sierra", paint: "#2f7fb8" },
        Ev::Hank { sid: 2, state: 2, x: -230.5, z: 1237.25, h: 1.5, v: 0.0, wx: -228.0, wz: 1240.5, wh: -0.75 },
        Ev::Taxi { sid: 2, state: 2, phase: 3, x: -230.5, y: 310.25, z: 1237.25, course: 1.5, v: 46.0, vy: -2.5, pitch: 0.125, bank: -0.25, dest: 3, from: 1, bits: 13, left: 0 },
        Ev::TaxiAsk { sid: 3, what: 1 },
        Ev::Drive { sid: 3, to: 2, state: 2, car: "offroader", paint: "#a1b2c3", data: "{\"fuel\":0.5}" },
        Ev::Drive { sid: 4, to: 0, state: 9, car: "", paint: "", data: "" },
        Ev::Mark { sid: 2, on: 1, x: -230.5, z: 1237.25 },
        Ev::Mark { sid: 3, on: 0, x: 0.0, z: 0.0 },
        Ev::Armed { sid: 2, weapon: Weapon::Sniper },
        Ev::Armed { sid: 3, weapon: Weapon::Fists },
        Ev::Shot { sid: 2, weapon: Weapon::Ak47, x: 1.5, y: 70.25, z: -3.0, dx: 0.0, dy: 0.6, dz: -0.8 },
        Ev::Health { sid: 3, hp: 66.0, by: 2, weapon: Weapon::Sniper, zone: Zone::Head },
        Ev::Health { sid: 3, hp: 48.0, by: 2, weapon: Weapon::Pistol, zone: Zone::Limb },
        Ev::Down { sid: 3, by: 2, by_name: "Ravi", weapon: Weapon::Ak47 },
        Ev::Up { sid: 3 },
        Ev::Dent { sid: 2, px: 0.75, py: 0.5, pz: -2.25, dx: 0.0, dy: 0.0, dz: 1.0, dv: 9.5, kind: overhill_server::proto::DentKind::Crash },
        Ev::Dent { sid: 2, px: 0.0, py: 0.0, pz: 0.0, dx: 0.0, dy: 0.0, dz: 0.0, dv: 0.0, kind: overhill_server::proto::DentKind::Repair },
        Ev::Sky { hour: 15.5, weather: overhill_server::sky::Weather::Auto, spell: overhill_server::sky::Weather::Rain, left: 182.5, cloud: 0.75, rain: 0.25, wet: 0.5 },
        Ev::Rope { sid: 3, state: overhill_server::proto::RopeState::Hooked, to: 2, point: 1, len: 12.5, reel: true, x: 0.0, y: 0.0, z: 0.0 },
        Ev::Seat { sid: 4, to: 300, seat: 2 },
        Ev::Seat { sid: 4, to: 0, seat: 0 },
        Ev::Pdmg { sid: 4, parts: 0b1010_0001 },
        Ev::Pdmg { sid: 4, parts: 0 },
        Ev::Garage { shop: 410, sid: 3 },
        Ev::Garage { shop: 413, sid: 0 },
        Ev::Bay { bay: 0 },
        Ev::Bay { bay: 3 },
        Ev::Crate { sid: 2, day: 20791, name: "Asha" },
        Ev::Notice { text: "The server restarts for an update in 5 minutes — you'll be back in on your own" },
        Ev::Vote { sid: 3, by: 2, votes: 2, need: 5 },
        Ev::Said { sid: 2, phrase: 7 },
        Ev::Survey { side: 64, runs: vec![130, 3, 61, 2], found: vec![5, 413], regions: vec![2] },
        Ev::Survey { side: 64, runs: vec![], found: vec![], regions: vec![] },
        Ev::Seen { sid: 2, cells: &[130, 131, 4095] },
        Ev::Event { id: 7, kind: events::Kind::Race, phase: events::Phase::Call, course: 2, left: 1200, head: 0, entrants: vec![2, 300], hider: 0, why: events::Why::None },
        Ev::Event { id: 8, kind: events::Kind::Hide, phase: events::Phase::Run, course: 0, left: 4500, head: 900, entrants: vec![2, 3, 4], hider: 3, why: events::Why::None },
        Ev::Event { id: 0, kind: events::Kind::Race, phase: events::Phase::Off, course: 0, left: 0, head: 0, entrants: vec![], hider: 0, why: events::Why::Few },
        Ev::Event { id: 9, kind: events::Kind::Drop, phase: events::Phase::Count, course: 31, left: 160, head: 0, entrants: vec![300, 2, 4], hider: 0, why: events::Why::None },
        Ev::Standing { id: 7, left: 4100, rows: vec![StandRow { sid: 2, score: 3.5, state: 0 }, StandRow { sid: 300, score: 7.0, state: 1 }, StandRow { sid: 4, score: 1.25, state: 2 }] },
        Ev::Look { sid: 2, title: "runner", gear: &gear },
        Ev::Look { sid: 3, title: "", gear: &[] },
        Ev::Earned { items: &earned, played: 3, wins: 1 },
        Ev::Result { id: 7, kind: events::Kind::Race, rows: vec![ResultRow { sid: 300, name: "Ravi", place: 1, score: 7.0, pay: 160 }, ResultRow { sid: 2, name: "Asha", place: 2, score: 3.5, pay: 100 }, ResultRow { sid: 4, name: "Dev ✓", place: 0, score: 1.25, pay: 0 }] },
    ];
    evs.iter().map(|e| json!({ "hex": hex(&wire::encode_ev(e)), "json": serde_json::to_value(e).unwrap() })).collect()
}

fn intents() -> Vec<Value> {
    let v = vec![
        json!({ "t": "chat", "req": null, "text": "hello ✓" }),
        json!({ "t": "cut_tree", "req": 1, "tree": 41, "x": 152.0, "z": 100.5, "h": 16.0 }),
        json!({ "t": "mine", "req": 2, "node": "rock:9", "x": 1.0, "z": 2.0, "size": 4 }),
        json!({ "t": "pick", "req": 3, "drop": "d1", "to": "trailer" }),
        json!({ "t": "drop", "req": 4, "mat": "stone", "qty": 2, "from": "carry", "x": 1.0, "y": 2.0, "z": 3.0 }),
        json!({ "t": "deposit", "req": 5, "claim": "c1", "from": "trailer", "bag": { "wood": 6, "stone": 0, "metal": 0 } }),
        json!({ "t": "take", "req": 6, "claim": "c1", "to": "carry", "bag": { "wood": 2, "stone": 0, "metal": 0 } }),
        json!({ "t": "claim", "req": 7, "x": 100.0, "z": -20.25, "r": 20.0 }),
        json!({ "t": "unclaim", "req": 8, "claim": "c1" }),
        json!({ "t": "place", "req": 9, "kind": "wall_log", "x": 104.0, "y": 68.5, "z": -20.0, "rot": 1.5, "variant": 0 }),
        json!({ "t": "remove", "req": 10, "piece": "pc" }),
        json!({ "t": "shape", "req": 11, "op": "flatten", "x": 1.0, "z": 2.0, "r": 4.0, "strength": 0.5, "y": 68.5 }),
        json!({ "t": "shape", "req": 12, "op": "raise", "x": 1.0, "z": 2.0, "r": 4.0, "strength": 1.0, "y": null }),
        json!({ "t": "pave", "req": 13, "mat": "planks", "x": 1.0, "z": 2.0, "r": 1.5 }),
        json!({ "t": "pond", "req": 14, "x": 1.0, "z": 2.0, "r": 6.0, "depth": 1.5 }),
        json!({ "t": "ping", "req": null, "n": 99 }),
        json!({ "t": "ride", "req": null, "car": "fortyfive", "paint": "#2f7fb8" }),
        json!({ "t": "unlock", "req": null, "what": 0, "id": 2 }),
        json!({ "t": "unlock", "req": null, "what": 1, "id": 413 }),
        json!({ "t": "fix", "req": null, "to": 3 }),
        json!({ "t": "shove", "req": null, "to": 3, "dvx": 1.5, "dvz": -0.25, "x": -230.5, "z": -1237.0 }),
        json!({ "t": "fuel", "req": null, "to": 3 }),
        json!({ "t": "pilot", "req": null, "to": 0 }),
        json!({ "t": "lift", "req": null, "state": 2, "to": 3, "end": 1, "ext": 35, "wing": 22, "car": "", "paint": "" }),
        json!({ "t": "lift", "req": null, "state": 0, "to": 0, "end": 0, "ext": 0, "wing": 0, "car": "", "paint": "" }),
        json!({ "t": "hank", "req": null, "state": 1, "x": -230.5, "z": 1237.25, "h": 1.5, "v": 11.5, "wx": 0.0, "wz": 0.0, "wh": 0.0 }),
        json!({ "t": "taxi", "req": 21, "state": 1, "phase": 0, "x": -230.5, "y": 138.25, "z": 1237.25, "course": 1.5, "v": 0.0, "vy": 0.0, "pitch": 0.0, "bank": 0.0, "dest": 0, "from": 1, "bits": 0, "left": 12 }),
        json!({ "t": "taxi_ask", "req": null, "what": 1 }),
        json!({ "t": "drive", "req": 22, "to": 300, "state": 1, "car": "", "paint": "", "data": "" }),
        json!({ "t": "drive", "req": null, "to": 3, "state": 6, "car": "e30", "paint": "#0a0b0c", "data": "{\"x\":1.5}" }),
        json!({ "t": "mark", "req": null, "on": 1, "x": -230.5, "z": 1237.25 }),
        json!({ "t": "mark", "req": null, "on": 0, "x": 0.0, "z": 0.0 }),
        json!({ "t": "arm", "req": null, "weapon": "sniper" }),
        json!({ "t": "arm", "req": null, "weapon": "fists" }),
        json!({ "t": "shot", "req": null, "weapon": "pistol", "x": 1.0, "y": 70.5, "z": -2.0, "dx": 1.0, "dy": 0.0, "dz": 0.0 }),
        json!({ "t": "hit", "req": null, "sid": 300, "weapon": "pistol", "zone": "limb", "dist": 12.5 }),
        json!({ "t": "stow", "req": 15, "from": "carry", "to": "trailer", "bag": { "wood": 3, "stone": 1, "metal": 0 } }),
        json!({ "t": "dent", "req": null, "px": -0.75, "py": 0.5, "pz": 2.25, "dx": 0.0, "dy": 0.0, "dz": -1.0, "dv": 12.5, "kind": "shot" }),
        json!({ "t": "sky", "req": 4, "hour": 6.5, "weather": "keep", "wait": true }),
        json!({ "t": "sky", "req": null, "hour": null, "weather": "cloudy", "wait": false }),
        json!({ "t": "rope", "req": null, "state": "hand", "to": 0, "point": 0, "len": 4.5, "reel": false, "x": 0.0, "y": 0.0, "z": 0.0 }),
        json!({ "t": "seat", "req": 16, "to": 300, "seat": 1 }),
        json!({ "t": "seat", "req": null, "to": 0, "seat": 0 }),
        json!({ "t": "kick", "req": 17, "sid": 3 }),
        json!({ "t": "report", "req": 18, "sid": 300, "why": "cheating" }),
        json!({ "t": "say", "req": null, "phrase": 4 }),
        json!({ "t": "seen", "req": null, "cells": [130, 131, 4095] }),
        json!({ "t": "enter", "req": 19, "event": 7 }),
        json!({ "t": "call", "req": 20, "kind": "king" }),
        json!({ "t": "call", "req": null, "kind": "any" }),
        json!({ "t": "call", "req": 21, "kind": "drop" }),
        json!({ "t": "wear", "req": 21, "title": "runner", "gear": ["rack"] }),
        json!({ "t": "wear", "req": null, "title": "", "gear": [] }),
        json!({ "t": "pdmg", "req": null, "parts": 161 }),
        json!({ "t": "garage", "req": 31, "shop": 410, "in": true }),
        json!({ "t": "garage", "req": null, "shop": 410, "in": false }),
        json!({ "t": "crate", "req": 32, "day": 20791 }),
    ];
    v.into_iter().map(|j| json!({ "hex": hex(&wire::encode_intent(&j).unwrap_or_else(|e| panic!("{j}: {e}"))), "json": j })).collect()
}

#[test]
fn the_wire_matches_the_golden_file() {
    let now = json!({ "events": events(), "intents": intents(), "poses": poses() });
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/golden.json");
    if std::env::var("GOLDEN").as_deref() == Ok("update") || !path.exists() {
        std::fs::write(&path, serde_json::to_string_pretty(&now).unwrap() + "\n").unwrap();
    }
    let gold: Value = serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap();
    // the server writes every event exactly so, and reads each back to its JSON shape
    for (g, n) in gold["events"].as_array().unwrap().iter().zip(now["events"].as_array().unwrap()) {
        assert_eq!(g["hex"], n["hex"], "event {} — the bytes changed (GOLDEN=update if meant; then the game's test)", g["json"]["t"]);
        assert_eq!(wire::decode_ev(&unhex(g["hex"].as_str().unwrap())).as_ref(), Some(&g["json"]), "event {} reads back", g["json"]["t"]);
    }
    assert_eq!(gold["events"].as_array().unwrap().len(), now["events"].as_array().unwrap().len());
    // every intent: the bytes read to the same JSON, and the server's own decoder takes them
    for g in gold["intents"].as_array().unwrap() {
        let b = unhex(g["hex"].as_str().unwrap());
        assert_eq!(wire::decode_intent_json(&b).as_ref(), Some(&g["json"]), "intent {}", g["json"]["t"]);
        assert!(wire::decode_intent(&b).is_some(), "intent {} isn't a ClientMsg", g["json"]["t"]);
    }
    assert_eq!(gold["poses"], now["poses"], "the poses frames changed (GOLDEN=update if meant)");
    // a frame cut short, or with a byte too many, is refused
    let b = unhex(gold["intents"][1]["hex"].as_str().unwrap());
    assert!(wire::decode_intent(&b[..b.len() - 1]).is_none());
    assert!(wire::decode_intent(&[b.as_slice(), &[0]].concat()).is_none());
}

fn ent_json(e: &overhill_server::proto::Entity) -> Value {
    json!({ "slot": e.slot, "kind": e.kind, "flags": e.flags, "p": e.p, "q": e.q })
}

/// A client's pose frame and a server's poses frame, each with what it holds.
fn poses() -> Value {
    use overhill_server::proto::{self, Entity};
    let car = Entity::new(0, 1, proto::FLAG_TELEPORT, [100.5, 68.25, -20.0], [0.0, 0.38268343, 0.0, 0.9238795]);
    let trailer = Entity::new(2, proto::KIND_TRAILER, proto::FLAG_HITCHED, [100.5, 68.0, -26.0], [0.05, -0.7, 0.1, 0.7]);
    let walker = Entity::new(0, proto::KIND_FOOT, proto::FLAG_AIM, [-3.0, 70.5, 2048.0], [0.0, -1.0, 0.0, 0.0]);
    let client = proto::pose_frame_t(51_234, &[car, trailer]);
    let mut server = vec![proto::TAG_POSES];
    server.extend_from_slice(&123_456u32.to_le_bytes());
    server.push(2);
    for (sid, t, es) in [(7u16, 51_234u16, vec![car, trailer]), (300u16, 65_535u16, vec![walker])] {
        server.extend_from_slice(&sid.to_le_bytes());
        server.extend_from_slice(&t.to_le_bytes());
        server.push(es.len() as u8);
        for e in &es {
            server.extend_from_slice(&e.raw);
        }
    }
    assert!(proto::parse_poses(&server).is_some());
    json!({
        "client": { "hex": hex(&client), "t": 51_234, "ents": [ent_json(&car), ent_json(&trailer)],
                    "q_in": [[0.0, 0.38268343, 0.0, 0.9238795], [0.05, -0.7, 0.1, 0.7]] },
        "server": { "hex": hex(&server), "tick": 123_456, "players": [
            { "sid": 7, "t": 51_234, "ents": [ent_json(&car), ent_json(&trailer)] },
            { "sid": 300, "t": 65_535, "ents": [ent_json(&walker)] } ] },
    })
}
