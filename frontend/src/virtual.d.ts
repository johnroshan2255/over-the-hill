/** vite.config.ts prepVersion: a hash of every source file under src/ (the map's kept preparation — oth/prepCache.ts) */
declare module 'virtual:prep-version' {
  const version: string
  export default version
}
/** vite.config.ts define: naga-wasm's version (gfx/core.ts — the shader translations kept by it) */
declare const __NAGA_V__: string
