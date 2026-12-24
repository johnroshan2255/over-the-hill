// THE TITLE BY A REAL MOUSE (2026-12-24 — PRIVACY & CREDITS lay under the hints' strip, seen and never clickable): every button of the title and of each
// screen it opens is what the mouse meets at its middle, and each row clicked opens its screen; at CrazyGames' frame (836×426) and up.
//   node scripts/harness/titleclick.mjs <url> [outdir]
import puppeteer from 'puppeteer-core'
const [url, out] = process.argv.slice(2), sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let fails = 0
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) fails++ }
const b = await puppeteer.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'] })
const covered = (p) => p.evaluate(() => [...document.querySelectorAll('button, a[href], input, select')].flatMap((e) => {
  const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2
  if (!r.width || !r.height || x < 0 || y < 0 || x > innerWidth || y > innerHeight || e.disabled || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return []
  // (scrolled out of its own list: not covered, only further down)
  for (let q = e.parentElement; q; q = q.parentElement) { const o = getComputedStyle(q); if (/auto|scroll|hidden/.test(o.overflowY + o.overflowX)) { const c = q.getBoundingClientRect(); if (y < c.top || y > c.bottom || x < c.left || x > c.right) return [] } }
  const t = document.elementFromPoint(x, y)
  if (t && (e.contains(t) || t.contains(e) && t.tagName === 'LABEL')) return []
  // (under a box that's open over the whole menu: meant)
  const box = document.querySelector('.oth-howto.on'); if (box && !box.contains(e)) return []
  return [`${e.className || e.tagName} "${(e.textContent || '').slice(0, 24)}" under ${t?.tagName}.${String(t?.className).slice(0, 30)}`]
}))
await Promise.all([[836, 426], [1280, 720], [1920, 1080]].map(async ([w, h]) => {
  const p = await (await b.createBrowserContext()).newPage(), at = `${w}×${h}`
  p.on('pageerror', (e) => check(false, `${at}: page error ${e.message}`))
  await p.setViewport({ width: w, height: h })
  const mouse = async (sel, text) => {
    const r = await p.evaluate((s, t) => { const e = [...document.querySelectorAll(s)].find((x) => !t || x.textContent.toLowerCase().startsWith(t)); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] }, sel, text)
    if (!r) return false
    await p.mouse.move(r[0], r[1]); await sleep(80); await p.mouse.down(); await sleep(50); await p.mouse.up(); await sleep(900)
    return true
  }
  const title = async () => { await p.goto(url, { waitUntil: 'load' }); await p.waitForSelector('.oh-legal', { timeout: 40000 }); await sleep(1500) }
  await title()
  let c = await covered(p); check(!c.length, `${at}: the title: nothing covered ${c.join(' | ')}`)
  await mouse('.oh-legal'); if (out) await p.screenshot({ path: `${out}/${w}_privacy.png` })
  check(await p.evaluate(() => /performance report/.test(document.querySelector('.oth-howto.on')?.textContent ?? '')), `${at}: PRIVACY & CREDITS clicked: open`)
  c = await covered(p); check(!c.length, `${at}: … nothing covered in it ${c.join(' | ')}`)
  await mouse('.oth-howto.on .hw-start'); check(await p.evaluate(() => !document.querySelector('.oth-howto.on')), `${at}: … BACK clicked: shut`)
  for (const s of ['settings', 'journal', 'multiplayer', 'how to play']) {
    await title()
    const was = await p.evaluate(() => document.body.innerText)
    await mouse('button.oh-item', s); if (out) await p.screenshot({ path: `${out}/${w}_${s.replace(/ /g, '')}.png` })
    check(await p.evaluate((q) => document.body.innerText !== q, was), `${at}: ${s} clicked: open`)
    c = await covered(p); check(!c.length, `${at}: ${s}: nothing covered ${c.join(' | ')}`)
  }
}))
await b.close()
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0)
