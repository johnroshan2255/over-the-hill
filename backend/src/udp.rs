//! THE POSES OVER UDP (2026-12-03 — the user: "UDP-style transport, with a fallback that's always there, optimised,
//! working in every browser, no latency"): a WebRTC DATA CHANNEL per player, unordered and never resent
//! (`maxRetransmits: 0`), carrying only the poses — the 60-a-second traffic where TCP's head-of-line blocking hurts (one
//! lost packet holds every frame behind it for a round trip and more). Everything else — the welcome, the events, the
//! intents — stays on the player's WebSocket, which stays open the whole time: the FALLBACK is already there and in use.
//!
//! WebRTC, not WebTransport: every browser has had unreliable data channels for years (Chrome, Edge, Firefox, Safari on
//! the Mac and iOS 11 on, Samsung Internet); WebTransport reached Safari only in 26.4 (March 2026).
//!
//! - THE OFFER comes over HTTP (`POST /v1/worlds/{id}/rtc`, its SDP as the body — http.rs `rtc`): an `Rtc` (str0m, sans
//!   I/O, ICE-lite: the server has a public address and only answers) made for it and handed to the player's own
//!   connection task (`Attach`), which drives it beside its WebSocket — the crypto (DTLS, SCTP) on every core, as the
//!   connections are.
//! - ONE UDP PORT for everyone (`Udp`): its reader finds each datagram's player by the address it came from — a new
//!   address by the ICE username in its first STUN check (`server-ufrag:client-ufrag`, ours made per offer) — and
//!   passes it to that player's task (dropped, never waited for, if their queue is full: a pose is 33 ms from the next).
//!   Their task sends straight to the socket.
//! - ALIVE: the game beats every 150 ms on the channel (`TAG_BEAT`), the server answers each; either side that hears
//!   nothing for `QUIET` puts the poses back on the WebSocket at once, and back on the channel the moment it hears
//!   again. Each beat says whether the game hears the server: a channel that works one way only is never used. Lost, late and twice-come frames are the poses' own business: each carries its sender's clock (pose.ts,
//!   world.rs `pose` / Session.ts `message`).
//! - OFF: `OVERHILL_UDP=off`, or no address to give the browsers (bound to 0.0.0.0 without `OVERHILL_UDP_PUBLIC`): the
//!   endpoint says 404 and every game plays on its WebSocket, as before.

