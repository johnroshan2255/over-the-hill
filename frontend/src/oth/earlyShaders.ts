import * as GFX from './gfx'
import { gameParams } from '../settings'
import type { Tier } from './quality'
import { bakeShader } from './GroundCache'
import { fieldShader } from './Grass'
import { terrainShader } from './Terrain'

/**
 * THE THREE BIG SHADERS BEGUN WHILE THE MAP LOADS (2026-12-23, a first visit on Windows — docs/PERF.md): the terrain, the
 * ground cache's bake and the grass field are 3–9 s each for Direct3D's compiler, and nothing in their text comes from
 * the map — yet they were first asked for once the world was built, 5 s in on a fast line, later on a slow one. Here the
 * same sources go to the driver as soon as the renderer is up: a draw whose program is still linking is skipped
 * (GFX.asyncDraws), so nothing is drawn; the world's own materials then find the programs made. Direct3D only (elsewhere
 * these compile in a fraction of that). `?earlysh=0`: off.
 */
export function earlyShaders(r: GFX.WebGLRenderer, tier: Tier): void {
  if (!GFX.isD3D() || gameParams().get('earlysh') === '0') return
  const cam = new GFX.OrthographicCamera(-1, 1, 1, -1, 0, 1), scene = new GFX.Scene(true)
  const add = (geo: GFX.BufferGeometry, p: GFX.ShaderSource, depth: boolean) => { const m = new GFX.Mesh(geo, new GFX.ShaderMaterial({ glslVersion: GFX.GLSL3, uniforms: {}, ...p, depthTest: depth, depthWrite: depth, ...(depth ? {} : { side: GFX.DoubleSide }) })); m.frustumCulled = false; scene.add(m) }
  const tri = () => { const g = new GFX.BufferGeometry(); g.setAttribute('position', new GFX.BufferAttribute(new Float32Array(9), 3)); return g }
  const patch = new GFX.InstancedBufferGeometry()
  patch.setAttribute('position', new GFX.BufferAttribute(new Float32Array(9), 3))
  patch.setAttribute('aNode', new GFX.InstancedBufferAttribute(new Float32Array(4), 4))
  patch.setIndex(new GFX.BufferAttribute(new Uint16Array([0, 1, 2]), 1))
  patch.instanceCount = 1
  add(patch, terrainShader(tier), true)
  const bake = bakeShader(tier); if (bake) add(tri(), bake, false)   // (no depth, as the bakes' own: it's in their text — OTH_NOCAST)
  add(tri(), fieldShader(tier), false)
  GFX.asyncDraws(() => r.render(scene, cam))
}
