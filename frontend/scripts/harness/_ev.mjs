// _ev.mjs "<expr>" [shot.png] [port] — evaluate in the game tab of a running Chrome (remote debugging), screenshot
import puppeteer from 'puppeteer-core'
const [expr, shot, port = '9333'] = process.argv.slice(2)
const b = await puppeteer.connect({ browserURL: `http://127.0.0.1:${port}`, defaultViewport: null, protocolTimeout: 600000 })
const p = (await b.pages()).find((q) => /localhost:5200/.test(q.url()))
if (expr && expr !== '-') { try { const v = await p.evaluate(`(async () => (${expr}))()`); console.log(typeof v === 'string' ? v : JSON.stringify(v)) } catch (e) { console.log('EVAL ERR', e.message.slice(0, 400)) } }
if (shot) await p.screenshot({ path: shot })
await b.disconnect()
