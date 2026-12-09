// THE CARS' ENGINES FROM RECORDINGS (2026-12-09 — the user: "all cars have almost the same sound, but in reality it's
// not … check online and, by the cars' name, model and year, download free sounds which suit the cars"): each car's
// engine a REAL recording of its kind of engine (freesound.org, CC0 where one fits — CC-BY for two, credited in
// docs/ASSETS.md), played by the game at the sim's rpm (engineSynth.ts, the RECORDING mode). Run in frontend/:
//   node scripts/oth/engines.mjs            → public/oth/audio/engine/<car>.mp3 + <car>.json, shift_<kind>_<n>.mp3
// The source is fetched once (scripts/oth/.cache/engines/<id>.mp3 — freesound's HQ preview, the same recording);
// then for each car:
//   PITCH  the engine's pitch through the recording, a frame every 23 ms: a subharmonic sum over its whitened spectrum
//          (every multiple of a candidate f0 up to 1 kHz, the h-th weighted 0.84^(h−1) — Hermes'), the path through the frames that moves the least (dynamic
//          programming: it never jumps an octave from one frame to the next). Only the pitch RELATIVE to the idle is
//          kept (ratio = f0 / the idle's f0) — which harmonic the path follows doesn't matter: the game maps the
//          recording's idle to the car's idle rpm, every other frame by its ratio;
//   USABLE a frame where the path is sure (its score ≥ 1.6 × the frame's median), the engine running (ratio ≥ 0.8),
//          not silent (≥ ¼ of the median level), not jumping (|Δ log2 ratio| ≤ 0.08 a frame); its DIRECTION (revs rising: the throttle open;
//          falling: shut);
//   CUT    the 35 s with the most usable frames (more weight on the revs above the idle), its idle at −26 dBFS;
//   FILE   mono MP3 96 k at 44.1 kHz + the frames' table (ratio, usable, direction, loudness).
// And the gear lever's clunks: single shifts cut from two CC0 recordings (`shift_old_*` — a long-throw truck stick;
// `shift_new_*` — a short modern box).
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'

const OUT = 'public/oth/audio/engine/', CACHE = 'scripts/oth/.cache/engines/'
mkdirSync(OUT, { recursive: true }); mkdirSync(CACHE, { recursive: true })

/** car → its recording (docs/VEHICLES.md: the real machine each is ours of; the recording the nearest engine found;
 *  `win` — only that stretch of it, s) */
