/**
 * THE 7-DAY BONUS as a player meets it (Daily.ts — 2026-12-27). PART=new: PLAY, a car taken, the bonus before the helper, the
 * keys not the car's, day 1 claimed (once), closed → the helper; a reload the same day: not by itself, by its button and 0.
 * PART=week: a kept journey, six days taken: day 7 → the car, owned after a reload, the button gone; a missed week keeps the
 * place; the clock set back gives nothing. A test build · PART=new|week node daily.mjs <url> [outdir]
 */
import puppeteer from 'puppeteer-core'
const url = (process.argv[2] ?? 'http://localhost:4181/') + '?daily=1&sound=0', out = process.argv[3], PART = process.env.PART ?? 'new', [W, H] = (process.env.SIZE ?? '1280x720').split('x').map(Number)
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 170000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: W, height: H } })
const p = await b.newPage(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), O = (f, ...a) => p.evaluate(f, ...a)
let bad = 0
const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'PASS' : 'FAIL', n, x) }
p.on('pageerror', (e) => { bad++; console.log('PAGEERROR', e.message.slice(0, 200)) })
const shot = (n) => out && p.screenshot({ path: `${out}/${PART}-${W}-${n}.jpg`, type: 'jpeg', quality: 85 })
const press = (re) => O((s) => { const r = new RegExp(s, 'i'), e = [...document.querySelectorAll('button')].find((x) => r.test(x.textContent.trim()) && x.offsetParent); e?.click(); return !!e }, re)
const journal = () => O(() => JSON.parse(localStorage.getItem('overhill.journal.v1')))
const title = async (re) => { await p.goto(url, { waitUntil: 'load', timeout: 60000 }); await p.waitForFunction((s) => [...document.querySelectorAll('button')].some((x) => new RegExp(s, 'i').test(x.textContent.trim()) && x.offsetParent), { timeout: 60000 }, re); await press(re) }
const playing = async () => { await p.waitForFunction(() => window.__oth?.ready && !document.querySelector('.oh-front'), { timeout: 100000 }); await sleep(1500) }
const fits = () => O(() => [...document.querySelectorAll('.db-box, .db-go, .db-x, .db-days li, .db-note')].every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 }))
const today = () => O(() => Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 864e5))
const newGame = async () => { await title('^play'); await p.waitForFunction(() => window.__oth?.pick && document.querySelector('.sp.on'), { timeout: 100000 }); await sleep(1500) }
if (PART === 'new') {
  await newGame()
  ok('not over the three cars', !(await p.$('.db')) && await O(() => getComputedStyle(document.querySelector('.oth-dailybtn')).visibility === 'hidden'))
  await O(() => document.querySelectorAll('.sp-tag')[1].click()); await sleep(900); await O(() => document.querySelector('.sp-take').click())
  await p.waitForSelector('.db', { timeout: 40000 }); await sleep(1200); await shot('1')
  ok('it opens once a car is taken, before the helper', await O(() => !window.__oth.tutorial))
  ok('seven gifts, 50 … 300 and a car', (await p.$$eval('.db-days b', (e) => e.map((x) => x.textContent).join())) === '50,100,150,200,250,300,Free car')
  ok('all of it on the screen', await fits())
  await p.keyboard.down('KeyW'); await sleep(900); await p.keyboard.up('KeyW')
  ok('W does not drive under it', (await O(() => window.__oth.car.speedKmh)) < 1)
  await p.click('.db-go'); await sleep(700); await shot('2')
  let j = await journal()
  ok('◆ 50 paid and kept', j.coins === 150 && j.daily?.n === 1, JSON.stringify([j.coins, j.daily]))
  ok('the money shown', /150/.test(await p.$eval('.oth-coins', (e) => e.textContent)))
  await p.click('.db-go'); await sleep(900); j = await journal()
  ok('the button then only closes', !(await p.$('.db')) && j.coins === 150)
  ok('the helper now', await O(() => !!window.__oth.tutorial)); await shot('3')
  await title('^continue'); await playing()
  ok('the same day: not by itself', !(await p.$('.db')))
  const btn = await O(() => { const q = document.querySelector('.oth-dailybtn'), r = q.getBoundingClientRect(), hit = [...document.querySelectorAll('.oth-lookbtn, .oth-menubtn, .oth-fs, .oth-chatbtn, .oth-coins, .oth-compass')].filter((e) => { const s = e.getBoundingClientRect(); return s.width && getComputedStyle(e).visibility !== 'hidden' && r.left < s.right && s.left < r.right && r.top < s.bottom && s.top < r.bottom }).map((e) => e.className); return { vis: getComputedStyle(q).visibility, x: r.left | 0, r: r.right | 0, hit, ready: q.classList.contains('ready') } })
  ok('its button clear of the others', btn.vis === 'visible' && !btn.hit.length && !btn.ready, JSON.stringify(btn)); await shot('4')
  await p.keyboard.press('Digit0'); await sleep(500); await shot('5')
  ok('0 opens it: nothing to claim', !!(await p.$('.db')) && /opens in \d/.test(await p.$eval('.db-note', (e) => e.textContent)))
  await p.keyboard.press('Escape'); await sleep(500)
  ok('Esc closes it, no pause menu', !(await p.$('.db')) && !(await p.$('.oh-front')))
  await p.keyboard.down('AltLeft'); await sleep(300); await p.click('.oth-dailybtn'); await p.keyboard.up('AltLeft'); await sleep(400); ok('its button opens it (Alt frees the mouse)', !!(await p.$('.db'))); await p.click('.db-x'); await sleep(300)
  await p.keyboard.press('Escape'); await sleep(900); if (!(await p.$('.oh-front'))) { await p.keyboard.press('Escape'); await sleep(900) } await shot('6')
  ok('in the pause menu', await press('^daily bonus')); await sleep(900); ok('… opens it, the cursor free', !!(await p.$('.db')) && !(await p.$('.oh-front')) && await O(() => !document.pointerLockElement)); await p.click('.db-x'); await sleep(300); ok('× closes it', !(await p.$('.db')))
} else {
  // (a kept journey: the Offroader's, six gifts taken, the last nine days ago)
  await p.goto(url + '&pick=0', { waitUntil: 'load' }); const d = await today()
  await O((d) => { localStorage.setItem('overhill.journal.v1', JSON.stringify({ v: 1, coins: 500, paints: [], starter: 'offroader', cars: [], daily: { n: 6, day: d - 9 } })) }, d)
  await title('^(play|continue)'); await p.waitForSelector('.db', { timeout: 100000 }); await sleep(1000)
  ok('nine days away: day 7 still there', /day 7/i.test(await p.$eval('.db-go', (e) => e.textContent)) && (await p.$$('.db-days .done')).length === 6); await shot('1')
  await p.keyboard.press('Enter'); await sleep(900); await shot('2')
  let j = await journal()
  ok('the car theirs, no money', j.cars.includes('wayfarer') && j.coins === 500 && j.daily.n === 7, JSON.stringify([j.cars, j.coins, j.daily]))
  await p.keyboard.press('Enter'); await sleep(2500)
  ok('closed, its button gone', !(await p.$('.db')) && await O(() => getComputedStyle(document.querySelector('.oth-dailybtn')).display === 'none'))
  await O(() => { window.__oth.tutorial && document.querySelectorAll('button').forEach((x) => /^got it/i.test(x.textContent.trim()) && x.click()) })
  await p.keyboard.press('KeyB'); await sleep(800); await shot('3')
  ok('B lists it', /wayfarer/i.test(await O(() => document.body.innerText)))
  // the clock set back
  await O((d) => { const j = JSON.parse(localStorage.getItem('overhill.journal.v1')); j.daily = { n: 2, day: d + 3 }; window.__oth.daily.h.journal().daily = j.daily; localStorage.setItem('overhill.journal.v1', JSON.stringify(j)) }, d)
  ok('the clock set back: nothing to take', await O(() => { const q = window.__oth.daily; const c = q.h.journal().coins; q.open(); q.main(); return q.h.journal().coins === c && q.h.journal().daily.n === 2 }))
}
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); await b.close(); process.exit(bad ? 1 : 0)
