// (scratch) the map's preparation timed in a page, cold (cache: false): each step's ms
import puppeteer from 'puppeteer-core'
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--mute-audio'] })
const p = await b.newPage()
await p.goto(`http://localhost:${process.env.PORT || 5200}/?save=0&intro=0&behind=0${process.env.QS || ''}`, { waitUntil: 'load' })
const r = await p.evaluate(async () => {
  const m = await import('/src/oth/mapPrep.ts')
  const t0 = performance.now()
  const x = await m.prepareMap('./oth/valley', 64, undefined, { cache: false, whole: true })
  return { total: Math.round(performance.now() - t0), ms: x.ms, at: x.wayAt ? [x.wayAt.aw, x.wayAt.ah] : null }
})
const top = Object.entries(r.ms).sort((a, c) => c[1] - a[1]).slice(0, 14).map(([k, v]) => k + ' ' + Math.round(v)).join(', ')
console.log(r.total, JSON.stringify(r.at), top)
await b.close()
