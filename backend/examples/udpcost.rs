//! THE POSES OVER UDP — WHAT THEY COST THE SERVER (src/udp.rs, docs/MULTIPLAYER.md §13): a data channel as the game
//! opens it (unordered, never resent) between a browser stand-in and the server's side as udp.rs makes it (ICE-lite,
//! the one certificate), both str0m, in this process — the datagrams handed across by hand, the clock a pretend one.
//! Then the server's side alone is timed: a poses frame out (SCTP, DTLS's encryption), the game's pose in (its
//! decryption, its SACK), the beats.
//!   cargo run --release --example udpcost [frames]   (frames: 200 000)

use std::{
    net::SocketAddr,
    time::{Duration, Instant},
};

use str0m::{
    Candidate, Event, IceConnectionState, Input, Output, Rtc, RtcConfig,
    channel::{ChannelConfig, ChannelId, Reliability},
    net::{Protocol, Receive},
};

struct End {
    rtc: Rtc,
    addr: SocketAddr,
    cid: Option<ChannelId>,
    got: usize,
}

/// Everything `from` has to say right now, handed to `to` (its events kept); `to`'s replies are left for the next turn.
fn pump(from: &mut End, to: &mut End, now: Instant) -> usize {
    let mut n = 0;
    loop {
        match from.rtc.poll_output().expect("poll") {
            Output::Transmit(t) => {
                n += 1;
                let d = t.contents.to_vec();
                let r = Receive { proto: Protocol::Udp, source: from.addr, destination: to.addr, contents: d.as_slice().try_into().expect("datagram") };
                to.rtc.handle_input(Input::Receive(now, r)).expect("input");
            }
            Output::Timeout(_) => break,
            Output::Event(e) => match e {
                Event::ChannelOpen(cid, _) => from.cid = Some(cid),
                Event::ChannelData(_) => from.got += 1,
                Event::IceConnectionStateChange(IceConnectionState::Disconnected) => panic!("disconnected"),
                _ => {}
            },
        }
    }
    n
}

fn turn(a: &mut End, b: &mut End, now: Instant) {
    a.rtc.handle_input(Input::Timeout(now)).expect("timeout");
    b.rtc.handle_input(Input::Timeout(now)).expect("timeout");
    for _ in 0..4 {
        pump(a, b, now);
        pump(b, a, now);
    }
}

