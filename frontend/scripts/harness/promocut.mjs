// promocut.mjs <footage dir> <edit.json> <out dir> — THE PREVIEW VIDEO CUT, by ffmpeg alone (2026-12-21: promocut.py's
// cut without Python — the Windows laptop has none). The same edit.json:
//   { "cover": "<landscape cover png>", "coverP": "<portrait cover png, 2:3>", "hold": 0.5, "fade": 0.3,
//     "clips": [ { "dir": "film_60.5-62.5", "from": 0.2, "len": 1.6, "px": 0.5 }, … ] }
//   from / len: seconds into that folder's frames (f_00000.jpg …, 30 a second); px: where the 2:3 cut's middle sits
//   across the frame (0 left … 1 right). The cover held `hold` s, dissolving into the first clip over `fade` s; then cuts.
// Writes <out>/landscape_1920x1080.mp4 and <out>/portrait_1080x1620.mp4 — H.264, 30 fps, no sound, the cover the first
// frame (CrazyGames: 15–20 s, ≤ 50 MB, "use your static cover as the opening frame").
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const [src, editPath, out] = process.argv.slice(2)
if (!out) { console.log('usage: node promocut.mjs <footage dir> <edit.json> <out dir>'); process.exit(1) }
const E = JSON.parse(fs.readFileSync(editPath, 'utf8'))
const FPS = 30
fs.mkdirSync(out, { recursive: true })
const tmp = fs.mkdtempSync(path.join(out, 'cut_'))
const ff = (args) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args], { stdio: 'inherit' })
const enc = ['-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-r', String(FPS)]

for (const [kind, W, H] of [['landscape', 1920, 1080], ['portrait', 1080, 1620]]) {
  const segs = []
  // the cover, held (and through the dissolve)
  const hold = E.hold ?? 0.5, fade = E.fade ?? 0.3
  const cov = path.join(tmp, `${kind}_cover.mp4`)
  ff(['-loop', '1', '-i', kind === 'landscape' ? E.cover : E.coverP, '-t', String(hold + fade), '-vf', `scale=${W}:${H}:flags=lanczos,setsar=1`, ...enc, cov])
  E.clips.forEach((c, i) => {
    const s = path.join(tmp, `${kind}_${String(i).padStart(2, '0')}.mp4`)
    // (the 2:3 strip of the 16:9 frame: 720 × 1080 of 1920 × 1080, placed at px, up to 1080 × 1620)
    const crop = kind === 'landscape' ? `scale=${W}:${H}:flags=lanczos` : `scale=1920:1080:flags=lanczos,crop=720:1080:${Math.round(Math.min(1200, Math.max(0, (c.px ?? 0.5) * 1920 - 360)))}:0,scale=${W}:${H}:flags=lanczos`
    ff(['-framerate', String(FPS), '-start_number', String(Math.round(c.from * FPS)), '-i', path.join(src, c.dir, 'f_%05d.jpg'),
      '-frames:v', String(Math.round(c.len * FPS)), '-vf', `${crop},setsar=1`, ...enc, s])
    segs.push(s)
  })
  // the cover dissolving into the first clip; the rest cut on
  const head = path.join(tmp, `${kind}_head.mp4`)
  ff(['-i', cov, '-i', segs[0], '-filter_complex', `[0][1]xfade=transition=fade:duration=${fade}:offset=${hold},format=yuv420p`, ...enc, head])
  const list = path.join(tmp, `${kind}.txt`)
  fs.writeFileSync(list, [head, ...segs.slice(1)].map((f) => `file '${path.resolve(f).replace(/\\/g, '/')}'`).join('\n'))
  const mp4 = path.join(out, `${kind}_${W}x${H}.mp4`)
  ff(['-f', 'concat', '-safe', '0', '-i', list, ...enc, '-an', '-movflags', '+faststart', mp4])
  const dur = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', mp4]).toString().trim()
  console.log(`${mp4}: ${(+dur).toFixed(2)} s, ${(fs.statSync(mp4).size / 1e6).toFixed(1)} MB`)
}
fs.rmSync(tmp, { recursive: true, force: true })
