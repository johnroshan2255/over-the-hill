// turned.mjs — A PHONE TURNED (2026-12-22): the loading screen and the multiplayer screen on a phone and a tablet turned
// upright ↔ sideways while they show, the notch on the left and on the right: nothing off the screen or under the notch, the
// truck on its ridge, upright the ROTATE screen over them (a phone; a tablet has none).
//   PORT=5200 node scripts/harness/turned.mjs <out dir>
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const BASE = `http://localhost:${process.env.PORT || 5200}`, out = process.argv[2] || 'turnedshots', MAC = process.platform === 'darwin'
fs.mkdirSync(out, { recursive: true })
const b = await puppeteer.launch({ executablePath: process.env.CHROME || (MAC ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'C:/Program Files/Google/Chrome/Application/chrome.exe'), headless: 'new', args: ['--mute-audio', '--ignore-gpu-blocklist'] })
let ok = true
const check = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) ok = false }
const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
const NOTCH = 47
for (const [dev, w, h] of [['phone', 844, 390], ['small phone', 640, 360], ['tablet', 1180, 820]]) {
  const p = await b.newPage(); await p.bringToFront(); const cdp = await p.createCDPSession(), errs = []
  p.on('pageerror', (e) => errs.push(e.message))
  const turn = async (side, notch) => {
    await p.emulate({ userAgent: UA, viewport: { width: side ? w : h, height: side ? h : w, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: side } })
    const i = { top: 0, left: 0, right: 0, bottom: 0 }; if (notch) i[notch] = NOTCH
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: i }).catch((e) => console.log('  (no notch here: ' + e.message + ')'))
    await new Promise((r) => setTimeout(r, 900)); return i
  }
  await turn(false, 'top')
  await p.goto(`${BASE}/?rotate=1&behind=0`, { waitUntil: 'load' }); await p.waitForSelector('.oh-item')
  const phone = dev !== 'tablet'
  const rot = () => p.evaluate(() => getComputedStyle(document.querySelector('.oth-rotate')).display !== 'none')
  for (const what of ['multiplayer', 'loader']) {
    if (what === 'multiplayer') {
      await p.evaluate(() => [...document.querySelectorAll('.oh-item')].find((e) => /multiplayer/i.test(e.textContent)).click())
      await p.waitForFunction(() => document.querySelectorAll('.oh-card').length === 3 && !document.querySelector('.oh-wait'), { polling: 100, timeout: 30000 })
    } else {
      // (the loader as PLAY shows it, held at 60 %)
      await p.evaluate(async () => { const m = await import('/src/ui/loader.ts'), l = m.makeLoader(), f = document.querySelector('.oh-front'); [...f.children].forEach((c) => { if (!c.matches('.oh-art, .oh-shade')) c.remove() }); f.append(l.el); l.set('Loading', 0.6); window.__l = l.el })
    }
    for (const [name, side, notch] of [['upright', false, 'top'], ['turned left', true, 'left'], ['upright again', false, 'top'], ['turned right', true, 'right']]) {
      const i = await turn(side, notch), r = await rot()
      if (what === 'loader') await new Promise((s) => setTimeout(s, 300))
      const v = await p.evaluate((what, i) => {
        const root = what === 'loader' ? window.__l : document.querySelector('.oh-front'), bad = []
        const all = [...root.querySelectorAll(what === 'loader' ? '.ol-text, .ol-pc, .ol-truck .ol-bob' : '.oh-card, .oh-go, .oh-card input, .oh-back, .oh-head > *')]
        for (const e of all) { const q = e.getBoundingClientRect(); if (!q.width) continue
          if (q.left < i.left - 1 || q.right > innerWidth - i.right + 1 || q.top < i.top - 1 && what !== 'loader') bad.push(`${e.className.baseVal ?? e.className}: ${Math.round(q.left)}–${Math.round(q.right)}, top ${Math.round(q.top)}`)
          if (what === 'loader' && q.bottom > innerHeight + 1) bad.push('below the screen') }
        if (document.documentElement.scrollWidth > innerWidth + 1) bad.push('the page is wider than the screen')
        if (what === 'loader') { const t = root.querySelector('.ol-text').getBoundingClientRect(), c = root.querySelector('.ol-pc').getBoundingClientRect(); if (t.right > c.left) bad.push('the line runs into the %')
          const d = root.querySelector('.ol-truck').getBoundingClientRect(), g = root.querySelector('.ol-ridge').getBoundingClientRect(); const x = (d.left + d.right) / 2, at = 0.1 * 1; void at
          const u = (x - g.left) / g.width * 1000, y = g.top + (92 - 62 * Math.pow(u / 1000, 1.25) + 4.5 * Math.sin(u / 41) + 2 * Math.sin(u / 17 + 1)) / 1000 * g.width
          if (Math.abs(d.bottom - y) > 14) bad.push(`the truck ${Math.round(d.bottom - y)} px off its ridge`) }
        return { bad, size: `${innerWidth}×${innerHeight}` }
      }, what, i)
      check(!v.bad.length && r === (phone && !side), `${dev}, ${what}, ${name} (${v.size}, notch ${notch})${r ? ': the ROTATE screen over it' : ''}${v.bad.length ? ' — ' + [...new Set(v.bad)].join('; ') : ''}`)
      await p.screenshot({ path: `${out}/${dev.replace(' ', '_')}_${what}_${name.replace(/ /g, '_')}.png` })
    }
  }
  check(!errs.length, `${dev}: no page error ${errs.slice(0, 2)}`); await p.close()
}
await b.close(); console.log(ok ? 'ALL PASS' : 'FAILED'); process.exit(ok ? 0 : 1)
