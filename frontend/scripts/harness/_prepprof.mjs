// (scratch) the map's preparation PROFILED in a bare page, cold: each step's ms, then the functions by own time
import puppeteer from 'puppeteer-core'
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 600000, args: ['--mute-audio'] })
const p = await b.newPage(), c = await p.createCDPSession()
await p.goto(`http://localhost:${process.env.PORT || 5200}/oth/valley/meta.json`, { waitUntil: 'load' })
await p.evaluate(async () => { window.m = await import('/src/oth/mapPrep.ts') })
await c.send('Profiler.enable'); await c.send('Profiler.setSamplingInterval', { interval: 500 }); await c.send('Profiler.start')
const r = await p.evaluate(async () => {
  const t0 = performance.now()
  const x = await window.m.prepareMap('/oth/valley', 64, undefined, { cache: false, whole: true })
  const hash = (a) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let h = 2166136261; for (let i = 0; i < u.length; i++) { h ^= u[i]; h = Math.imul(h, 16777619) } return (h >>> 0).toString(16) }
  const hs = {}, walk = (o, k, d) => { if (!o || d > 3) return; if (ArrayBuffer.isView(o)) hs[k] = `${o.length}:${hash(o)}`; else if (Array.isArray(o)) { if (o.length < 40) o.forEach((v, i) => walk(v, k + '.' + i, d + 1)) } else if (typeof o === 'object') for (const q in o) if (q !== 'meta' && q !== 'ms') walk(o[q], k ? k + '.' + q : q, d + 1) }
  walk(x, '', 0); hs.meta = JSON.stringify(x.meta).length
  window.__x = x
  return { total: Math.round(performance.now() - t0), ms: x.ms, hs }
})
const { profile } = await c.send('Profiler.stop')
console.log(r.total, Object.entries(r.ms).sort((a, c) => c[1] - a[1]).slice(0, 26).map(([k, v]) => k + ' ' + Math.round(v)).join(', '))
const own = new Map(), dt = profile.timeDeltas, byId = new Map(profile.nodes.map((n) => [n.id, n]))
profile.samples.forEach((id, i) => { const n = byId.get(id), f = n.callFrame, k = `${f.functionName || '(anon)'} ${f.url.split('/').slice(-1)[0].split('?')[0]}:${f.lineNumber + 1}`; own.set(k, (own.get(k) || 0) + dt[i] / 1000) })
console.log([...own].sort((a, c) => c[1] - a[1]).slice(0, Number(process.env.N || 40)).map(([k, v]) => `${String(Math.round(v)).padStart(6)} ms  ${k}`).join('\n'))
if (process.env.HASH) (await import('node:fs')).writeFileSync(process.env.HASH, Object.entries(r.hs).map(([k, v]) => k + ' ' + v).join('\n') + '\n')
await b.close()