export const ENGINES = {
  offroader: { id: 232272, by: 'wikusv', lic: 'CC-BY-4.0', what: 'Idle and Rev - Engine (a V8 blipped, two mics)', note: 'the G500 4×4²’s biturbo V8: the cleanest big-V8 blips found' },
  sierra: { id: 391671, by: 'romanholtwick', lic: 'CC0', what: 'Chevrolet Caprice (motor at different speeds & driving away)', note: 'the GM 350 V8 (Caprice: GM small-block)' },
  squarebody: { id: 610772, by: 'Therancher01', lic: 'CC0', what: 'F350 5.4 V8 startup and idle', note: 'the 350 V8 — a big pickup V8' },
  bronc: { id: 62565, by: 'lonemonk', lic: 'CC-BY-4.0', what: '1951 Mercury — turnover and cold start (255 flathead V8)', note: 'the 302 V8 of 1970: an old Ford V8' },
  grandwagon: { id: 873856, by: 'inspire153', lic: 'CC0', what: '1978 Cadillac Eldorado Biarritz — start, idle, revving', note: 'the AMC 360 V8: a big, soft V8 of its years' },
  wayfarer: { id: 433866, by: 'jodybruchon', lic: 'CC0', what: 'Cars - truck idling and revving (Dodge Dakota)', note: 'the Cologne 4.0 V6: a 90s pickup’s V6' },
  powerline: { id: 438085, by: 'craigsmith', lic: 'CC0', what: 'Old Truck with Sputtering Idle', note: 'the 230 flathead six of 1946' },
  woodbox: { id: 450222, by: 'kyles', lic: 'CC0', what: 'truck pickup idle smoky and drive off', note: 'the IH Silver Diamond six of 1953' },
  boar: { id: 201988, by: 'lonemonk', lic: 'CC-BY-4.0', what: '1953 Studebaker — starts, revs and idle', note: 'the Volvo side-valve six of a 1954 command car: a six of its year' },
  wagon63: { id: 573177, by: 'TRP', lic: 'CC0', what: 'Old car start idle revs pulls away rumble', note: 'the Tornado OHC six of 1963' },
  forty: { id: 185151, by: 'Ears68', lic: 'CC0', what: '6-cyl vintage race car — to the start line, burnout, the climb', note: 'Toyota’s 2F big six' },
  fortyfive: { same: 'forty', note: 'the same 2F six: the Forty’s file' },
  gelande: { id: 323049, by: 'vumseplutten1709', lic: 'CC0', what: 'starting a 6-cylinder motor', note: 'the M110 twin-cam six' },
  scoutling: { id: 234902, by: 'deleted_user_1995570', lic: 'CC0', what: 'Jeep CJ5 1965 warming up and driving away', note: 'the IH 152 four: a 60s four of a light 4×4' },
  steppe: { id: 187029, by: 'dobrymolodec', lic: 'CC0', what: 'car Niva', note: 'the Niva itself' },
  eightyeight: { id: 675226, by: 'craigsmith', lic: 'CC0', what: 'Land Rover starts, drives 35 mph over grassy terrain', note: 'a Land Rover four' },
  guardian: { id: 448217, by: 'Evilmikie', lic: 'CC0', what: 'VW diesel engine (TDI, revved)', note: 'the 200Tdi: a turbo-diesel four' },
  seventy: { id: 379914, by: 'Alex_hears_things', lic: 'CC0', what: '4WD Engine & Rev (Toyota Hilux diesel)', note: 'Toyota’s 3B diesel four', win: [20, 36] },
  lynx: { id: 18592, by: 'dobroide', lic: 'CC-BY-4.0', what: 'a petrol VW Golf starting, idling, revved, stopping', note: 'the Iltis’s VW 1.7 four (the GTI pull-away, CC0, tracked badly: its pitch jumped between harmonics)' },
}
/** the gear lever: [source, the shifts' onsets (s), each clip's length] */
const SHIFTS = {
  old: { id: 155305, by: 'mtsmith89', lic: 'CC0', what: '99 Ford Ranger stick shift (engine off)', at: [3.46, 5.08, 7.97, 10.84, 12.6, 14.89], len: 0.5 },
  new: { id: 697836, by: 'conicity', lic: 'CC0', what: 'Shifting Lotus Elise 1-6 interior', at: [2.72, 4.49, 6.37, 8.19, 9.94, 12.0], len: 0.42 },
}

