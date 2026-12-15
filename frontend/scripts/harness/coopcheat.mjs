// coopcheat.mjs [outDir] — THE CHAT'S FILTER AND THE CHEAT CODES (2026-12-15 — the user: "implement bad word ** …
// a cheat code CARGETALL to get all the cars unlocked for that user … INFMONEY to get 1000000 game money. no other
// player should get that … even in coop"):
//   1 a room of two (Asha, Ravi), Asha types on the chat line (C, typed, Enter — the keys):
//     INFMONEY  → Asha +1 000 000 ◆; Ravi's purse unchanged; nothing of it on Ravi's feed; the server never told
//     CARGETALL → every car Asha's (her journal); Ravi's cars unchanged
//     a swear  → Ravi's feed shows it starred (***), Asha's own copy starred too
//   2 SOLO (Ravi alone): C opens the line; INFMONEY → +1 000 000 ◆; plain text not sent ("Nobody here to hear it")
// Needs the server (coopsuite.sh starts one on :5280) and the dev server.   env: BASE (http://localhost:5200)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'coopcheat'
fs.mkdirSync(out, { recursive: true })
const BASE = process.env.BASE ?? `http://localhost:${process.env.PORT || 5200}`
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false; return c }
const api = async (method, path, body, token) => {
  const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  return { s: r.status, j: await r.json().catch(() => null) }
}
const errs = [], browsers = []
const page = async (acct, who) => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=640,360', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 640, height: 360 } })
  browsers.push(b)
  const p = await b.newPage()
  p.on('pageerror', (e) => { if (/AudioContext/.test(e.message)) return; errs.push(`${who}: ${e.message}`); console.log(`[${who} pageerror]`, e.message) })
  await p.evaluateOnNewDocument((a) => localStorage.setItem('overhill.player.v1', JSON.stringify(a)), acct)
  // (every frame on the socket, both ways, read as Latin-1 text — the wire's own word of what was sent and told: the
  //  frames holding a typed line's letters kept, `__wire` counting them all)
  await p.evaluateOnNewDocument(() => {
    window.__heard = []; window.__wire = 0
    const txt = (d) => { try { return typeof d === 'string' ? d : String.fromCharCode(...new Uint8Array(d instanceof ArrayBuffer ? d : d.buffer ?? d)) } catch { return '' } }
    const keep = (dir, d) => { window.__wire++; const t = txt(d); if (/infmoney|cargetall|what the|hello/i.test(t)) window.__heard.push(dir + ' ' + t.replace(/[^\x20-\x7e]/g, '.')) }
    const W = window.WebSocket
    window.WebSocket = class extends W {
      constructor(...a) {
        super(...a)
        this.addEventListener('message', (m) => keep('in', m.data))
      }
      send(d) { keep('out', d); return super.send(d) }
    }
  })
  return p
}
const into = async (p, id) => {
  await p.goto(`${BASE}/?${id ? `coop=${id}&` : ''}tier=low&tips=0&tour=0&sound=0&intro=0`, { waitUntil: 'load' })
  await p.waitForFunction((co) => window.__oth?.ready && window.__oth.car.sim && (!co || (window.__oth.coop && !window.__oth.coop.session.closed)), { timeout: 300000, polling: 500 }, !!id)
  await sleep(2500)
}
/** the line opened by C, `text` typed, Enter — as a player does it */
const type = async (p, text) => {
  await p.keyboard.press('KeyC')
  await sleep(300)
  const open = await p.evaluate(() => document.querySelector('.oth-chat')?.classList.contains('on'))
  await p.keyboard.type(text, { delay: 20 })
  await p.keyboard.press('Enter')
  await sleep(1800)
  return open
}
const feed = (p) => p.evaluate(() => [...document.querySelectorAll('.oth-chat-row')].map((r) => r.textContent))
const cars = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('overhill.journal.v1') ?? '{}').cars ?? [])
const coins = (p) => p.evaluate(() => window.__oth.coins)
const heard = (p) => p.evaluate(() => window.__heard)

