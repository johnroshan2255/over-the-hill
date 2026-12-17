// (scratch) the load twice in ONE profile — a first visit, then a returning one: PLAY pressed as soon as the title is
// up; each step's time from opening the page (the status line's changes)   env: PORT QS RUNS
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const dir = fs.mkdtempSync('C:/Users/johnr/AppData/Local/Temp/claude/s/644626161815/scratchpad/prof-')
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', userDataDir: dir, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
for (let run = 0; run < Number(process.env.RUNS || 2); run++) {
  const p = await b.newPage()
  const t0 = Date.now(), log = []
  await p.goto(`http://localhost:${process.env.PORT || 4174}/?save=0&intro=0&tour=0&tips=0${process.env.QS || ''}`, { waitUntil: 'domcontentloaded' })
  let pressed = false, last = ''; globalThis.__seen = 0
  for (let i = 0; i < 1200; i++) {
    await new Promise((r) => setTimeout(r, 100))
    const s = await p.evaluate(() => [(document.querySelector('.oth-menu, .menu') ? 'menu ' : '') + (document.body.innerText.replace(/\s+/g, ' ').match(/(LOADING|GETTING) [A-Z ,·]+|PLAY THE VALLEY|CONTINUE/)?.[0] ?? '').slice(0, 60), !!window.__oth?.ready]).catch(() => ['?', false])
    if (i === 100) await p.screenshot({ path: 'C:/Users/johnr/AppData/Local/Temp/claude/s/644626161815/scratchpad/ret' + run + '.jpg' })
    if (s[0] !== last) { log.push(((Date.now() - t0) / 1000).toFixed(1) + ' ' + s[0]); last = s[0] }
    if (!globalThis.__seen && /PLAY THE VALLEY|CONTINUE/.test(s[0])) globalThis.__seen = Date.now()
    if (!pressed && globalThis.__seen && Date.now() - globalThis.__seen >= Number(process.env.DELAY || 0) && /PLAY THE VALLEY|CONTINUE/.test(s[0])) { await p.keyboard.press('Enter'); pressed = true; log.push(((Date.now() - t0) / 1000).toFixed(1) + ' PLAY') }
    if (s[1]) { log.push(((Date.now() - t0) / 1000).toFixed(1) + ' READY'); break }
  }
  console.log(run ? 'RETURNING' : 'FIRST', log.join(' | '))
  const ms = await p.evaluate(() => performance.getEntriesByType('measure').filter((m) => /^world /.test(m.name) && m.duration > 40).map((m) => m.name.slice(6) + ' ' + Math.round(m.duration)).join(', ')); console.log('  world', ms)
  const mk = await p.evaluate(() => ({ m: performance.getEntriesByType('mark').filter((m) => /oth:/.test(m.name)).map((m) => m.name.replace('oth:', '') + ' ' + Math.round(m.startTime)).join(' | '), prep: JSON.stringify(window.__oth?.world?.map?.prepMs ?? {}) }))
  console.log('  marks', mk.m)
  console.log('  prep', mk.prep)
  await p.close()
}
await b.close()
