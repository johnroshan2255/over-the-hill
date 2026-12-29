// cgsave.mjs — THE PROGRESS WITH THE PLAYER'S CRAZYGAMES ACCOUNT (src/store.ts, 2026-12-23), on the RELEASE build:
//   real     CrazyGames' own SDK (sdk.crazygames.com, as it runs on localhost): played, closed, back — CONTINUE, the same
//            journey; nothing of the player's outside their Data module
//   cloud    one account, two computers (two browser profiles, a stand-in SDK over one shared account): played on the first,
//            CONTINUE on the second; its graphics settings its own; NEW GAME on the second erases, the co-op account kept
//   off      the Data module switched off (the form answered "No"): the browser keeps it, CONTINUE after a reload
//   blocked  the SDK refused (an ad blocker): the title at once, the browser keeps it
//   late     the SDK comes after the wait: this visit is the browser's, the account's save NEVER written over
//   node scripts/harness/cgsave.mjs [real,cloud,…]     env: URL, or PORT (4173 — a release build's preview)
import puppeteer from 'puppeteer-core'
const PORT = process.env.PORT || 4173, ONLY = process.argv[2]?.split(',') ?? ['real', 'cloud', 'off', 'blocked', 'late']
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), URL_ = `${process.env.URL || `http://localhost:${PORT}/`}?sdk=1`
let bad = 0; const check = (c, w) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${w}`); if (!c) bad++ }
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 200000, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : 'metal'}`, '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const PKEY = 'overhill.progress.v1', errs = []
/** the stand-in SDK: `data` as theirs — in memory, written through at once */
const stub = (mode, json) => `(() => { const D = ${json}; const off = () => { throw { code: 'dataModuleDisabled' } }; const put = () => window.cloudPut(JSON.stringify(D))
  window.CrazyGames = { SDK: { environment: 'crazygames', init: () => new Promise((r) => setTimeout(r, 150)), game: { settings: {}, loadingStart() {}, loadingStop() {}, gameplayStart() { window.__started = 1 }, gameplayStop() {}, happytime() {}, updateRoom() {}, leftRoom() {}, addSettingsChangeListener() {}, addJoinRoomListener() {} },
    user: { isUserAccountAvailable: true, getUser: async () => ({ username: 'Asha' }), systemInfo: { device: { type: 'desktop' } } },
    data: ${mode === 'off' ? '{ getItem: off, setItem: off, removeItem: off, clear: off }' : "{ getItem: (k) => { window.__gets = (window.__gets ?? 0) + 1; return Object.hasOwn(D, k) ? D[k] : null }, setItem: (k, v) => { window.__sets = (window.__sets ?? 0) + 1; D[k] = String(v); put() }, removeItem: (k) => { delete D[k]; put() } }"} } } })()`
async function open(ctx, mode, cloud, seedLocal) {
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(`${mode}: ${e.message}`))
  if (mode !== 'real') {
    await p.exposeFunction('cloudPut', (j) => { cloud.d = JSON.parse(j); cloud.puts = (cloud.puts ?? 0) + 1 })
    await p.setRequestInterception(true)
    p.on('request', async (r) => { if (!r.url().startsWith('https://sdk.crazygames.com/')) { void r.continue(); return } if (mode === 'blocked') { void r.abort('blockedbyclient'); return } if (mode === 'late') await wait(10500); r.respond({ status: 200, contentType: 'text/javascript', body: stub(mode, JSON.stringify(cloud.d)) }).catch(() => {}) })
  }
  if (seedLocal) await p.evaluateOnNewDocument(seedLocal)
  const t = Date.now(); await p.goto(URL_, { waitUntil: 'domcontentloaded' }); await p.waitForSelector('.oh-item', { timeout: 60000 })
  return { p, title: Date.now() - t }
}
const items = (p) => p.evaluate(() => [...document.querySelectorAll('.oh-item')].map((e) => e.textContent.trim()))
const press = (p, re) => p.evaluate((s) => { const e = [...document.querySelectorAll('.oh-item, .oh-warn button, button')].find((q) => new RegExp(s, 'i').test(q.textContent)); if (!e) throw new Error('no ' + s); e.click() }, re)
const inPlay = (p) => p.waitForFunction(() => performance.getEntriesByName('oth:shown').length && !document.querySelector('.oh-front'), { timeout: 150000, polling: 200 })
/** (a new player's first minute, since 2026-12-27: one of the three cars taken — nothing is saved before that —, then the 7-day bonus claimed and shut) */
const settle = async (p) => {
  const shown = (q, ms) => p.waitForSelector(q, { timeout: ms, visible: true }).then(() => true, () => false)
  if (!await shown('.sp.on .sp-tag', 4000)) return
  await wait(2500); await p.evaluate(() => document.querySelectorAll('.sp-tag')[0].click())
  await wait(900); await p.evaluate(() => document.querySelector('.sp-take').click())
  if (await shown('.db .db-go', 40000)) for (let i = 0; i < 2; i++) { await wait(900); await p.evaluate(() => document.querySelector('.db-go')?.click()) }
}
const drive = async (p, s) => { await settle(p); await wait(1500); await p.keyboard.down('KeyW'); await wait(s * 1000); await p.keyboard.up('KeyW'); await wait(500) }
/** (played on for a save at least — 6 s apart: a closed tab's own can't be counted on) */
const leave = async (p) => { await wait(1000); await p.goto('about:blank'); await wait(400) }
const local = (p, k) => p.evaluate((q) => localStorage.getItem(q), k)

