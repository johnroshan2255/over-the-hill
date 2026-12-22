/// <reference lib="webworker" />
/**
 * The MAP LOADER's worker (MapData.load): fetches a world's files and computes what the game derives from them
 * (mapPrep.ts) off the main thread; the arrays come back transferred — no copy.
 */
import { groundTex, prepareMap, transferables } from './mapPrep'
import { paintData } from './paintNoise'
import type { PrepOptions } from './prepOptions'

self.onmessage = async (e: MessageEvent<{ paint: true } | { id: number; base: string; leaf: number; o: PrepOptions & { cache?: boolean; ready?: boolean; file?: ArrayBuffer | null } }>) => {
  // (THE PAINT NOISE for the page — 2026-12-22: ~45 ms of it, 0.2 s at a slow CPU's pace, made here while the map's file is
  //  on its way; a copy goes, ours is read by the ground's shaping)
  if ('paint' in e.data) { const d = paintData().slice(); self.postMessage({ paint: d }, [d.buffer]); return }
  const { id, base, leaf, o } = e.data
  try {
    const p = await prepareMap(base, leaf, (f) => self.postMessage({ id, progress: f }), o)
    p.ground = groundTex(p.meta, p.trail, p.mud)
    self.postMessage({ id, map: p }, transferables(p))
  } catch (err) {
    self.postMessage({ id, error: String(err) })
  }
}