fn main() {
    let frames: usize = std::env::args().nth(1).and_then(|v| v.parse().ok()).unwrap_or(200_000);
    let provider = str0m::crypto::from_feature_flags();
    let cert = provider.dtls_provider.generate_certificate().expect("cert");
    provider.install_process_default();
    let t0 = Instant::now();
    let mut now = t0;

    // the server's side, as udp.rs makes it
    let mut srv = End { rtc: RtcConfig::new().set_ice_lite(true).set_dtls_cert(cert).build(now), addr: "10.0.0.1:5290".parse().unwrap(), cid: None, got: 0 };
    srv.rtc.add_local_candidate(Candidate::host(srv.addr, "udp").unwrap()).unwrap();
    // the browser's, as Udp.ts asks for it
    let mut web = End { rtc: RtcConfig::new().build(now), addr: "10.0.0.2:50000".parse().unwrap(), cid: None, got: 0 };
    web.rtc.add_local_candidate(Candidate::host(web.addr, "udp").unwrap()).unwrap();
    let mut change = web.rtc.sdp_api();
    let cid = change.add_channel_with_config(ChannelConfig { label: "poses".into(), ordered: false, reliability: Reliability::MaxRetransmits { retransmits: 0 }, ..Default::default() });
    let (offer, pending) = change.apply().unwrap();
    let answer = srv.rtc.sdp_api().accept_offer(offer).unwrap();
    web.rtc.sdp_api().accept_answer(pending, answer).unwrap();
    web.cid = Some(cid);
    for _ in 0..2000 {
        turn(&mut web, &mut srv, now);
        if srv.cid.is_some() && web.rtc.channel(cid).is_some() {
            break;
        }
        now += Duration::from_millis(5);
    }
    let scid = srv.cid.expect("the channel opened on the server's side");
    println!("open after {} ms (pretend time)", (now - t0).as_millis());

    // a poses frame of five players (6 + 5 × 22 bytes), the game's pose (4 + 17), a beat
    let poses = vec![2u8; 116];
    let pose = vec![1u8; 21];
    let beat = [9u8, 1, 1];
    let (mut out_t, mut in_t, mut datagrams_out) = (Duration::ZERO, Duration::ZERO, 0usize);
    let tick = Duration::from_micros(16_667);
    for i in 0..frames {
        now += tick;
        // the server: a poses frame out (60 a second), its datagrams made
        let s = Instant::now();
        srv.rtc.handle_input(Input::Timeout(now)).unwrap();
        assert!(srv.rtc.channel(scid).unwrap().write(true, &poses).unwrap());
        let mut tx = vec![];
        loop {
            match srv.rtc.poll_output().unwrap() {
                Output::Transmit(t) => tx.push(t.contents.to_vec()),
                Output::Timeout(_) => break,
                Output::Event(Event::ChannelData(_)) => srv.got += 1,
                Output::Event(_) => {}
            }
        }
        out_t += s.elapsed();
        datagrams_out += tx.len();
        // (the browser takes them — untimed — and every other tick sends its pose, every 15th a beat)
        for d in tx {
            let r = Receive { proto: Protocol::Udp, source: srv.addr, destination: web.addr, contents: d.as_slice().try_into().unwrap() };
            web.rtc.handle_input(Input::Receive(now, r)).unwrap();
        }
        web.rtc.handle_input(Input::Timeout(now)).unwrap();
        if i % 2 == 0 {
            assert!(web.rtc.channel(cid).unwrap().write(true, &pose).unwrap(), "the browser's pose taken");
        }
        if i % 15 == 0 {
            assert!(web.rtc.channel(cid).unwrap().write(true, &beat).unwrap(), "the browser's beat taken");
        }
        let mut rx = vec![];
        loop {
            match web.rtc.poll_output().unwrap() {
                Output::Transmit(t) => rx.push(t.contents.to_vec()),
                Output::Timeout(_) => break,
                Output::Event(Event::ChannelData(_)) => web.got += 1,
                Output::Event(_) => {}
            }
        }
        // the server: what the browser sent (its pose, its beat, its SACKs) taken in
        let s = Instant::now();
        for d in rx {
            let r = Receive { proto: Protocol::Udp, source: web.addr, destination: srv.addr, contents: d.as_slice().try_into().unwrap() };
            srv.rtc.handle_input(Input::Receive(now, r)).unwrap();
        }
        let mut back = vec![];
        loop {
            match srv.rtc.poll_output().unwrap() {
                Output::Transmit(t) => back.push(t.contents.to_vec()),
                Output::Timeout(_) => break,
                Output::Event(Event::ChannelData(_)) => srv.got += 1,
                Output::Event(_) => {}
            }
        }
        in_t += s.elapsed();
        // (its SACKs back to the browser — untimed: they open its window)
        for d in back {
            let r = Receive { proto: Protocol::Udp, source: srv.addr, destination: web.addr, contents: d.as_slice().try_into().unwrap() };
            web.rtc.handle_input(Input::Receive(now, r)).unwrap();
        }
    }
    let secs = frames as f64 / 60.0;
    let per_player = (out_t + in_t).as_secs_f64() / secs;
    println!("{frames} poses frames out ({datagrams_out} datagrams), {} frames in, the browser took {}", srv.got, web.got);
    println!("the server's side: {:.2} µs a frame out, {:.2} µs for what comes back each tick", out_t.as_secs_f64() * 1e6 / frames as f64, in_t.as_secs_f64() * 1e6 / frames as f64);
    println!("a player at 60 frames out a second, 30 poses + 4 beats in: {:.3} % of a core — 3 000 players: {:.2} cores", per_player * 100.0, per_player * 3000.0);

    // THE MEMORY: MANY channels open at once, both ends here (so the difference halved), a few frames through each
    let rss = || -> f64 {
        let o = std::process::Command::new("ps").args(["-o", "rss=", "-p", &std::process::id().to_string()]).output().unwrap();
        String::from_utf8_lossy(&o.stdout).trim().parse::<f64>().unwrap_or(0.0) / 1024.0
    };
    let n = 400;
    let before = rss();
    let mut keep = vec![];
    for k in 0..n {
        let cert = str0m::crypto::from_feature_flags().dtls_provider.generate_certificate().unwrap();
        let mut srv = End { rtc: RtcConfig::new().set_ice_lite(true).set_dtls_cert(cert).build(now), addr: format!("10.1.{}.{}:5290", k / 250, k % 250 + 1).parse().unwrap(), cid: None, got: 0 };
        srv.rtc.add_local_candidate(Candidate::host(srv.addr, "udp").unwrap()).unwrap();
        let mut web = End { rtc: RtcConfig::new().build(now), addr: format!("10.2.{}.{}:50000", k / 250, k % 250 + 1).parse().unwrap(), cid: None, got: 0 };
        web.rtc.add_local_candidate(Candidate::host(web.addr, "udp").unwrap()).unwrap();
        let mut change = web.rtc.sdp_api();
        let cid = change.add_channel_with_config(ChannelConfig { label: "poses".into(), ordered: false, reliability: Reliability::MaxRetransmits { retransmits: 0 }, ..Default::default() });
        let (offer, pending) = change.apply().unwrap();
        let answer = srv.rtc.sdp_api().accept_offer(offer).unwrap();
        web.rtc.sdp_api().accept_answer(pending, answer).unwrap();
        let mut t = now;
        for _ in 0..2000 {
            turn(&mut web, &mut srv, t);
            if srv.cid.is_some() && web.rtc.channel(cid).is_some() {
                break;
            }
            t += Duration::from_millis(5);
        }
        let scid = srv.cid.expect("open");
        for _ in 0..30 {
            t += tick;
            let _ = srv.rtc.channel(scid).unwrap().write(true, &poses);
            let _ = web.rtc.channel(cid).unwrap().write(true, &pose);
            turn(&mut web, &mut srv, t);
        }
        keep.push((srv, web));
    }
    let after = rss();
    println!("{n} channels open (both ends): {:.0} MB → about {:.0} KB a player on the server — 3 000 players: {:.0} MB", after - before, (after - before) * 1024.0 / (2 * n) as f64, (after - before) / (2 * n) as f64 * 3000.0);
}