const curl = (u) => execFileSync('curl', ['-sL', '-A', 'Mozilla/5.0', u], { maxBuffer: 64 << 20 })
function source(id) {
  const f = `${CACHE}${id}.mp3`
  if (!existsSync(f)) {
    const html = curl(`https://freesound.org/s/${id}/`).toString()
    const lq = (html.match(/https:\/\/cdn\.freesound\.org\/previews\/[^"]+-lq\.mp3/) || [])[0]
    if (!lq) throw new Error(`freesound ${id}: no preview`)
    writeFileSync(f, curl(lq.replace('-lq.mp3', '-hq.mp3')))
  }
  return f
}
const decode = (f, fs, t0 = 0, dur = 0) => {
  const a = ['-v', 'error', '-ss', String(t0)]
  if (dur) a.push('-t', String(dur))
  const raw = execFileSync('ffmpeg', [...a, '-i', f, '-ac', '1', '-ar', String(fs), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 })
  return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
}

// —— the pitch track ——
const FS = 11025, N = 4096, HOP = 256
function track(x) {
  const nF = Math.max(0, Math.floor((x.length - N) / HOP))
  const re = new Float64Array(N), im = new Float64Array(N), win = new Float64Array(N)
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)
  const fft = () => {
    for (let i = 1, j = 0; i < N; i++) { let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]] } }
    for (let len = 2; len <= N; len <<= 1) {
      const a = (-2 * Math.PI) / len, wr = Math.cos(a), wi = Math.sin(a)
      for (let i = 0; i < N; i += len) {
        let cr = 1, ci = 0
        for (let k = 0; k < len / 2; k++) {
          const p = i + k, q = p + len / 2, vr = re[q] * cr - im[q] * ci, vi = re[q] * ci + im[q] * cr
          re[q] = re[p] - vr; im[q] = im[p] - vi; re[p] += vr; im[p] += vi
          const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t
        }
      }
    }
  }
  const binHz = FS / N, NB = Math.floor(1100 / binHz), R = Math.round(40 / binHz)
  const C = []; for (let c = 0; ; c++) { const f = 12 * 2 ** (c / 48); if (f > 300) break; C.push(f) }
  const nc = C.length, score = [], rms = new Float32Array(nF)
  const m = new Float64Array(NB), w = new Float64Array(NB)
  for (let f = 0; f < nF; f++) {
    let e = 0
    for (let i = 0; i < N; i++) { const v = x[f * HOP + i]; re[i] = v * win[i]; im[i] = 0; if (i >= N / 2 - HOP && i < N / 2 + HOP) e += v * v }
    rms[f] = Math.sqrt(e / (2 * HOP))
    fft()
    for (let b = 0; b < NB; b++) m[b] = Math.log(1e-9 + Math.hypot(re[b], im[b]))
    for (let b = 0; b < NB; b++) { let s = 0, n = 0; for (let k = Math.max(0, b - R); k <= Math.min(NB - 1, b + R); k++) (s += m[k]), n++; w[b] = Math.max(0, m[b] - s / n) }
    const at = (hz) => { const b = hz / binHz, i = Math.floor(b), t = b - i; return i + 1 < NB ? w[i] * (1 - t) + w[i + 1] * t : 0 }
    const sc = new Float32Array(nc)
    for (let c = 0; c < nc; c++) { let s = 0, n = 0; for (let h = 1; h * C[c] < 1000 && h <= 30; h++) { s += at(h * C[c]) * 0.84 ** (h - 1); n++ } sc[c] = n >= 3 ? s : 0 }
    score.push(sc)
  }
  const JUMP = 6, PEN = 0.15
  let cost = Float64Array.from(score[0] ?? [], (s) => -s)
  const back = []
  for (let f = 1; f < nF; f++) {
    const nx = new Float64Array(nc), bk = new Int16Array(nc)
    for (let c = 0; c < nc; c++) { let best = Infinity, bi = c; for (let d = -JUMP; d <= JUMP; d++) { const p = c + d; if (p < 0 || p >= nc) continue; const v = cost[p] + (PEN * Math.abs(d)) / JUMP; if (v < best) (best = v), (bi = p) } nx[c] = best - score[f][c]; bk[c] = bi }
    cost = nx; back.push(bk)
  }
  let c = 0; for (let k = 1; k < nc; k++) if (cost[k] < cost[c]) c = k
  const path = new Int16Array(nF); if (nF) path[nF - 1] = c
  for (let f = nF - 1; f > 0; f--) { c = back[f - 1][c]; path[f - 1] = c }
  const f0 = Float32Array.from(path, (p) => C[p])
  const conf = Float32Array.from(score, (s, f) => { const v = [...s].sort((a, b) => a - b); return s[path[f]] / (v[v.length >> 1] + 1e-6) })
  return { nF, f0, conf, rms }
}

function analyse(x) {
  const { nF, f0, conf, rms } = track(x)
  // the idle: low among the sure frames' pitches (the 8th percentile — a recording driven off has its idle only at
  //  the start; below it the starter's crank and a stall, left out by ratio ≥ 0.8)
  const sure = []
  for (let i = 0; i < nF; i++) if (conf[i] > 1.6) sure.push(f0[i])
  sure.sort((a, b) => a - b)
  const idle = sure[Math.floor(sure.length * 0.08)] ?? 1
  const rs = [...rms].sort((a, b) => a - b), quiet = 0.125 * (rs[rs.length >> 1] ?? 0) // (silence: under a quarter of the median — a mostly-idle recording's idle is its quietest and must stay)
  const ratio = Float32Array.from(f0, (v) => v / idle), ok = new Uint8Array(nF), dir = new Int8Array(nF)
  for (let i = 0; i < nF; i++) {
    const d = i > 0 ? Math.abs(Math.log2(ratio[i] / ratio[i - 1])) : 0
    ok[i] = conf[i] > 1.6 && ratio[i] >= 0.8 && rms[i] > 2 * quiet && d <= 0.08 ? 1 : 0
    const a = ratio[Math.max(0, i - 3)], b = ratio[Math.min(nF - 1, i + 3)], s = Math.log2(b / a) / (6 * HOP / FS)
    dir[i] = s > 0.35 ? 1 : s < -0.35 ? -1 : 0 // (an octave in ~3 s or faster: the revs moving)
  }
  // lone usable frames dropped: a grain needs ~120 ms of usable sound ahead of it
  for (let i = 0; i < nF; ) { if (!ok[i]) { i++; continue } let j = i; while (j < nF && ok[j]) j++; if (j - i < 6) for (let k = i; k < j; k++) ok[k] = 0; i = j }
  return { nF, ratio, ok, dir, rms, idle }
}

