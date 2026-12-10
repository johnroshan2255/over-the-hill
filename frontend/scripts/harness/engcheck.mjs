// THE RECORDED ENGINES, rendered off-line (2026-12-09 — docs/REST.md): the worklet's own EngineCore run in Node on each
// car's recording (public/oth/audio/engine/<car>.mp3 + .json) through one drive — the key, idle, a pull to near the
// redline under load, a lift, a gear change, the pull again, idle, the key off — and the same with the synth alone.
//   node scripts/harness/engcheck.mjs [out-dir] (CARS=a,b)
// Prints each car's loudness (dBFS, the pull's and the idle's) for both — the recording must sit where the synth sat
// (REC_K) —, the share of the drive above the recording's revs, and writes <out>/<car>.wav (+ _synth.wav) to listen to,
// <out>/<car>.png (the spectrogram 0–2 kHz: the harmonics must follow the revs without a break).
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const OUT = process.argv[2] ?? '/tmp/engcheck'
mkdirSync(OUT, { recursive: true })
// the worklet's code out of engineSynth.ts: the string between the backticks, run here as a module
const src = readFileSync('src/oth/engineSynth.ts', 'utf8')
const code = src.slice(src.indexOf('ENGINE_WORKLET = /* js */ `') + 'ENGINE_WORKLET = /* js */ `'.length, src.lastIndexOf('`'))
const mod = `${OUT}/_core.mjs`
writeFileSync(mod, code + '\nexport { EngineCore }\n')
const { EngineCore } = await import(pathToFileURL(mod).href + '?' + Date.now())
// the voices (the same table as the game's): parsed out of the TS by evaluating its object literals is fragile —
// the synth's own default voice stands in for the comparison
const FS = 48000
const cat = readFileSync('src/gameplay/vehicle/catalogue.ts', 'utf8')
const CARS = process.env.CARS?.split(',') ?? [...cat.matchAll(/\['(\w+)', '[^']+', '\d{4}', '(\w+)'/g)].map((m) => m[1]).concat('offroader')
const SPECS = readFileSync('src/gameplay/vehicle/specs.ts', 'utf8')
function revs(car) {
  // the car's idle and redline from its sheet (rpm), as the game resolves them (power.idle / redline — defaults 800 / 5000)
  const at = SPECS.indexOf(`\n  ${car}: {`)
  const blk = at >= 0 ? SPECS.slice(at, at + 1200) : ''
  const idle = +(blk.match(/idleRpm:\s*([\d.]+)/)?.[1] ?? blk.match(/idle:\s*([\d.]+)/)?.[1] ?? 750)
  const red = +(blk.match(/redline(?:Rpm)?:\s*([\d.]+)/)?.[1] ?? 5000)
  return { idle, red }
}
function load(car) {
  let t = JSON.parse(readFileSync(`public/oth/audio/engine/${car}.json`, 'utf8'))
  let f = car
  if (t.same) { f = t.same; t = JSON.parse(readFileSync(`public/oth/audio/engine/${f}.json`, 'utf8')) }
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', `public/oth/audio/engine/${f}.mp3`, '-ac', '1', '-ar', String(FS), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 })
  const data = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
  return { data, sr: FS, hop: t.hop, centre: t.centre, f0: t.f0 ?? 30, ratio: Float32Array.from(t.ratio), ok: Uint8Array.from(t.ok, (c) => +c), dir: Int8Array.from(t.dir, (c) => '-0+'.indexOf(c) - 1), level: Float32Array.from(t.level) }
}
// the drive: [t, rpm (× of idle … redline), load, throttle, event]
function drive(idle, red) {
  const k = []
  const at = (u) => idle + (red - idle) * u
  for (let t = 0; t < 22; t += 0.01) {
    let rpm = idle, ld = 0, th = 0
    if (t < 3) rpm = idle
    else if (t < 8) { const u = (t - 3) / 5; rpm = at(0.9 * u); ld = 0.9; th = 1 }            // the pull in 1st
    else if (t < 8.4) { rpm = at(0.9) - (at(0.9) - at(0.55)) * ((t - 8) / 0.4); ld = -0.3 } // the change: a lift
    else if (t < 12) { const u = (t - 8.4) / 3.6; rpm = at(0.55 + 0.35 * u); ld = 0.85; th = 1 } // the pull in 2nd
    else if (t < 15) { const u = (t - 12) / 3; rpm = at(0.9) - (at(0.9) - idle * 1.2) * u; ld = -0.5 } // off the gas
    else rpm = idle
    k.push([t, rpm, ld, th])
  }
  return k
}
function render(core, idle, red) {
  const steps = drive(idle, red), out = new Float32Array(Math.round(22 * FS)), blk = new Float32Array(480)
  core.event('start')
  let s = 0
  for (const [t, rpm, ld, th] of steps) {
    core.set(rpm, ld, th, idle, red)
    if (Math.abs(t - 8.2) < 0.005) core.event('shift')
    if (Math.abs(t - 20.5) < 0.005) core.event('stop')
    core.process(blk)
    out.set(blk.subarray(0, Math.min(480, out.length - s)), s); s += 480
  }
  return out
}
const db = (x, a, b) => { let e = 0; for (let i = Math.round(a * FS); i < Math.round(b * FS); i++) e += x[i] * x[i]; return 10 * Math.log10(e / ((b - a) * FS) + 1e-12) }
const wav = (f, x) => {
  const b = Buffer.alloc(44 + x.length * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22)
  b.writeUInt32LE(FS, 24); b.writeUInt32LE(FS * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40)
  for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(x[i] * 32767))), 44 + i * 2)
  writeFileSync(f, b)
}
console.log('car          idle  red   rec: idle  pull   | synth: idle  pull  | above the recording')
for (const car of CARS) {
  if (!existsSync(`public/oth/audio/engine/${car}.json`)) { console.log(car, 'no recording'); continue }
  const { idle, red } = revs(car)
  const a = new EngineCore(FS); a.setRec(load(car))
  const y = render(a, idle, red)
  const b = new EngineCore(FS)
  const z = render(b, idle, red)
  const top = a.rec.top, above = drive(idle, red).filter(([, r]) => r / idle > top).length / 2200
  wav(`${OUT}/${car}.wav`, y); wav(`${OUT}/${car}_synth.wav`, z)
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', `${OUT}/${car}.wav`, '-lavfi', 'aresample=4000,showspectrumpic=s=900x220:legend=0:fscale=lin:color=intensity:gain=2', `${OUT}/${car}.png`])
  console.log(`${car.padEnd(12)} ${String(idle).padEnd(5)} ${String(red).padEnd(5)} ${db(y, 1.5, 2.8).toFixed(1).padStart(6)} ${db(y, 5, 7.5).toFixed(1).padStart(6)}   | ${db(z, 1.5, 2.8).toFixed(1).padStart(6)} ${db(z, 5, 7.5).toFixed(1).padStart(6)} | ${(above * 100).toFixed(0)} % of the drive (top ×${top.toFixed(2)})`)
}
