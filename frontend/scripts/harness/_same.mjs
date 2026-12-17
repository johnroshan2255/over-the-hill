// (scratch) the light's uniforms at an hour
import puppeteer from 'puppeteer-core'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 900000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'] })
const p = await b.newPage()
await p.goto(`http://localhost:5200/?hour=15&weather=clear&sound=0&tour=0&tips=0&save=0&intro=0&solorace=0&quality=ultra`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 600000, polling: 500 })
await wait(3000)
console.log(await p.evaluate(() => { const u = window.__oth.atmos.uniforms, o = {}; for (const k of ['uSunColor', 'uAmbSky', 'uAmbGround', 'uSunDir', 'uRockFill', 'uWrapCut', 'uOthDim']) { const v = u[k]?.value; o[k] = v == null ? null : typeof v === 'number' ? v : [v.x ?? v.r, v.y ?? v.g, v.z ?? v.b].map((n) => +(+n).toFixed(3)) } return JSON.stringify(o) }))
await b.close()