const q = (v, k) => Math.round(v * k) / k
// (ONLY=car,car… — those alone; TRY=car:id — one car from another recording, its files under engine/try/)
const ONLY = process.env.ONLY?.split(','), TRY = process.env.TRY?.split(':')
const list = TRY ? [[TRY[0], { id: +TRY[1], by: '?', lic: '?', what: 'a try' }]] : Object.entries(ENGINES).filter(([c]) => !ONLY || ONLY.includes(c))
const DEST = TRY ? `${OUT}try/` : OUT
mkdirSync(DEST, { recursive: true })
for (const [car, e] of list) {
  if (e.same) { writeFileSync(`${DEST}${car}.json`, JSON.stringify({ same: e.same })); continue }
  const src = source(e.id)
  const w0 = e.win?.[0] ?? 0, x = decode(src, FS, w0, e.win ? e.win[1] - w0 : 0)
  const a = analyse(x)
  // the 35 s with the most usable frames (the revs above the idle counted 3×)
  const W = Math.min(a.nF, Math.round((35 * FS) / HOP)), val = (i) => (a.ok[i] ? (a.ratio[i] > 1.3 ? 3 : 1) : 0)
  let best = 0, bi = 0, s = 0
  for (let i = 0; i < W; i++) s += val(i)
  best = s
  for (let i = W; i < a.nF; i++) { s += val(i) - val(i - W); if (s > best) (best = s), (bi = i - W + 1) }
  const t0 = w0 + (bi * HOP) / FS, dur = (W * HOP) / FS + N / FS
  // its level: the idle's frames at −26 dBFS
  const idleR = []
  for (let i = bi; i < bi + W; i++) if (a.ok[i] && a.ratio[i] < 1.15) idleR.push(a.rms[i])
  idleR.sort((p, r) => p - r)
  const ref = idleR[idleR.length >> 1] || [...a.rms.slice(bi, bi + W)].sort((p, r) => p - r)[W >> 1] || 0.05
  const gain = Math.min(30, 10 ** (-26 / 20) / ref)
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(t0), '-t', String(dur), '-i', src, '-ac', '1', '-ar', '44100', '-af', `volume=${gain.toFixed(4)},alimiter=limit=0.95:attack=2:release=50`, '-c:a', 'libmp3lame', '-b:a', '96k', `${DEST}${car}.mp3`])
  // the table, from the window's start (frame i's centre at (i·HOP + N/2) / FS s from it)
  const fr = (i) => i + bi
  const tab = {
    src: `https://freesound.org/s/${e.id}/`, by: e.by, licence: e.lic, what: e.what,
    hop: HOP / FS, centre: N / 2 / FS, n: W, f0: q(a.idle, 100),
    ratio: Array.from({ length: W }, (_, i) => q(a.ratio[fr(i)], 1000)),
    ok: Array.from({ length: W }, (_, i) => a.ok[fr(i)]).join(''),
    dir: Array.from({ length: W }, (_, i) => '-0+'[a.dir[fr(i)] + 1]).join(''),
    level: Array.from({ length: W }, (_, i) => q((a.rms[fr(i)] * gain) / 10 ** (-26 / 20), 100)),
  }
  const okN = [...tab.ok].filter((c) => c === '1').length, top = Math.max(...tab.ratio.filter((r, i) => tab.ok[i] === '1'))
  writeFileSync(`${DEST}${car}.json`, JSON.stringify(tab))
  console.log(`${car.padEnd(11)} ${String(e.id).padEnd(7)} ${t0.toFixed(1).padStart(5)} s + ${dur.toFixed(1)} s, usable ${((100 * okN) / W).toFixed(0)} %, revs to ×${top.toFixed(2)} the idle, gain ${gain.toFixed(2)}`)
}
for (const [kind, s] of TRY || ONLY ? [] : Object.entries(SHIFTS)) {
  const src = source(s.id)
  s.at.forEach((t, k) => {
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(Math.max(0, t - 0.02)), '-t', String(s.len), '-i', src, '-ac', '1', '-ar', '44100', '-af', `afade=t=out:st=${(s.len - 0.12).toFixed(2)}:d=0.12,loudnorm=I=-20:TP=-2`, '-c:a', 'libmp3lame', '-b:a', '64k', `${OUT}shift_${kind}_${k}.mp3`])
  })
  console.log(`shift_${kind}: ${s.at.length} clips from ${s.id}`)
}