use std::{
    collections::HashMap,
    net::SocketAddr,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

use bytes::Bytes;
use str0m::{
    Candidate, Event, Input, Output, Rtc, RtcConfig,
    change::SdpOffer,
    channel::ChannelId,
    config::DtlsCert,
    net::{Protocol, Receive},
};
use tokio::{net::UdpSocket, sync::mpsc};

/// A heartbeat on the channel: the game's `[9, n, hears]` (its number, whether it hears us), our `[9, n]` back.
pub const TAG_BEAT: u8 = 9;
/// Heard nothing on the channel this long (the game beats every 150 ms — 250 / 800 till 2026-12-13): the poses back on the WebSocket.
pub const QUIET: Duration = Duration::from_millis(450);
/// Heard nothing this long (or never, this long after the offer): it's over — forgotten (the game asks again).
const GONE: Duration = Duration::from_secs(60);
/// A datagram's most (the game's largest poses frame is ~700 bytes; the browsers' channel messages under the MTU).
const MAX_DATAGRAM: usize = 1200;
/// Each player's queue of datagrams from the reader (beyond it: dropped).
const QUEUE: usize = 64;
/// A channel with more than this waiting to go (its congestion window full — a line that has gone bad, and the game
/// not yet told): the frame goes on the WebSocket. Never a pose queued behind older ones: it'd arrive late, as on TCP.
const BACKED_UP: usize = 4096;

/// A datagram for a player's task: who it came from, and its bytes.
pub struct Pkt {
    pub from: SocketAddr,
    pub data: Bytes,
}

/// A data channel made for a player's connection (http.rs `rtc` → `conn`).
pub struct Attach {
    pub link: Link,
    pub rx: mpsc::Receiver<Pkt>,
}

/// THE PORT: the socket, the address the browsers are given, who's on it.
pub struct Udp {
    socket: Arc<UdpSocket>,
    /// (the address in the answer — the browsers' checks come to it)
    public: SocketAddr,
    cert: DtlsCert,
    /// an address → its player's queue (and their ufrag: forgotten together)
    routes: Mutex<HashMap<SocketAddr, (String, mpsc::Sender<Pkt>)>>,
    /// our ufrag (one an offer) → its player's queue, till their task ends
    pending: Mutex<HashMap<String, mpsc::Sender<Pkt>>>,
    /// a player's live connection → where to hand them their channel
    conns: Mutex<HashMap<String, (u64, mpsc::Sender<Attach>)>>,
    next: std::sync::atomic::AtomicU64,
}

impl Udp {
    /// Bound on `bind`, the browsers told `public` (the bound address if None); the reader started.
    pub async fn start(bind: SocketAddr, public: Option<SocketAddr>) -> anyhow::Result<Arc<Udp>> {
        // (pure-Rust crypto: no OpenSSL on the box)
        let provider = str0m::crypto::from_feature_flags();
        let cert = provider.dtls_provider.generate_certificate().ok_or_else(|| anyhow::anyhow!("no DTLS certificate"))?;
        provider.install_process_default();
        let socket = Arc::new(UdpSocket::bind(bind).await?);
        let public = public.unwrap_or(socket.local_addr()?);
        let udp = Arc::new(Udp { socket, public, cert, routes: Default::default(), pending: Default::default(), conns: Default::default(), next: Default::default() });
        tokio::spawn(udp.clone().read());
        tracing::info!("poses over UDP on {} (the browsers told {})", udp.socket.local_addr()?, public);
        Ok(udp)
    }

    /// The address the browsers are given.
    pub fn public(&self) -> SocketAddr {
        self.public
    }

    /// THE READER: each datagram to its player's task.
    async fn read(self: Arc<Self>) {
        let mut buf = vec![0u8; 2048];
        loop {
            let (n, from) = match self.socket.recv_from(&mut buf).await {
                Ok(r) => r,
                // (an ICMP "unreachable" for a send to a player who's gone, on some systems: not ours to stop for)
                Err(_) => continue,
            };
            let data = &buf[..n];
            let tx = {
                let routes = self.routes.lock().unwrap();
                routes.get(&from).map(|(_, tx)| tx.clone())
            };
            let tx = match tx {
                Some(tx) => tx,
                // (a new address: a STUN check names whose it is)
                None => {
                    let Some(ufrag) = stun_ufrag(data) else { continue };
                    let Some(tx) = self.pending.lock().unwrap().get(ufrag).cloned() else { continue };
                    self.routes.lock().unwrap().insert(from, (ufrag.to_string(), tx.clone()));
                    tx
                }
            };
            match tx.try_send(Pkt { from, data: Bytes::copy_from_slice(data) }) {
                Ok(()) | Err(mpsc::error::TrySendError::Full(_)) => {}
                Err(mpsc::error::TrySendError::Closed(_)) => {
                    self.routes.lock().unwrap().remove(&from);
                }
            }
        }
    }

    /// A player's connection, ready for a channel (`conn`): (its id, where it gets one).
    pub fn register(&self, pid: &str) -> (u64, mpsc::Receiver<Attach>) {
        let id = self.next.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        let (tx, rx) = mpsc::channel(2);
        self.conns.lock().unwrap().insert(pid.to_string(), (id, tx));
        (id, rx)
    }

    /// Their connection over (and what was routed to it forgotten).
    pub fn unregister(&self, pid: &str, id: u64, ufrags: &[String]) {
        let mut c = self.conns.lock().unwrap();
        if c.get(pid).is_some_and(|(i, _)| *i == id) {
            c.remove(pid);
        }
        drop(c);
        self.forget(ufrags);
    }

    /// One channel over (the connection goes on).
    pub fn unregister_link(&self, ufrag: &str) {
        self.forget(&[ufrag.to_string()]);
    }

    fn forget(&self, ufrags: &[String]) {
        if ufrags.is_empty() {
            return;
        }
        let mut p = self.pending.lock().unwrap();
        for u in ufrags {
            p.remove(u);
        }
        drop(p);
        self.routes.lock().unwrap().retain(|_, (u, _)| !ufrags.contains(u));
    }

    /// AN OFFER from player `pid`'s game → our answer (its SDP); the channel's `Rtc` handed to their connection.
    /// Err: not in a session now, a bad offer.
    pub async fn offer(&self, pid: &str, sdp: &str) -> Result<String, String> {
        let attach = self.conns.lock().unwrap().get(pid).map(|(_, tx)| tx.clone()).ok_or("not in a session")?;
        let offer = SdpOffer::from_sdp_string(sdp).map_err(|_| "a bad offer")?;
        let creds = str0m::IceCreds::new();
        let ufrag = creds.ufrag.clone();
        let now = Instant::now();
        let mut rtc = RtcConfig::new().set_ice_lite(true).set_local_ice_credentials(creds).set_dtls_cert(self.cert.clone()).build(now);
        rtc.add_local_candidate(Candidate::host(self.public, "udp").map_err(|_| "no address")?).ok_or("no address")?;
        let answer = rtc.sdp_api().accept_offer(offer).map_err(|_| "a bad offer")?;
        let (tx, rx) = mpsc::channel(QUEUE);
        self.pending.lock().unwrap().insert(ufrag.clone(), tx);
        let link = Link { rtc, cid: None, socket: self.socket.clone(), local: self.public, ufrag: ufrag.clone(), at: now, heard: None, born: now, hears: false, live: false };
        if attach.send(Attach { link, rx }).await.is_err() {
            self.forget(&[ufrag]);
            return Err("not in a session".into());
        }
        Ok(answer.to_sdp_string())
    }
}

/// The ICE username's first half (ours) in a STUN binding request — RFC 8489: a 20-byte header (the first two bits 0,
/// the magic cookie), then attributes; USERNAME is 0x0006, "ours:theirs".
fn stun_ufrag(b: &[u8]) -> Option<&str> {
    if b.len() < 20 || b[0] & 0xc0 != 0 || b[4..8] != [0x21, 0x12, 0xa4, 0x42] {
        return None;
    }
    let len = u16::from_be_bytes([b[2], b[3]]) as usize;
    let end = (20 + len).min(b.len());
    let mut o = 20;
    while o + 4 <= end {
        let (t, l) = (u16::from_be_bytes([b[o], b[o + 1]]), u16::from_be_bytes([b[o + 2], b[o + 3]]) as usize);
        let v = b.get(o + 4..o + 4 + l)?;
        if t == 0x0006 {
            let s = std::str::from_utf8(v).ok()?;
            return s.split(':').next();
        }
        o += 4 + l.div_ceil(4) * 4;
    }
    None
}

/// What a player's channel did (`Link::input` / `tick`).
#[derive(Default)]
pub struct Got {
    /// Frames that came on it (poses), in order of arrival.
    pub frames: Vec<Vec<u8>>,
    /// It's over for good (closed, ICE failed): forget it — the WebSocket carries on.
    pub dead: bool,
}

/// ONE PLAYER'S CHANNEL, driven by their connection task.
pub struct Link {
    rtc: Rtc,
    cid: Option<ChannelId>,
    socket: Arc<UdpSocket>,
    local: SocketAddr,
    pub ufrag: String,
    /// when it next wants the clock (str0m's timeouts)
    pub at: Instant,
    /// the last time anything came on the channel; when the offer was answered
    heard: Option<Instant>,
    born: Instant,
    /// the game's last beat said it hears us (a channel that works one way only is never used)
    hears: bool,
    /// the poses on it now (open, the game heard within QUIET, and it hears us)
    pub live: bool,
}

impl Link {
    /// A datagram for it.
    pub fn input(&mut self, p: Pkt, now: Instant) -> Got {
        let mut got = Got::default();
        let Ok(contents) = p.data.as_ref().try_into() else { return got };
        let r = Receive { proto: Protocol::Udp, source: p.from, destination: self.local, contents };
        if self.rtc.handle_input(Input::Receive(now, r)).is_err() {
            got.dead = true;
            return got;
        }
        self.drain(&mut got, now);
        got
    }

    /// Its clock (at `at`, or sooner) — and whether it has gone quiet.
    pub fn tick(&mut self, now: Instant) -> Got {
        let mut got = Got::default();
        if self.rtc.handle_input(Input::Timeout(now)).is_err() {
            got.dead = true;
            return got;
        }
        self.drain(&mut got, now);
        got
    }

    /// Whether the poses should NOT go on it now (true: quiet — it isn't open, the game's beats don't come, or the game
    /// doesn't hear ours).
    pub fn quiet(&mut self, now: Instant) -> bool {
        let q = self.heard.is_none_or(|h| now.duration_since(h) > QUIET);
        self.live = self.cid.is_some() && !q && self.hears;
        !self.live
    }

    /// A frame out on it (false: it isn't open — send it the other way).
    pub fn send(&mut self, b: &[u8], now: Instant) -> bool {
        let Some(cid) = self.cid else { return false };
        if b.len() > MAX_DATAGRAM {
            return false;
        }
        let ok = match self.rtc.channel(cid) {
            Some(mut c) => c.buffered_amount() <= BACKED_UP && c.write(true, b).unwrap_or(false),
            None => false,
        };
        let mut got = Got::default();
        self.drain(&mut got, now);
        ok
    }

    fn drain(&mut self, got: &mut Got, now: Instant) {
        loop {
            match self.rtc.poll_output() {
                Ok(Output::Transmit(t)) => {
                    // (never waited for: a full send buffer loses the packet, as UDP does)
                    let _ = self.socket.try_send_to(&t.contents, t.destination);
                }
                Ok(Output::Timeout(t)) => {
                    self.at = t;
                    break;
                }
                Ok(Output::Event(e)) => match e {
                    Event::ChannelOpen(cid, _) => self.cid = Some(cid),
                    Event::ChannelData(d) if d.binary && !d.data.is_empty() => {
                        self.heard = Some(now);
                        if d.data[0] == TAG_BEAT {
                            // (answered at once: the game times its own fallback — and its round trip — by these)
                            self.hears = d.data.get(2) == Some(&1);
                            if let Some(cid) = self.cid
                                && let Some(mut c) = self.rtc.channel(cid)
                            {
                                let _ = c.write(true, &[TAG_BEAT, d.data.get(1).copied().unwrap_or(0)]);
                            }
                        } else {
                            got.frames.push(d.data);
                        }
                    }
                    Event::ChannelClose(_) => {
                        self.cid = None;
                        got.dead = true;
                    }
                    // (ICE's "disconnected" can pass — a phone between networks: the beats say when it's unusable, GONE
                    //  when it's over)
                    _ => {}
                },
                Err(_) => {
                    got.dead = true;
                    break;
                }
            }
        }
        if !self.rtc.is_alive() || now.duration_since(self.heard.unwrap_or(self.born)) > GONE {
            got.dead = true;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_stun_check_names_its_ufrag() {
        // a binding request: the header, USERNAME "abcd:wxyz", then something else
        let user = b"abcd:wxyz";
        let mut b = vec![0x00, 0x01, 0, 0, 0x21, 0x12, 0xa4, 0x42];
        b.extend_from_slice(&[7; 12]);
        b.extend_from_slice(&0x0006u16.to_be_bytes());
        b.extend_from_slice(&(user.len() as u16).to_be_bytes());
        b.extend_from_slice(user);
        b.extend_from_slice(&[0, 0, 0]);
        b.extend_from_slice(&0x8028u16.to_be_bytes());
        b.extend_from_slice(&4u16.to_be_bytes());
        b.extend_from_slice(&[1, 2, 3, 4]);
        let len = (b.len() - 20) as u16;
        b[2..4].copy_from_slice(&len.to_be_bytes());
        assert_eq!(stun_ufrag(&b), Some("abcd"));
        // DTLS, SCTP inside it: never STUN
        assert_eq!(stun_ufrag(&[22, 254, 253, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), None);
    }
}
