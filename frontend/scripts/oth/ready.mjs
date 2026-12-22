// ready.mjs — THE MAP PREPARED ONCE, FOR EVERYONE (src/oth/ready.ts — 2026-12-22): the valley's preparation
// (mapPrep.prepareMap, the default's options) run here in Node and packed; the build ships it (vite.config.ts
// readyMap). CHECKED every time: the packed file read back, as the game reads it, gives the same bits as the
// preparation it was made from — every array and the map's data — or it throws. The small things and the new sites are
// placed on it too (planBake.ts), by the game's own classes: a few of the browser's names stood in for below.
//   node scripts/oth/ready.mjs [<file to write>]        (no file: the check alone — `npm run test:ready`)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { rolldown } from 'rolldown'

const FRONT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

// (what the game's modules ask of a browser as they're read: no page, no switches, nothing kept)
const el = () => new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : k === 'width' || k === 'height' ? 1 : el()), apply: () => el(), construct: () => el(), set: () => true })
const store = { getItem: () => null, setItem() {}, removeItem() {} }
Object.assign(globalThis, { location: { search: '', href: 'http://build/', origin: 'http://build', protocol: 'http:', hostname: 'build', pathname: '/' }, document: el(), localStorage: store, sessionStorage: store })

async function bakeReady() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-ready-')), js = path.join(tmp, 'bake.mjs')
  const b = await rolldown({
    input: path.join(FRONT, 'src/oth/readyBake.ts'), platform: 'node', logLevel: 'warn',
    resolve: { alias: { playcanvas: path.join(FRONT, 'node_modules/playcanvas/build/playcanvas.mjs') } },
    moduleTypes: { '.glb': 'empty', '.webp': 'empty', '.png': 'empty', '.css': 'empty' },
    transform: { define: { 'import.meta.env.DEV': 'false', 'import.meta.env.PROD': 'false', 'import.meta.env.BASE_URL': '"/"' } },
    plugins: [{
      name: 'browser-things',
      resolveId: (i) => (i === 'virtual:prep-version' ? '\0v' : /\?(url|worker)/.test(i) ? '\0u' : null),
      load: (i) => (i === '\0v' ? 'export default "bake"' : i === '\0u' ? 'export default ""' : null),
      transform: (c) => (c.includes('import.meta.glob') ? c.replace(/import\.meta\.glob(<[^(]*>)?\(/g, '(() => ({}))(') : null),
    }],
  })
  await b.write({ file: js, format: 'esm', codeSplitting: false }); await b.close()
  const was = globalThis.fetch
  // (the map's files off the disk)
  globalThis.fetch = async (u) => { const f = path.join(FRONT, 'public', String(u)); return fs.existsSync(f) ? new Response(fs.readFileSync(f)) : new Response(null, { status: 404 }) }
  try {
    const m = await import(pathToFileURL(js).href), t0 = performance.now()
    const gz = (u, quick) => zlib.gzipSync(u, { level: quick ? 3 : 9 }), { file, made } = await m.bake('/oth/valley', gz)
    const t1 = performance.now(), back = await m.read(file), t2 = performance.now(), bad = []
    const drop = new Set(['.meta.trailsOrig', '.meta.outland.knollsAt', '.meta.outland.knollCells', '.meta.outland.wardensAt', '.ms'])
    const cmp = (a, c, at) => {
      if (drop.has(at) || bad.length > 20) return
      if (ArrayBuffer.isView(a)) {
        if (!c || a.constructor !== c.constructor || Buffer.compare(Buffer.from(a.buffer, a.byteOffset, a.byteLength), Buffer.from(c.buffer, c.byteOffset, c.byteLength))) bad.push(at)
      } else if (a && typeof a === 'object') { if (!c || typeof c !== 'object') bad.push(at); else for (const k of new Set([...Object.keys(a), ...Object.keys(c)])) if (a[k] !== undefined || c[k] !== undefined) cmp(a[k], c[k], `${at}.${k}`) }
      else if (!Object.is(a, c)) bad.push(`${at}: ${a} / ${c}`)
    }
    cmp(made, back, '')
    if (bad.length) throw new Error(`the prepared map doesn't read back the same: ${bad.join(', ')}`)
    const t3 = performance.now(), all = await m.place('/oth/valley', file, gz, (u) => zlib.gunzipSync(u)), again = await m.read(all.file)
    const text = (p) => JSON.stringify(p, (_k, v) => (ArrayBuffer.isView(v) ? Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString('base64') : v))
    if (text(again.plans) !== text(all.plans)) throw new Error("the things placed don't read back the same")
    if (all.plans.placed.props.length < 1000 || all.plans.trees < 1000) throw new Error(`the placing came to little: ${all.plans.trees} trees, ${all.plans.placed.props.length} things`)
    return { file: all.file, says: `the map prepared (${((t1 - t0) / 1000).toFixed(1)} s), ${(all.file.length / 1e6).toFixed(2)} MB, read back in ${Math.round(t2 - t1)} ms — the same bits; ${all.plans.placed.props.length} things and ${all.plans.sites.sites.length} sites placed round ${all.plans.trees} trees (${((performance.now() - t3) / 1000).toFixed(1)} s)`, ms: back.ms }
  } finally { globalThis.fetch = was; fs.rmSync(tmp, { recursive: true, force: true }) }
}

const r = await bakeReady(), to = process.argv[2]
if (to) fs.writeFileSync(to, r.file)
console.log('PASS ', r.says)
if (!to) console.log(JSON.stringify(r.ms))
