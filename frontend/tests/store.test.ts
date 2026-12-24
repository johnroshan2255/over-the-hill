// THE SAVE LAYER (src/store.ts, settings.ts, save.ts): the browser's own, and CrazyGames' Data module under it
import { store, useRemote } from '../src/store'
import { DEFAULTS, gameParams, loadSettings, saveSettings } from '../src/settings'
import * as save from '../src/save'
class LS { [k: string]: unknown }
const bag = () => { const t = new LS(); const def = (n: string, f: unknown) => Object.defineProperty(t, n, { value: f, enumerable: false }); def('getItem', (k: string) => (Object.hasOwn(t, k) ? t[k] : null)); def('setItem', (k: string, v: string) => { t[k] = String(v) }); def('removeItem', (k: string) => { delete t[k] }); return t as unknown as Storage }
const g = globalThis as unknown as Record<string, unknown>
Object.defineProperty(g, 'localStorage', { value: bag(), configurable: true }); g.sessionStorage = bag(); g.location = { search: '', hostname: 'x' }
let bad = 0; const check = (c: boolean, w: string) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${w}`); if (!c) bad++ }
const P = { v: 1 as const, map: 'valley', car: 'offroader', x: 10, z: 20, heading: 0, hour: 9, travelled: 5, playSeconds: 6, savedAt: 1 }

save.saveProgress(P); saveSettings({ ...DEFAULTS, quality: 'low', car: 'bronc' })
check(!store.remote && localStorage.getItem('overhill.progress.v1') !== null && save.loadProgress()?.x === 10, 'no SDK: the browser keeps it, the same keys as ever')
check(loadSettings().quality === 'low' && loadSettings().car === 'bronc', 'no SDK: the settings whole')

check(!useRemote({ getItem() { throw new Error('dataModuleDisabled') }, setItem() { throw new Error('x') }, removeItem() { throw new Error('x') } }) && save.loadProgress()?.x === 10, 'the Data module off: the browser stays, its save still there')

const cloud = new Map<string, string>(); let writes = 0, reads = 0
const mod = { getItem: (k: string) => { reads++; return cloud.get(k) ?? null }, setItem: (k: string, v: string) => { writes++; cloud.set(k, v) }, removeItem: (k: string) => { cloud.delete(k) } }
check(useRemote(mod) && store.remote, 'the Data module on')
check(save.loadProgress() === null, "an account with nothing saved: a new player, not this browser's last one")
save.saveProgress({ ...P, x: 99 }); check(cloud.has('overhill.progress.v1') && save.loadProgress()?.x === 99 && JSON.parse(localStorage.getItem('overhill.progress.v1')!).x === 10, "saved with the account, the browser's left alone")
writes = 0; save.saveProgress({ ...P, x: 99 }); check(writes === 0, 'the same again: not written')
saveSettings({ ...DEFAULTS, quality: 'ultra', car: 'lynx', paints: { lynx: '#112233' } })
check(!/ultra|quality/.test(cloud.get('overhill.settings.v1')!) && loadSettings().quality === 'ultra' && loadSettings().car === 'lynx' && gameParams().get('car') === 'lynx', "the car with the account, the graphics with the device")
;(localStorage as unknown as { removeItem(k: string): void }).removeItem('overhill.settings.v1')
check(loadSettings().quality === 'auto' && loadSettings().car === 'lynx' && loadSettings().paints.lynx === '#112233', 'another computer: the car and its paint, its own graphics')
{
  // the fullest save there can be: 22 cars at 160 blows each, 375 × 375 cells surveyed, 20 co-op worlds, 500 muted
  const blow = ['hit', ...Array.from({ length: 7 }, (_, i) => -(i * 1.7 + 1.2345678901234567)), 'crash'], cars = Object.fromEntries(Array.from({ length: 22 }, (_, i) => ['vehicle' + i, { told: Array(160).fill(blow), engine: 512.123456789, burn: 0 }]))
  save.saveProgress({ ...P, x: 99, damage: cars }); save.saveDamage(cars); for (let i = 0; i < 25; i++) save.saveCoopPlace('00000000-0000-0000-0000-0000000000' + (10 + i), { x: 1234.567890123, z: -1234.567890123, heading: 1.234567890123, savedAt: 1.7e12 + i })
  store.setItem('oth.survey.valley', 'A'.repeat(24000)); store.setItem('oth.muted', JSON.stringify(Array(500).fill('p_0123456789abcdef01234567')))
  const kb = new TextEncoder().encode(JSON.stringify(Object.fromEntries(cloud))).length / 1024
  check(kb < 600, `the fullest save: ${kb.toFixed(0)} KB of CrazyGames' 1024`)
  const back = save.loadDamage() as Record<string, { told: unknown[][] }>; check(back.vehicle3.told.length === 160 && Math.abs((back.vehicle3.told[0][2] as number) + 2.9346) < 1e-3, 'the blows whole, to a tenth of a millimetre')
}
store.setItem('overhill.player.v1', '{"id":"a"}'); store.setItem('oth.regions.valley', '[1,2]'); store.setItem('oth.found.valley', '[3]')
check(store.keys().includes('oth.regions.valley') && !store.keys().includes('overhill.keys'), 'its keys listed')
save.eraseProgress()
check(save.loadProgress() === null && store.getItem('oth.regions.valley') === null && store.getItem('oth.found.valley') === null && store.getItem('overhill.player.v1') !== null && loadSettings().car === DEFAULTS.car, 'NEW GAME: all erased there, the co-op account kept')
reads = 0; for (let i = 0; i < 5000; i++) { gameParams(); loadSettings(); save.loadProgress() }
check(reads === 0, 'read 5 000 times in play: the SDK never asked (each call is a line in their page\'s log)')
check(useRemote(mod) && store.keys().includes('overhill.player.v1'), 'the next visit: the list read back')
console.log(bad ? `${bad} FAILED` : 'all passed'); if (bad) process.exit(1)
