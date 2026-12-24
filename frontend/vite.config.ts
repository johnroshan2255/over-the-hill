import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import zlib from 'node:zlib'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'

// THE BIG BINARIES PACKED (2026-11-18, the user: "check the initial download, make sure it's low"): every .glb and
// .wasm the bundle emits, over 32 kB and at least 8 % smaller gzipped, is written GZIPPED under its own name — the game
// unpacks what starts with gzip's magic (src/oth/gfx/gltf.ts `unpacked`: every model goes through GLTFLoader.parse,
// naga's WebAssembly through core.ts). Hosts compress scripts; few compress .glb — the 4×4 went out as 2.3 MB (0.74
// packed), naga as 2.1 (0.76). PACK=0: off. (public/ is copied as it is: the places' Draco files gain
// nothing; PlayCanvas fetches Draco's own .wasm itself.)
function packAssets(): Plugin {
  return {
    name: 'oth-pack-assets',
    apply: 'build',
    generateBundle(_o, bundle) {
      if (process.env.PACK === '0') return
      let n = 0, before = 0, after = 0
      for (const f of Object.values(bundle)) {
        if (f.type !== 'asset' || !/\.(glb|wasm)$/.test(f.fileName)) continue
        const src = typeof f.source === 'string' ? Buffer.from(f.source) : Buffer.from(f.source)
        if (src.length < 32768) continue
        const gz = zlib.gzipSync(src, { level: 9 })
        if (gz.length > src.length * 0.92) continue
        f.source = gz
        n++; before += src.length; after += gz.length
      }
      console.log(`\npacked ${n} models / wasm: ${(before / 1e6).toFixed(1)} → ${(after / 1e6).toFixed(1)} MB`)
    },
  }
}

// LAN=1 (npm run dev:lan / preview:lan): HTTPS with the self-signed certificate in .cert/ (made with openssl, not in
// git) — a phone or another PC on the Wi-Fi gets WebGPU only in a secure context (https, or localhost)
const cert = new URL('.cert/', import.meta.url)
const https = process.env.LAN === '1' && fs.existsSync(new URL('key.pem', cert))
  ? { key: fs.readFileSync(new URL('key.pem', cert)), cert: fs.readFileSync(new URL('cert.pem', cert)) }
  : undefined

// PLAYCANVAS'S RELEASE BUILD, in dev too (2026-11-07): its package's 'development' export is the DEBUG build — an error
// scope round every GPU call, the vertex buffers validated, the uniforms checked each draw — ~1 ms of a 2.9 ms frame on
// the Windows PC (docs/PERF.md); and its modular release folder was incomplete here, so `vite build` failed. The
// single-file release build serves both. PCDEBUG=1 npm run dev: the debug build (its warnings) when you need them.
const pcBuild = fileURLToPath(new URL(`node_modules/playcanvas/build/${process.env.PCDEBUG === '1' ? 'playcanvas.dbg.mjs' : 'playcanvas.mjs'}`, import.meta.url))

