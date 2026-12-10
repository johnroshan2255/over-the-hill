// chromebook.mjs — THE GAME AS A CHROMEBOOK WOULD RUN IT, in a window to play (2026-12-10 — the user: "make my chrome
// act like Intel HD graphics, like a Chromebook"). Chrome cannot slow a GPU, so what a Chromebook changes is stood in
// for as the project judges them (memory: players on Chromebooks & phones; docs/PERF.md "Chromebooks"):
//   - the game's own WEAK-GPU path (`?gpu=weak` — quality.ts: an Intel HD / UHD's way: WebGL2, MSAA 2×, one pixel per
//     CSS pixel, the 512 ground cache, no rock relief) at the tier asked (ULTRA, as the user plays)
//   - the CPU THROTTLED ×CPU (4 — a Celeron / MediaTek Chromebook against this laptop; 6 for the slowest), for every
//     tab the window opens, while this script runs
//   - a 1366 × 768 screen
// Its own Chrome profile (a temp folder): the user's saves and settings in their own Chrome are not touched.
//   npx vite build && npx vite preview --port 4173 &   node scripts/harness/chromebook.mjs
//   env: PORT (4173) CPU (4) TIER (ultra) Q (more of the URL, e.g. "intro=1&save=0")
// Close the window to end it.
import puppeteer from 'puppeteer-core'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'

const PORT = process.env.PORT || 4173, CPU = +(process.env.CPU || 4), TIER = process.env.TIER || 'ultra'
const W = 1366, H = 768
const url = `http://localhost:${PORT}/?gpu=weak&tier=${TIER}${process.env.Q ? '&' + process.env.Q : ''}`
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-chromebook-'))
const b = await puppeteer.launch({
  executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),
  headless: false, userDataDir: profile, defaultViewport: null,
  ignoreDefaultArgs: ['--enable-automation', '--mute-audio'],
  args: [`--window-size=${W},${H + 87}`, '--no-first-run', '--no-default-browser-check', '--autoplay-policy=no-user-gesture-required'],
})
// (each page throttled — the first and any opened after)
const slow = async (t) => { if (t.type() !== 'page') return; const p = await t.page(); if (!p) return; const s = await p.createCDPSession(); await s.send('Emulation.setCPUThrottlingRate', { rate: CPU }) }
b.on('targetcreated', (t) => slow(t).catch(() => {}))
const [p] = await b.pages()
await slow(p.target())
await p.setViewport(null).catch(() => {})
await p.goto(url)
console.log(`a Chromebook's way: ${url}\n  the CPU ×${CPU} slower, ${W} × ${H} — close the window to end`)
await new Promise((r) => b.on('disconnected', r))
fs.rmSync(profile, { recursive: true, force: true })
