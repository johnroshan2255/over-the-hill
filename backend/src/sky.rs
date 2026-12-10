//! THE SKY of a live world (2026-11-25, the user: "check the weather and the daylight are synced with all players"):
//! the hour and the weather are the world's, not each game's — before this every game ran its own clock and rolled
//! its own spells, so two players stood at different hours under different skies. The server runs the very clock and
//! weather the game's Atmosphere.ts runs (the same numbers: a day of `DAY_MINUTES` real minutes, the night 3× faster;
//! spells of clear / cloudy / rain a few minutes each, the cloud, the rain and the wet easing between them) and tells
//! everyone `sky` on joining, every `SKY_EVERY` ticks and at once on a change; each game runs its own copy between
//! (smooth) and is set right by each. Anyone may change it (`sky` intent: a rest at camp, G / Shift + G): the world's.

use serde::{Deserialize, Serialize};

/// Real minutes for one daytime (06–18); the night runs 3× faster (Atmosphere.ts `dayMinutes`).
pub const DAY_MINUTES: f32 = 24.0;
/// Told to everyone every this many pose ticks (5 s): the games' clocks never drift further than that.
pub const SKY_EVERY: u32 = 100;

#[derive(Deserialize, Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Weather {
    Auto,
    Clear,
    Cloudy,
    Rain,
}

#[derive(Debug, Clone)]
pub struct Sky {
    pub hour: f32,
    /// Pinned (G's weather), or `Auto`: the spells.
    pub weather: Weather,
    /// The spell now (never `Auto`), and its seconds left.
    pub spell: Weather,
    pub left: f32,
    pub cloud: f32,
    pub rain: f32,
    pub wet: f32,
    seed: u32,
    /// (rain asked for by hand: its shower's seconds left, then back to the spells; INFINITY: none)
    rain_left: f32,
}

impl Sky {
    /// A new room's sky: 06:57, the low morning sun (2026-12-09 — 06:33 at first — as a new game's, the client's start.ts spawn.hour: the
    /// user's screenshot; 17:00 golden hour from 12-05, noon from 12-04), clear.
    pub fn new(seed: u32) -> Self {
        Sky { hour: 6.95, weather: Weather::Auto, spell: Weather::Clear, left: 240.0, cloud: 0.25, rain: 0.0, wet: 0.0, seed: seed | 1, rain_left: f32::INFINITY }
    }

    /// The clock and the weather on by `dt` s; true if a new spell began (told at once).
    pub fn tick(&mut self, dt: f32) -> bool {
        let rolled = self.tick_weather(dt, true);
        let night = self.hour < 6.0 || self.hour > 18.6;
        self.hour = (self.hour + dt * 12.0 * if night { 3.0 } else { 1.0 } / (DAY_MINUTES * 60.0)) % 24.0;
        rolled
    }

    /// (`clock`: false to settle — the cloud, the rain and the wet to their targets without the spell running out:
    /// settling ran the spell's clock 400 s on, so a wait at camp could roll rain at once)
    fn tick_weather(&mut self, dt: f32, clock: bool) -> bool {
        let mut rolled = false;
        let mut kind = if self.weather == Weather::Auto { self.spell } else { self.weather };
        if self.weather == Weather::Auto && clock {
            self.left -= dt;
            if self.left <= 0.0 {
                self.seed = self.seed.wrapping_mul(1_103_515_245).wrapping_add(12345);
                let r = (self.seed >> 8) as f32 / 16_777_216.0;
                kind = if r < 0.45 { Weather::Clear } else if r < 0.75 { Weather::Cloudy } else { Weather::Rain };
                // (2026-11-29 — showers, not days of rain: a rain spell 90–210 s — 1–3 min of rain once the sky has
                //  closed in — and never two in a row; Atmosphere.ts rolls the same)
                if kind == Weather::Rain && self.spell == Weather::Rain {
                    kind = Weather::Cloudy;
                }
                self.spell = kind;
                self.left = if kind == Weather::Rain { 90.0 + ((self.seed >> 4) % 120) as f32 } else { 180.0 + ((self.seed >> 4) % 240) as f32 };
                rolled = true;
            }
        }
        // (rain asked for by hand: a shower's length, then the spells take the sky back — a cloudy one)
        if self.weather == Weather::Rain && clock {
            self.rain_left -= dt;
            if self.rain_left <= 0.0 {
                self.weather = Weather::Auto;
                self.spell = Weather::Cloudy;
                kind = Weather::Cloudy;
                self.left = 180.0;
                self.rain_left = f32::INFINITY;
                rolled = true;
            }
        }
        let cloud_t = match kind {
            Weather::Rain => 0.95,
            Weather::Cloudy => 0.62,
            _ => 0.22,
        };
        let rain_t = if kind == Weather::Rain && self.cloud > 0.75 { 1.0 } else { 0.0 };
        let ease = |v: f32, t: f32, rate: f32| if v < t { (v + dt * rate).min(t) } else { (v - dt * rate).max(t) };
        self.cloud = ease(self.cloud, cloud_t, 1.0 / 60.0);
        self.rain = ease(self.rain, rain_t, 1.0 / 25.0);
        let wet_rate = if self.rain > 0.3 { 1.0 / 40.0 } else { 1.0 / 180.0 };
        self.wet = ease(self.wet, if self.rain > 0.3 { 1.0 } else { 0.0 }, wet_rate);
        rolled
    }