// RAPIER'S WEBASSEMBLY OUT OF ITS SCRIPT (the same day): the -compat build carries its 3.1 MB .wasm as a base64
// string inside the JavaScript — 4.1 MB of text that gzips to 1.6 MB (base64 hides the bytes' patterns) and then sits
// in the page's memory for good. In the build its `toByteArray("…").buffer` becomes a fetch of the same bytes, emitted
// as a file of their own (packAssets gzips it: 1.2 MB; unpacked by its magic, as gltf.ts `unpacked` does). The dev
// server and the node tests keep the package as it is; if the package's text ever stops matching, it's left alone
// and the build says so.
function rapierWasm(): Plugin {
  return {
    name: 'oth-rapier-wasm',
    apply: 'build',
    transform(code, id) {
      if (!/@dimforge[\\/]rapier3d-compat[\\/]dist[\\/]rapier\.mjs/.test(id)) return null
      const m = /([\w$]+)\.toByteArray\("([A-Za-z0-9+/=]{100000,})"\)\.buffer/.exec(code)
      if (!m) { this.warn('rapier3d-compat: the inlined WebAssembly was not found — left as it is (base64 in the script)'); return null }
      const wasm = Buffer.from(m[2], 'base64')
      if (wasm.readUInt32BE(0) !== 0x0061736d) { this.warn('rapier3d-compat: the inlined string is not WebAssembly — left as it is'); return null }
      const ref = this.emitFile({ type: 'asset', name: 'rapier.wasm', source: wasm })
      const load = `(yield fetch(import.meta.ROLLUP_FILE_URL_${ref}).then((r)=>{if(!r.ok)throw new Error("rapier.wasm: "+r.status);return r.arrayBuffer()}).then((b)=>new DataView(b).getUint16(0)===0x1f8b?new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer():b))`
      return { code: code.slice(0, m.index) + load + code.slice(m.index + m[0].length), map: null }
    },
  }
}

// THE MAP'S PREPARATION KEPT BETWEEN VISITS (src/oth/prepCache.ts — 2026-12-06, the user: "make sure loading is too
// fast"): its version is a hash of every source file under src/ — any edit, a new build or a hot reload alike, and the
// kept preparation of an older one is never used. `virtual:prep-version` (the map's worker imports it).
const VALLEY = fileURLToPath(new URL('public/oth/valley/', import.meta.url))
function prepHash(): string {
  const src = fileURLToPath(new URL('src/', import.meta.url))
  const h = crypto.createHash('sha1')
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const p = path.join(d, e.name)
      if (e.isDirectory()) walk(p)
      else if (/\.(ts|json|js|mjs)$/.test(e.name)) { h.update(path.relative(src, p)); h.update(fs.readFileSync(p)) }
    }
  }
  walk(src)
  // (… and the map's own files: what readyMap ships is made from them)
  for (const e of fs.readdirSync(VALLEY).sort()) if (/\.(pk|json)$|^tech\d+\.bin$/.test(e)) { h.update(e); h.update(fs.readFileSync(path.join(VALLEY, e))) }
  return h.digest('hex').slice(0, 20)
}

// THE MAP SHIPPED PREPARED (src/oth/ready.ts — 2026-12-22): a build prepares the valley once (scripts/oth/ready.mjs, which
// checks that it reads back to the same bits) and ships the answer as oth/valley/ready.<version>.pk — the version the
// hash above, so a stale one can't be asked for. Kept in node_modules/.cache/oth-ready by that version: a build with
// nothing changed doesn't prepare again (~17 s).
function readyMap(): Plugin {
  return {
    name: 'oth-ready-map',
    apply: 'build',
    generateBundle() {
      const v = prepHash(), dir = fileURLToPath(new URL('node_modules/.cache/oth-ready/', import.meta.url)), f = path.join(dir, `${v}.pk`)
      if (!fs.existsSync(f)) {
        fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true })
        // (a process of its own: it stands in for a browser's globals)
        console.log('\n' + execFileSync(process.execPath, [fileURLToPath(new URL('scripts/oth/ready.mjs', import.meta.url)), `${f}.part`], { encoding: 'utf8' }).trim())
        fs.renameSync(`${f}.part`, f)
      }
      const file = fs.readFileSync(f)
      this.emitFile({ type: 'asset', fileName: `oth/valley/ready.${v}.pk`, source: file })
    },
  }
}
function prepVersion(): Plugin {
  const ID = 'virtual:prep-version', RID = '\0' + ID
  const src = fileURLToPath(new URL('src/', import.meta.url))
  return {
    name: 'oth-prep-version',
    resolveId(id) { return id === ID ? RID : null },
    load(id) { return id === RID ? `export default ${JSON.stringify(prepHash())}` : null },
    configureServer(server) {
      const stale = (f: string) => {
        if (!path.resolve(f).startsWith(path.resolve(src))) return
        const m = server.moduleGraph.getModuleById(RID)
        if (m) server.moduleGraph.invalidateModule(m)
      }
      server.watcher.on('change', stale); server.watcher.on('add', stale); server.watcher.on('unlink', stale)
    },
  }
}

