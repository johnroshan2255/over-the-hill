/**
 * THE SEATS (2026-12-14 — the user: "users can sit on any bench in the game … put bench in all view point and in
 * camps"): every bench and log seat a place builds says where it is, in the place's own frame, while it is built —
 * `seatHere`; Landmarks gathers them into the world (`Landmarks.seats`), Benches.ts offers them.
 */
export interface Seat {
  /** the seat's middle (world), its top's height */
  x: number; y: number; z: number
  /** the way one sat on it faces (rad: (sin, cos) in x, z — the walker's heading) */
  h: number
  /** half its length along the seat (m): room for two when ≥ 0.7 */
  half: number
}
/** (Landmarks: set while a place is built — its frame's seats; null otherwise) */
export let seatSink: ((lx: number, ly: number, lz: number, yaw: number, half: number) => void) | null = null
export function setSeatSink(f: typeof seatSink): void { seatSink = f }
/** A seat in the place's frame: its middle (lx, lz), its top ly (over the place's level), facing yaw (rad, local), half its length. */
export function seatHere(lx: number, ly: number, lz: number, yaw: number, half: number): void { seatSink?.(lx, ly, lz, yaw, half) }