    /// Someone changed it: the hour (a rest, G), the weather pinned or back to its spells, or waited out (a rest at
    /// camp: a clear spell from now, settled at once — Atmosphere.clearSky).
    pub fn set(&mut self, hour: Option<f32>, weather: Option<Weather>, wait_out: bool) {
        if let Some(h) = hour {
            self.hour = h.rem_euclid(24.0);
        }
        if let Some(w) = weather {
            self.weather = w;
            self.seed = self.seed.wrapping_mul(1_103_515_245).wrapping_add(12345);
            self.rain_left = if w == Weather::Rain { 90.0 + ((self.seed >> 4) % 120) as f32 } else { f32::INFINITY };
        }
        if wait_out {
            self.spell = Weather::Clear;
            self.left = 240.0;
            if self.weather != Weather::Auto {
                self.weather = Weather::Clear;
            }
            for _ in 0..400 {
                self.tick_weather(1.0, false);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_day_runs_as_the_games_does() {
        let mut s = Sky::new(7);
        s.hour = 12.0;
        // (one real minute of day: half an hour — 12 h in 24 min)
        for _ in 0..1200 {
            s.tick(0.05);
        }
        assert!((s.hour - 12.5).abs() < 0.01, "{}", s.hour);
        s.hour = 23.9;
        for _ in 0..200 {
            s.tick(0.05);
        }
        assert!(s.hour < 1.0, "the clock goes round: {}", s.hour);
    }

    #[test]
    fn spells_roll_and_a_wait_clears_the_sky() {
        let mut s = Sky::new(99);
        let mut rolls = 0;
        for _ in 0..20 * 60 * 30 {
            if s.tick(0.05) {
                rolls += 1;
            }
        }
        assert!(rolls >= 4, "half an hour: a new spell every 3–7 minutes ({rolls})");
        s.set(None, Some(Weather::Rain), false);
        for _ in 0..20 * 60 {
            s.tick(0.05);
        }
        assert!(s.cloud > 0.9 && s.rain > 0.5, "pinned rain: {} {}", s.cloud, s.rain);
        s.set(Some(6.5), None, true);
        assert_eq!(s.weather, Weather::Clear);
        assert!(s.rain == 0.0 && s.cloud < 0.3 && (s.hour - 6.5).abs() < 1e-6);
    }

    #[test]
    fn showers_not_days_of_rain() {
        // (2026-11-29, the user: rain 1–3 min, never more than 3–5): over ten hours of spells, every stretch of rain
        // (the rain over half) lasts 3½ min at the most, and rain spells never come back to back
        for seed in [1u32, 7, 99, 12345, 4242] {
            let mut s = Sky::new(seed);
            let (mut raining, mut longest, mut showers, mut last) = (0.0f32, 0.0f32, 0, Weather::Clear);
            for _ in 0..20 * 3600 * 10 {
                if s.tick(0.05) {
                    assert!(!(s.spell == Weather::Rain && last == Weather::Rain), "two rain spells in a row (seed {seed})");
                    last = s.spell;
                }
                if s.rain > 0.5 {
                    if raining == 0.0 {
                        showers += 1;
                    }
                    raining += 0.05;
                    longest = longest.max(raining);
                } else {
                    raining = 0.0;
                }
            }
            assert!(longest <= 210.0, "a shower of {longest} s (seed {seed})");
            assert!(showers > 5, "ten hours, {showers} showers (seed {seed})");
        }
        // rain asked for by hand: a shower, then the spells again
        let mut s = Sky::new(3);
        s.set(None, Some(Weather::Rain), false);
        let mut t = 0.0f32;
        while s.weather == Weather::Rain && t < 600.0 {
            s.tick(0.05);
            t += 0.05;
        }
        assert!(s.weather == Weather::Auto && (90.0..=211.0).contains(&t), "pinned rain ended after {t} s");
        for _ in 0..20 * 60 {
            s.tick(0.05);
        }
        assert!(s.rain == 0.0, "and it stops: {}", s.rain);
    }
}
