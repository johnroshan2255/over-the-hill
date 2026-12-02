//! THE GROUND, as the client draws it: the map's 4 km playable box at 2 m (`public/oth/<map>/height.bin`, Uint16
//! 2049², rows along z; metres = min + raw · range / 65535 — `meta.json` `inner`) and, out of it, THE OUTLAND: the world's
//! 16 km at 8 m (`far.bin`, the same form — `meta.json` `far`; 2026-12-01). The server needs it to flatten, dig ponds,
//! put things on the ground and judge a climb — out in the outland too (a log felled there, an event's course). A map
//! without the files is flat at 0 (tests).

use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};

use anyhow::Context;
use serde::Deserialize;

pub struct Ground {
    pub n: usize,
    pub step: f32,
    pub origin: f32,
    /// Heights (m), rows along z; empty: flat at 0.
    h: Vec<f32>,
    /// The world's grid out of the box (none: the box's edge goes on out, as before).
    far: Option<Far>,
}

/// The world's 8 m grid, kept as it is in the file (8 MB, not 17): metres = min + raw · k.
struct Far {
    n: usize,
    step: f32,
    origin: f32,
    min: f32,
    k: f32,
    raw: Vec<u16>,
}

impl Far {
    fn at(&self, i: i32, j: i32) -> f32 {
        let n = self.n as i32;
        let (i, j) = (i.clamp(0, n - 1), j.clamp(0, n - 1));
        self.min + self.raw[(j * n + i) as usize] as f32 * self.k
    }
    fn height(&self, x: f32, z: f32) -> f32 {
        let top = self.n as f32 - 1.0001;
        let fx = ((x - self.origin) / self.step).clamp(0.0, top);
        let fz = ((z - self.origin) / self.step).clamp(0.0, top);
        let (i, j) = (fx as i32, fz as i32);
        let (tx, tz) = (fx - i as f32, fz - j as f32);
        let a = self.at(i, j) + (self.at(i + 1, j) - self.at(i, j)) * tx;
        let b = self.at(i, j + 1) + (self.at(i + 1, j + 1) - self.at(i, j + 1)) * tx;
        a + (b - a) * tz
    }
}

#[derive(Deserialize)]
struct Grid {
    n: usize,
    step: f32,
    origin: f32,
    min: f64,
    range: f64,
}

#[derive(Deserialize)]
struct Meta {
    inner: Grid,
    #[serde(default)]
    far: Option<Grid>,
}

impl Ground {
    pub fn flat() -> Ground {
        Ground { n: 2049, step: 2.0, origin: -2048.0, h: vec![], far: None }
    }

    pub fn load(dir: &Path) -> anyhow::Result<Ground> {
        let meta: Meta = serde_json::from_slice(&std::fs::read(dir.join("meta.json")).context("meta.json")?)?;
        let raw = std::fs::read(dir.join("height.bin")).context("height.bin")?;
        let g = meta.inner;
        anyhow::ensure!(raw.len() >= g.n * g.n * 2, "height.bin is {} bytes, the grid needs {}", raw.len(), g.n * g.n * 2);
        let k = g.range / 65535.0;
        let h = raw.chunks_exact(2).take(g.n * g.n).map(|c| (g.min + u16::from_le_bytes([c[0], c[1]]) as f64 * k) as f32).collect();
        // (the outland's, if the map has one)
        let far = match (meta.far, std::fs::read(dir.join("far.bin"))) {
            (Some(f), Ok(raw)) if raw.len() >= f.n * f.n * 2 => {
                Some(Far { n: f.n, step: f.step, origin: f.origin, min: f.min as f32, k: (f.range / 65535.0) as f32, raw: raw.chunks_exact(2).take(f.n * f.n).map(|c| u16::from_le_bytes([c[0], c[1]])).collect() })
            }
            _ => None,
        };
        Ok(Ground { n: g.n, step: g.step, origin: g.origin, h, far })
    }

    /// Half the box's width (m): the 2 m grid's — the land claimed, the crew's survey, ground edits.
    pub fn half(&self) -> f32 {
        -self.origin
    }

    /// Half the world's width (m): the outland's grid's (the box's, if the map has none).
    pub fn world_half(&self) -> f32 {
        self.far.as_ref().map_or(self.half(), |f| -f.origin)
    }

    /// Half the PLAYED land's width (m) — the game's `MapData.play`: the outland's grid less its 2 km rim (the box's, if
    /// the map has none). The crew's survey grid spans it, as the game's (Survey.ts, the regions' fog) does.
    pub fn play_half(&self) -> f32 {
        self.far.as_ref().map_or(self.half(), |f| (-f.origin - 2048.0).max(self.half()))
    }

