// newgame.mjs — A NEW GAME IS A NEW PLAYER'S (2026-12-09 — the user: "when i start new game make sure all money, bought
// cars and all will be gone — like a new player starts a game"): a player with money, a bought car (the Lynx, picked,
// in its own paint), upgrades, kits, regions, today's crate taken, the reveal seen — NEW GAME (save.ts requestErase,
// then the page) — and in the game: the Offroader in its own colour, 0 ◆, no car bought, no upgrade, no kit, nothing
// unlocked; the crate's mark and the reveal's gone; the HELPERS' marks gone (that night: they show again); the screen's
// settings kept (the quality), the game's back to the defaults (the gearbox); the co-op account kept. Then the start: the ridge's knoll, 06:57.  (a dev server — PORT, 5200)
import puppeteer from 'puppeteer-core'
const PORT = process.env.PORT || 5200
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, w) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${w}`); if (!c) ok = false; return c }
const b = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'}`, '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(e.message) })
// (the old player's browser: written before the page's own code runs — once: the reload below must not write it back)
await p.evaluateOnNewDocument(() => {
  if (sessionStorage.getItem('t.seeded')) return
  sessionStorage.setItem('t.seeded', '1')
  localStorage.setItem('overhill.settings.v1', JSON.stringify({ car: 'lynx', ride: 'car', paints: { lynx: '#2255aa', offroader: '#aa2222' }, quality: 'low', gearbox: 'manual' }))
  localStorage.setItem('overhill.journal.v1', JSON.stringify({ v: 1, coins: 5400, paints: [], cars: ['lynx', 'sierra'], kits: 2, upgrades: { lynx: { engine: [2, 2] } } }))
  localStorage.setItem('overhill.progress.v1', JSON.stringify({ v: 1, map: 'valley', car: 'lynx', x: -139, z: -1123, heading: 0, hour: 9, travelled: 5000, playSeconds: 900, savedAt: Date.now() }))
  localStorage.setItem('oth.regions.valley', '[0,1,2]')
  localStorage.setItem('overhill.crate.v1', String(Math.floor(Date.now() / 864e5)))
  localStorage.setItem('oth.revealSeen', '1')
  localStorage.setItem('oth.tutorial', 'done')
  localStorage.setItem('oth.tour', '1')
  localStorage.setItem('oth.howto', '1')
  localStorage.setItem('oth.intro', 'seen')
  localStorage.setItem('overhill.player.v1', JSON.stringify({ id: 'p_test', name: 'Tester', token: 't' }))
  sessionStorage.setItem('overhill.erase', '1')   // (NEW GAME pressed on the title: save.ts requestErase)
})
await p.goto(`http://localhost:${PORT}/?sound=0&solorace=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 600000, polling: 500 })
// (a new game opens with THE FILM — its mark erased with the rest: it plays; held Space skips it — Intro.ts)
const film = await p.evaluate(() => window.__oth.intro.on)
// (the film's own code fetched? — Intro.ts / IntroScore.ts: a dynamic import, only when it plays)
const document_film_loaded = await p.evaluate(() => performance.getEntriesByType('resource').some((r) => /\/(Intro|IntroScore)[.-]/.test(r.name)))
await sleep(1500)
await p.keyboard.down('Space'); await sleep(900); await p.keyboard.up('Space')
await p.waitForFunction(() => !window.__oth.intro.on, { timeout: 8000, polling: 100 }).catch(() => {})
// (2026-12-27: the start's three cars — StartPick.ts; the Offroader taken here, startpick.mjs has the rest)
check(await p.evaluate(() => !!window.__oth.pick), "the start's three cars to choose from")
await p.evaluate(() => window.__oth.pick?.pick(1)); await sleep(600)
await p.evaluate(() => window.__oth.pick?.take())
await p.waitForFunction(() => !window.__oth.pick, { timeout: 60000, polling: 100 })
await sleep(2500)
const s = await p.evaluate(() => {
  const o = window.__oth, j = JSON.parse(localStorage.getItem('overhill.journal.v1') || 'null'), st = JSON.parse(localStorage.getItem('overhill.settings.v1') || '{}')
  return { kitsNow: o.kits, car: o.car.id, paint: o.car.paint ?? null, coins: o.coins, jcars: j?.cars ?? [], up: j?.upgrades ?? {}, kits: j?.kits ?? 0, regions: localStorage.getItem('oth.regions.valley'), crate: localStorage.getItem('overhill.crate.v1'), reveal: localStorage.getItem('oth.revealSeen'), tut: localStorage.getItem('oth.tutorial'), tour: localStorage.getItem('oth.tour'), howto: localStorage.getItem('oth.howto'), acct: localStorage.getItem('overhill.player.v1'), touring: (window.__oth.tour.isOpen && !!document.querySelector('.oth-hank.on')) || !!document.querySelector('.oth-guide .oth-tut-hank, .oth-tut-hank'), intro: localStorage.getItem('oth.intro'), tips: !!document.querySelector('.oth-tip.on, .oth-objective.on, [class*=objective][class~=on]'), st: { car: st.car, paints: st.paints, quality: st.quality, gearbox: st.gearbox }, x: o.car.pos.x, z: o.car.pos.z, hour: o.hour }
})
console.log('  ', JSON.stringify(s))
check(s.car === 'offroader', `in the Offroader (${s.car})`)
check(!s.paint, `in its own colour (${s.paint})`)
// (a new player's: ◆ 100 and two repair kits — journal.ts NEW_COINS / NEW_KITS, 2026-12-11)
check(s.coins === 100 && s.kitsNow === 2, `◆ 100 and 2 repair kits (${s.coins} ◆, ${s.kitsNow} kits)`)
check(s.jcars.filter((c) => c !== 'offroader').length === 0 && !Object.keys(s.up).length, `no car bought, no upgrade (the old kits gone: 2, a new player's — ${JSON.stringify(s.jcars)})`)
check(!s.regions || s.regions === '[]', `nothing unlocked (${s.regions})`)
check(s.crate === null && s.reveal === null, "the crate's mark and the reveal's gone")
check(s.st.car === 'offroader' && !Object.keys(s.st.paints ?? {}).length, 'the settings: the car picked back to the Offroader, no paints')
check(s.st.quality === 'low' && s.st.gearbox === 'auto', 'the screen\'s settings kept (quality), the game\'s back to the defaults (gearbox)')
check(!!s.acct, 'the co-op account kept')
// (the film OFF for players since 2026-12-10 — features.ts FILM_ON: CrazyGames wants play at once; FILM=1 when it's on)
if (process.env.FILM === '1') check(film && s.intro === 'seen', "THE FILM played (its mark erased — and kept again as it started)")
else check(!film && !document_film_loaded, 'NO FILM: straight into play (the film off — features.ts FILM_ON; its code never fetched)')
check(s.touring, 'the HELPER on the screen after it — Hank on the radio (its mark erased — shown again, marked as it starts)')
check(s.howto === null, "How to play's mark erased")
// (2026-12-15 — the user: "spawn at the first tower, and Hank tells him how to unlock it": under Fork Lookout at 09:00 —
//  start.ts spawn; the knoll at 06:57 the one before)
//  (2026-12-27: on the base 45 m up the road — start.ts base)
check(Math.hypot(s.x + 224, s.z + 298) < 3 && Math.abs(s.hour - 9) < 0.25, `the start: under Fork Lookout at 09:00 (${s.x.toFixed(0)}, ${s.z.toFixed(0)}, ${s.hour.toFixed(2)})`)
check(errs.length === 0, `no page errors${errs.length ? ': ' + errs[0] : ''}`)
await b.close()
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