// THE SHELVED CARS NOT SHIPPED (2026-12-23 — CrazyGames: "own the rights to all art"): the G500 (its author never
// confirmed) and the E30 are developer's models of real brands' cars (catalogue.ts SHELVED, `?car=g500`) — a release
// build carries neither: their address comes out empty, and an empty one isn't in the catalogue.
function shelvedCars(): Plugin {
  let release = false
  return {
    name: 'oth-shelved-cars',
    apply: 'build',
    enforce: 'pre',
    configResolved(c) { release = c.env.VITE_DEVTOOLS !== '1' },
    load(id) { return release && /[\\/](mercedes_g500_4x4|bmw_e30)\.lod0\.glb/.test(id) ? 'export default ""' : null },
  }
}

// THE SERVER (2026-12-11 — the user: "use the server as backend, not the local server"): the box's — Caddy on the OVH
// VPS, backend/README.md "The box and the pipeline". A BUILD talks to it by default (`VITE_SERVER` — src/net/api.ts;
// `VITE_SERVER=` empty: the page's own origin, as before); the dev / preview servers' `/v1` proxy too with
// `npm run dev:box` / `preview:box` (`--mode box`; OVERHILL_SERVER names any other). Plain `npm run dev` keeps the local
// one: the co-op harnesses sign players up by the hundred — never on the live database.
const BOX = 'https://139-99-97-108.sslip.io'
if (process.argv.includes('build') && process.env.VITE_SERVER === undefined) process.env.VITE_SERVER = BOX
const argMode = process.argv[process.argv.indexOf('--mode') + 1]
const SERVER_PROXY = process.env.OVERHILL_SERVER ?? (process.argv.includes('--mode') && argMode === 'box' ? BOX : 'http://127.0.0.1:5280')

export default defineConfig({
  // RELATIVE (2026-11-29 — CrazyGames serves the game from a folder: absolute paths fail to load there): the built page
  // refers to its scripts, chunks, workers and public files relative to itself — src/paths.ts for the rest
  base: './',
  plugins: [shelvedCars(), rapierWasm(), packAssets(), prepVersion(), readyMap()],
  worker: { format: 'es', plugins: () => [prepVersion()] },
  // (naga's version — gfx/core.ts keeps its shader translations by it)
  define: { __NAGA_V__: JSON.stringify(JSON.parse(fs.readFileSync(new URL('node_modules/naga-wasm/package.json', import.meta.url), 'utf8')).version) },
  resolve: { alias: [{ find: /^playcanvas$/, replacement: pcBuild }] },
  // (each build its own pre-bundled copy: two dev servers, one of each, never serve each other's)
  cacheDir: process.env.PCDEBUG === '1' ? 'node_modules/.vite-dbg' : 'node_modules/.vite',
  // THE SERVER (backend/, Rust — docs/MULTIPLAYER.md): /v1 (its API and the worlds' WebSockets) passed through to it, so
  // the game talks to the page's own origin (a phone on the LAN too); OVERHILL_SERVER= another address
  server: { https, proxy: { '/v1': { target: SERVER_PROXY, ws: true, changeOrigin: true } }, fs: { allow: ['..'] } },
  preview: { https, proxy: { '/v1': { target: SERVER_PROXY, ws: true, changeOrigin: true } } },

  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2500,
    rollupOptions: {
      output: {
        // (rapier's wasm and three in their own chunks: cached across releases that only touch the game's code)
        manualChunks(id) {
          if (id.includes('@dimforge/rapier3d')) return 'rapier'
          if (id.includes('/three/')) return 'three'
        },
      },
    },
  },
})