const T = {
  async real() {
    const ctx = await b.createBrowserContext(), a = await open(ctx, 'real', {})
    console.log(`      (the title ${a.title} ms, with their real SDK)`)
    check((await items(a.p)).some((s) => /^Play/.test(s)), 'real: a new player: Play')
    await press(a.p, '^Play'); await inPlay(a.p); await drive(a.p, 8); await leave(a.p)
    const c = await open(ctx, 'real', {}), s = await c.p.evaluate((k) => { const q = Object.keys(localStorage).filter((x) => x.startsWith('SDK_DATA')); return { box: q, pr: q.length ? JSON.parse(localStorage.getItem(q[0])).data[k] : null, loose: Object.keys(localStorage).filter((x) => /^(overhill|oth)\./.test(x)) } }, PKEY)
    check(!!s.pr && JSON.parse(s.pr).travelled > 5, `real: saved by their Data module (${s.box}; ${s.pr ? JSON.parse(s.pr).travelled.toFixed(0) : 0} m driven)`)
    check(!s.loose.some((k) => /progress|journal|regions|found|survey|damage|fuel/.test(k)), `real: none of the player's outside it (the device's own: ${s.loose.join(', ')})`)
    check((await items(c.p)).some((q) => /^Continue/.test(q)), 'real: back: Continue')
    await press(c.p, '^Continue'); await inPlay(c.p); await wait(1500); await leave(c.p)
    const e = await open(ctx, 'real', {}), z = JSON.parse(await e.p.evaluate((k) => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((x) => x.startsWith('SDK_DATA')))).data[k], PKEY)), was = JSON.parse(s.pr)
    check(z.travelled >= was.travelled - 1 && Math.hypot(z.x - was.x, z.z - was.z) < 15, `real: continued where it was left (${Math.hypot(z.x - was.x, z.z - was.z).toFixed(1)} m off)`); await ctx.close()
  },
  async cloud() {
    const cloud = { d: {} }, one = await b.createBrowserContext(), two = await b.createBrowserContext()
    const low = () => { if (location.protocol === 'http:' && !localStorage.getItem('overhill.settings.v1')) localStorage.setItem('overhill.settings.v1', '{"quality":"low"}') }
    const a = await open(one, 'cloud', cloud, low); await press(a.p, '^Play'); await inPlay(a.p); await drive(a.p, 14); await leave(a.p)
    const pr = JSON.parse(cloud.d[PKEY] ?? 'null'); check(pr?.travelled > 5, `cloud: computer 1 played: with the account (${pr?.travelled.toFixed(0)} m; ${(JSON.stringify(cloud.d).length / 1024).toFixed(1)} KB of 1024, ${cloud.puts} writes)`)
    const j = JSON.parse(cloud.d['overhill.journal.v1'] ?? '{}'); console.log(`      (kept: ${Object.keys(cloud.d).join(', ')})`)
    const c = await open(two, 'cloud', cloud); const it = await items(c.p)
    check(it.some((s) => /^Continue/.test(s)), `cloud: computer 2, never played on: ${it[0]}`)
    check(!/"quality"/.test(cloud.d['overhill.settings.v1'] ?? '') && !/"low"/.test(await local(c.p, 'overhill.settings.v1') ?? ''), "cloud: computer 1's graphics are not computer 2's")
    await press(c.p, '^Continue'); await inPlay(c.p); await drive(c.p, 12); await c.p.keyboard.press('Escape'); await wait(500)
    const n = await c.p.evaluate(() => [window.__gets ?? 0, window.__sets ?? 0]); check(n[0] < 40 && n[1] < 60, `cloud: their SDK asked ${n[0]} times, told ${n[1]}, over a load and a drive (each a line in the Preview's log: thousands froze it)`)
    await leave(c.p)
    const q = JSON.parse(cloud.d[PKEY]); check(q.travelled >= pr.travelled - 1 && Math.hypot(q.x - pr.x, q.z - pr.z) < 250, `cloud: the same journey there (${Math.hypot(q.x - pr.x, q.z - pr.z).toFixed(1)} m off)`)
    cloud.d['overhill.player.v1'] = '{"id":"keep","token":"t","name":"Asha"}'; cloud.d['overhill.keys'] = JSON.stringify([...new Set([...JSON.parse(cloud.d['overhill.keys']), 'overhill.player.v1', 'oth.regions.valley'])]); cloud.d['oth.regions.valley'] = '[1,2]'
    const e = await open(two, 'cloud', cloud); await press(e.p, '^New game'); await wait(300); await press(e.p, 'Erase everything'); await wait(2500); await inPlay(e.p)
    check(cloud.d['oth.regions.valley'] === undefined || cloud.d['oth.regions.valley'] === '[]', 'cloud: NEW GAME: the account starts afresh'); check(/keep/.test(cloud.d['overhill.player.v1'] ?? ''), 'cloud: … its co-op name and friends kept')
    await one.close(); await two.close()
  },
  async off() {
    const cloud = { d: {} }, ctx = await b.createBrowserContext(), a = await open(ctx, 'off', cloud); await press(a.p, '^Play'); await inPlay(a.p); await drive(a.p, 5); await leave(a.p)
    const c = await open(ctx, 'off', cloud); check((await items(c.p)).some((s) => /^Continue/.test(s)) && !!(await local(c.p, PKEY)), 'off: their Data module off: the browser keeps it, Continue'); await ctx.close()
  },
  async blocked() {
    const ctx = await b.createBrowserContext(), a = await open(ctx, 'blocked', { d: {} }, `if (location.protocol === 'http:' && !localStorage.getItem('${PKEY}')) localStorage.setItem('${PKEY}', '{"v":1,"map":"valley","car":"offroader","x":0,"z":0,"heading":0,"hour":9,"travelled":3000,"playSeconds":60,"savedAt":1700000000000}')`)
    check(a.title < 3000 && (await items(a.p)).some((s) => /^Continue/.test(s)), `blocked: the title at once (${a.title} ms), the browser's save`); await ctx.close()
  },
  async late() {
    const cloud = { d: { 'overhill.keys': `["${PKEY}"]`, [PKEY]: '{"v":1,"map":"valley","car":"offroader","x":500,"z":500,"heading":0,"hour":9,"travelled":99000,"playSeconds":9000,"savedAt":1700000000000}' } }
    const ctx = await b.createBrowserContext(), a = await open(ctx, 'late', cloud); check(a.title < 10000, `late: not waited on past 8 s (the title ${a.title} ms)`)
    await press(a.p, '^Play'); await inPlay(a.p); await drive(a.p, 4); await wait(3000); await leave(a.p)
    check(JSON.parse(cloud.d[PKEY]).travelled === 99000 && !cloud.puts, "late: the account's 99 km untouched"); await ctx.close()
  },
}
await Promise.all(ONLY.map((k) => T[k]().catch((e) => { bad++; console.log(`FAIL  ${k}: ${e.message.slice(0, 200)}`) })))
check(!errs.length, `no page errors (${errs.slice(0, 3).join(' | ')})`); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); await b.close(); process.exit(bad ? 1 : 0)