    /// The baked height at grid cell (i, j) (clamped).
    pub fn base(&self, i: i32, j: i32) -> f32 {
        if self.h.is_empty() {
            return 0.0;
        }
        let n = self.n as i32;
        let (i, j) = (i.clamp(0, n - 1), j.clamp(0, n - 1));
        self.h[(j * n + i) as usize]
    }

    /// Bilinear height (m) at world (x, z): the box's 2 m grid inside it, the world's out of it (as the client's
    /// MapData.height) — clamped to the box when the map has no outland.
    pub fn height(&self, x: f32, z: f32) -> f32 {
        if self.h.is_empty() {
            return 0.0;
        }
        let e = -self.origin - self.step;
        if let Some(f) = &self.far
            && (x.abs() > e || z.abs() > e)
        {
            return f.height(x, z);
        }
        let top = self.n as f32 - 1.0001;
        let fx = ((x - self.origin) / self.step).clamp(0.0, top);
        let fz = ((z - self.origin) / self.step).clamp(0.0, top);
        let (i, j) = (fx as i32, fz as i32);
        let (tx, tz) = (fx - i as f32, fz - j as f32);
        let a = self.base(i, j) + (self.base(i + 1, j) - self.base(i, j)) * tx;
        let b = self.base(i, j + 1) + (self.base(i + 1, j + 1) - self.base(i, j + 1)) * tx;
        a + (b - a) * tz
    }

    /// The grid cell nearest (x, z).
    pub fn cell_of(&self, x: f32, z: f32) -> (i32, i32) {
        (((x - self.origin) / self.step).round() as i32, ((z - self.origin) / self.step).round() as i32)
    }

    /// A cell's world position.
    pub fn cell_pos(&self, i: i32, j: i32) -> (f32, f32) {
        (self.origin + i as f32 * self.step, self.origin + j as f32 * self.step)
    }
}

/// The maps' ground, each loaded once.
pub struct Maps {
    dir: PathBuf,
    cache: Mutex<HashMap<String, Arc<Ground>>>,
}

/// The maps a world can be made on.
pub const MAPS: [&str; 2] = ["valley", "desert"];

impl Maps {
    pub fn new(dir: PathBuf) -> Maps {
        Maps { dir, cache: Mutex::new(HashMap::new()) }
    }

    /// The ground of `id` (blocking: the first call reads ~8 MB).
    pub fn get(&self, id: &str) -> Arc<Ground> {
        if let Some(g) = self.cache.lock().unwrap().get(id) {
            return g.clone();
        }
        let g = if id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
            match Ground::load(&self.dir.join(id)) {
                Ok(g) => g,
                Err(e) => {
                    tracing::warn!("map {id}: {e:#} — flat ground");
                    Ground::flat()
                }
            }
        } else {
            Ground::flat()
        };
        let g = Arc::new(g);
        self.cache.lock().unwrap().insert(id.to_string(), g.clone());
        g
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn flat_and_cells() {
        let g = Ground::flat();
        assert_eq!(g.height(10.0, -30.0), 0.0);
        let (i, j) = g.cell_of(10.0, -31.0);
        assert_eq!(g.cell_pos(i, j), (10.0, -30.0));
        assert_eq!(g.half(), 2048.0);
    }

    /// The real valley, if it's there: heights are sane and match bilinear sampling at a cell.
    #[test]
    fn the_valley_loads() {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../frontend/public/oth/valley");
        if !dir.join("height.bin").exists() {
            return;
        }
        let g = Ground::load(&dir).unwrap();
        assert_eq!(g.n, 2049);
        let (i, j) = g.cell_of(100.0, 100.0);
        let (x, z) = g.cell_pos(i, j);
        assert!((g.height(x, z) - g.base(i, j)).abs() < 1e-3);
        assert!(g.base(i, j) > 0.0 && g.base(i, j) < 1000.0);
        // the outland: its own ground, not the box's edge drawn on out — and the two agree at the rim
        assert_eq!(g.world_half(), 8192.0);
        let (sky, rim_in, rim_out) = (g.height(-3653.0, -2798.0), g.height(2040.0, 0.0), g.height(2050.0, 0.0));
        assert!(sky > 100.0 && sky < 400.0, "Skyfall's foot at {sky}");
        assert!((rim_in - rim_out).abs() < 3.0, "the rim: {rim_in} in, {rim_out} out");
        assert!((g.height(-3653.0, -2798.0) - g.height(2047.0, -2047.0)).abs() > 1.0, "not clamped to the box");
    }
}
