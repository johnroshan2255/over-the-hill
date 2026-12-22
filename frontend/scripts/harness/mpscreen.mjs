// mpscreen.mjs — THE MULTIPLAYER SCREEN ON EVERY SIZE (2026-12-22, the user: "make sure it's responsive for mobiles as well"):
// phones held sideways from the smallest up, tablets both ways, CrazyGames' small frame; a player with games of their own
// listed under the cards. Each: the three cards' buttons whole on the screen with nothing scrolled, big enough for a thumb
// (≥ 44 px; a mouse 36), nothing over anything else, nothing cut off at the sides, text ≥ 12 px; the keyboard up (the height halved):
// the code box and its JOIN can both be seen.   node scripts/harness/mpscreen.mjs <outdir>   env: PORT (5200)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const out = process.argv[2] ?? 'mpscreen', B = `http://localhost:${process.env.PORT || 5200}`
fs.mkdirSync(out, { recursive: true })
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false }
const api = (p, body, t) => fetch(B + p, { method: 'POST', headers: { 'content-type': 'application/json', ...(t ? { authorization: `Bearer ${t}` } : {}) }, body: JSON.stringify(body) }).then((r) => r.json())
const me = await api('/v1/players', { name: 'Asha' })
for (const n of ['Friday drive', 'The long road']) await api('/v1/worlds', { name: n, visibility: 'invite' }, me.token)
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'}`, '--ignore-gpu-blocklist', '--mute-audio'] })
const p = await b.newPage()
p.on('pageerror', (e) => check(false, `page error: ${e.message}`))
await p.evaluateOnNewDocument((a) => { try { localStorage.setItem('overhill.player.v1', a) } catch { /* (about:blank) */ } }, JSON.stringify(me))
const look = () => p.evaluate(() => {
  const R = (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom, h: r.height } }
  const all = [...document.querySelectorAll('.oh-card .oh-go, .oh-card .oh-in-code, .oh-in-name, .oh-card-t, .oh-card-p, .oh-me > span')]
  const bx = all.map(R), W = innerWidth, H = innerHeight, hits = []
  for (let i = 0; i < bx.length; i++) for (let j = i + 1; j < bx.length; j++) if (Math.min(bx[i].r, bx[j].r) - Math.max(bx[i].x, bx[j].x) > 1 && Math.min(bx[i].b, bx[j].b) - Math.max(bx[i].y, bx[j].y) > 1) hits.push(`${all[i].className} × ${all[j].className}`)
  const list = document.querySelector('.oh-mp'), L = R(list)
  const go = [...document.querySelectorAll('.oh-card .oh-go')].map((e) => { const r = R(e), top = document.elementFromPoint((r.x + r.r) / 2, (r.y + r.b) / 2); return { h: r.h, seen: r.y >= L.y - 1 && r.b <= Math.min(L.b, H) + 1 && r.x >= 0 && r.r <= W, top: !!top && (e === top || e.contains(top)) } })
  return { go, hits, wide: document.documentElement.scrollWidth > W || list.scrollWidth > list.clientWidth + 1, cut: all.filter((e) => e.tagName !== 'INPUT' && e.scrollWidth > e.clientWidth + 1).map((e) => e.className), font: Math.min(...[...document.querySelectorAll('.oh-mp *')].filter((e) => e.childNodes.length && [...e.childNodes].some((n) => n.nodeType === 3)).map((e) => parseFloat(getComputedStyle(e).fontSize))), games: document.querySelectorAll('.oh-world').length }
})
let first = true
const PHONE = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36', DESK = await b.userAgent()
for (const [n, w, h, touch] of [['tiny phone', 568, 320, 1], ['small phone', 640, 360, 1], ['iPhone SE', 667, 375, 1], ['Android', 740, 340, 1], ['iPhone', 844, 390, 1], ['big phone', 932, 430, 1], ['tablet', 1024, 768, 1], ['tablet upright', 768, 1024, 1], ['CrazyGames frame', 800, 450, 0], ['laptop', 1366, 768, 0]]) {
  await p.setViewport({ width: w, height: h, hasTouch: !!touch, isMobile: !!touch, deviceScaleFactor: touch ? 2 : 1 })
  await p.setUserAgent(touch ? PHONE : DESK)
  await p.goto(B + '/', { waitUntil: 'domcontentloaded' }); await p.waitForSelector('.oh-item', { timeout: 60000 })
  await p.evaluate(() => [...document.querySelectorAll('.oh-item')].find((e) => /multiplayer/i.test(e.textContent)).click())
  await p.waitForFunction(() => document.querySelector('.oh-in-name') && !document.querySelector('.oh-wait'), { timeout: 40000, polling: 100 })
  await new Promise((r) => setTimeout(r, 400))
  const v = await look(), tag = `${n.replace(/ /g, '_')}_${w}x${h}`
  await p.screenshot({ path: `${out}/${tag}.png` })
  if (first) { check(v.games === 2, `the player's own games listed (${v.games})`); first = false }
  check(v.go.length === 3 && v.go.every((g) => g.seen && g.top && g.h >= (touch ? 44 : 36)) && !v.hits.length && !v.wide && !v.cut.length && v.font >= 12,
    `${n} ${w}×${h}: buttons ${v.go.map((g) => `${Math.round(g.h)} px${g.seen ? '' : ' OFF SCREEN'}${g.top ? '' : ' COVERED'}`).join(', ')}; text ≥ ${v.font} px${v.hits.length ? ' · over each other: ' + v.hits : ''}${v.wide ? ' · TOO WIDE' : ''}${v.cut.length ? ' · CUT: ' + v.cut : ''}`)
  if (touch && h < 500) {
    // the keyboard up: a code being typed
    const c = await p.$('.oh-in-code'); await c.tap()
    await p.setViewport({ width: w, height: Math.round(h * 0.5), hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); await new Promise((r) => setTimeout(r, 500))
    const k = await p.evaluate(() => { const L = document.querySelector('.oh-mp').getBoundingClientRect(), s = (q) => { const r = document.querySelector(q).getBoundingClientRect(); return r.top >= L.top - 1 && r.bottom <= Math.min(L.bottom, innerHeight) + 1 }; return { focus: document.activeElement?.className.includes('oh-in-code'), box: s('.oh-in-code'), join: s('.oh-btn'), up: !!document.querySelector('.oth-rotate') && getComputedStyle(document.querySelector('.oth-rotate')).display !== 'none' } })
    await p.screenshot({ path: `${out}/${tag}_keyboard.png` })
    check(k.focus && k.box && k.join && !k.up, `… the keyboard up (${Math.round(h * 0.5)} px left): the code box seen, still typed in${k.join ? ', JOIN too' : ' · JOIN NOT SEEN'}`)
    // (its own Enter: key 'Enter', no code — as Android's sends it)
    await p.keyboard.type('zzz999')
    await p.evaluate(() => document.querySelector('.oh-in-code').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: '', bubbles: true, cancelable: true })))
    check(await p.waitForFunction(() => /no game with that code/i.test(document.querySelector('.oh-err')?.textContent ?? ''), { timeout: 8000, polling: 100 }).then(() => true, () => false), '… the keyboard\'s own Enter tries the code (a wrong one: said so)')
    await p.setViewport({ width: w, height: h, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
    await p.evaluate(() => { document.activeElement?.blur(); document.querySelector('.oh-back').click() }); await new Promise((r) => setTimeout(r, 200))
    check(await p.evaluate(() => !document.querySelector('.oh-mp') && !!document.querySelector('.oh-item')), '… BACK: the title')
  }
}
// PLAY pressed: while the loader is up the list under it takes no key (2026-12-22 — it did)
await p.evaluate(() => document.querySelector('.oh-back').click()); await new Promise((r) => setTimeout(r, 200))
await p.evaluate(() => [...document.querySelectorAll('.oh-item')].find((e) => /^(Continue|Play)/.test(e.textContent)).click())
await p.waitForSelector('.oth-ld', { timeout: 5000 }).catch(() => {})
for (let i = 0; i < 6; i++) { await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter') }
check(await p.evaluate(() => !!document.querySelector('.oh-front .oth-ld') && !document.querySelector('.oh-panel, .oh-warn')), 'PLAY, then the arrows and Enter pressed: the loader still up, nothing opened under it')
await b.close()
console.log(ok ? 'ALL PASS' : 'SOME FAILED'); process.exit(ok ? 0 : 1)