const [A, B] = await Promise.all(['Asha', 'Ravi'].map(async (name) => (await api('POST', '/v1/players', { name })).j))
const W = (await api('POST', '/v1/worlds', { name: 'Cheat test', visibility: 'invite' }, A.token)).j
await api('POST', '/v1/worlds/join', { code: W.code }, B.token)
let ALL = 0

console.log('\n— 1 · a room of two —')
const pa = await page(A, 'Asha'), pb = await page(B, 'Ravi')
await Promise.all([into(pa, W.id), into(pb, W.id)])
ALL = await pa.evaluate(async () => (await import('/src/gameplay/vehicle/catalogue.ts')).VEHICLES.length)
const a0 = await coins(pa), b0 = await coins(pb), ca0 = await cars(pa), cb0 = await cars(pb)

check(await type(pa, 'INFMONEY'), 'C opens the chat line in co-op')
const a1 = await coins(pa), b1 = await coins(pb)
check(a1 === a0 + 1_000_000, `INFMONEY: Asha +1 000 000 ◆ (${a0} → ${a1})`)
check(b1 === b0, `Ravi's purse unchanged (${b0} → ${b1})`)
check((await feed(pa)).some((t) => /Cheat on/.test(t)), `Asha told in her own feed (${JSON.stringify(await feed(pa))})`)

await type(pa, 'cargetall')
const ca1 = await cars(pa), cb1 = await cars(pb)
check(ca1.length >= ALL - 1 && ca1.length > ca0.length, `CARGETALL: Asha owns every car (${ca0.length} → ${ca1.length} of ${ALL}, the Offroader everyone's)`)
check(JSON.stringify(cb1) === JSON.stringify(cb0), `Ravi's cars unchanged (${JSON.stringify(cb1)})`)

await type(pa, 'what the fuck man')
await sleep(1000)
const fb = await feed(pb), fa = await feed(pa), hb = await heard(pb), ha = await heard(pa)
const wa = await pa.evaluate(() => window.__wire)
check(wa > 20 && ha.some((t) => /^out .*what the fuck/.test(t)) && hb.some((t) => /^in .*what the \*\*\* man/.test(t)), `the socket watched (${wa} frames): the swear went out and came back starred (${JSON.stringify([...ha, ...hb])})`)
check(!fb.some((t) => /INFMONEY|CARGETALL|cheat/i.test(t)) && !hb.some((t) => /INFMONEY|CARGETALL/i.test(t)) && !ha.some((t) => /INFMONEY|CARGETALL/i.test(t)), 'no code ever sent to the server, nor on Ravi\'s feed')
check(fb.some((t) => t.includes('what the *** man')) && !fb.some((t) => /fuck/i.test(t)), `the swear starred on Ravi's feed (${JSON.stringify(fb)})`)
check(fa.some((t) => t.includes('what the *** man')), `and on Asha's own copy (${JSON.stringify(fa)})`)
await pa.screenshot({ path: `${out}/asha.png` }); await pb.screenshot({ path: `${out}/ravi.png` })
await Promise.all(browsers.splice(0).map((b) => b.close()))

console.log('\n— 2 · solo —')
const ps = await page(B, 'Ravi solo')
await into(ps, null)
const s0 = await coins(ps)
check(await type(ps, 'INFMONEY'), 'C opens the line in solo')
const s1 = await coins(ps)
check(s1 === s0 + 1_000_000, `INFMONEY solo: +1 000 000 ◆ (${s0} → ${s1})`)
await sleep(1500)
await type(ps, 'hello anyone')
const fs1 = await feed(ps)
check(fs1.some((t) => /Nobody here/.test(t)) && !fs1.some((t) => /hello anyone/.test(t)), `plain text alone: not sent (${JSON.stringify(fs1)})`)
await ps.screenshot({ path: `${out}/solo.png` })
await Promise.all(browsers.map((b) => b.close()))

check(errs.length === 0, `no page errors (${errs.length})`)
console.log(ok ? '\nALL PASS' : '\nSOME FAILED')
process.exit(ok ? 0 : 1)
