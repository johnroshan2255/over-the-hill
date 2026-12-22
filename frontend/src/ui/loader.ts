// THE LOADER (2026-12-22 — the user: "it's not suited for our game, make it suited … under the loader we use technical
// terms, change that to something funny too"; before it, 2026-12-20, a blurred valley, a toy car and a round green bar):
// THE RIDGE. The title's own painting stays (PLAY goes into it with no jump), a black hill across its foot — pines on it, a
// lookout tower at the top — and our off-roader, the title's orange, its lamps on, climbs it as the game loads: its wheels
// turning, dust off the back one, the ridge line amber behind it. In the hill: a line that means nothing and is meant to
// make you smile (LINES), another every few seconds, and the percentage. What the game says it's doing (map, shaders …) isn't
// shown; a FAILURE is, word for word. Drawn by the page (SVG + CSS transforms), nothing of the game's frame, no picture of
// its own. One loader for both ways in: the page's own (#status — src/main.ts mountLoader) and the title's (Menu.loading).
import './loader.css'
import { putTitleArt } from './titleArt'

const LINES = [
  'Asking a goat for directions',
  'Kicking the tyres. They kicked back',
  'Topping up the mud puddles',
  'Telling the trees to stand still',
  'Hank is looking for his other boot',
  'Holding the map upside down',
  'Packing snacks. Forgot the spare tyre',
  'Making the hills a bit too steep',
  'Untangling the winch rope. Again',
  'The engine wants five more minutes',
  'Putting the lake back where it was',
  'Painting the sunset. Do not touch, still wet',
  'Hiding rocks in the tall grass',
  'Someone left the handbrake on',
  'Counting the wheels. Three. No, four',
  'Teaching the birds to look busy',
  'The shortcut was not a shortcut',
  'Washing the truck. What a waste of time',
  'Warming up the seats',
  'Moving the bridge. Oh. It was fine before',
]
/** (waiting for the garage alone) */
const GARAGE = [
  'Hank is tidying the garage. Give him a minute',
  'The garage door is stuck. It is always stuck',
  'Looking for the 10 mm spanner. It is not in the garage',
  'Hiding the bill somewhere in the garage',
]
const EVERY = 3200

// ---- the ridge: 1000 units wide, the width of the screen; a unit is 0.1 vw
const HILL_H = 112
const ridge = (x: number): number => 92 - 62 * Math.pow(x / 1000, 1.25) + 4.5 * Math.sin(x / 41) + 2 * Math.sin(x / 17 + 1)
const LINE = Array.from({ length: 201 }, (_, i) => `${i * 5},${ridge(i * 5).toFixed(1)}`).join(' ')
const pine = (x: number, h: number): string => {
  const y = ridge(x) + 2, w = h * 0.24
  return `<path d="M${x},${(y - h).toFixed(1)} l${w * 0.6},${h * 0.36} h${-w * 0.25} l${w * 0.5},${h * 0.3} h${-w * 0.3} l${w * 0.5},${h * 0.28} H${x + 1} V${y.toFixed(1)} h-2 V${(y - h * 0.06).toFixed(1)} H${x - w * 1.05} l${w * 0.5},${-h * 0.28} h${-w * 0.3} l${w * 0.5},${-h * 0.3} h${-w * 0.25} Z"/>`
}
/** The lookout tower the drive ends at. */
const tower = (x: number): string => {
  const y = ridge(x) + 2
  return `<g transform="translate(${x} ${y.toFixed(1)})"><path d="M-8,0 L-5,-24 H-3.4 L-6,0 Z M8,0 L5,-24 H3.4 L6,0 Z M-6.8,-8 L5.6,-17 L6,-15.6 L-6.6,-6.6 Z M6.8,-8 L-5.6,-17 L-6,-15.6 L6.6,-6.6 Z M-8,-25.4 H8 V-23.4 H-8 Z M-6.4,-34 H-5.2 V-25 H-6.4 Z M5.2,-34 H6.4 V-25 H5.2 Z M-6,-29.4 H6 V-25 H-6 Z M-9,-33.6 L0,-39.6 L9,-33.6 Z"/></g>`
}
const HILL = `<svg class="ol-ridge" viewBox="0 0 1000 ${HILL_H}" aria-hidden="true">
  <g fill="#0b0b0d">
    ${[[24, 30], [41, 21], [118, 17], [246, 24], [262, 34], [279, 22], [431, 18], [560, 27], [577, 19], [702, 22], [818, 30], [834, 20], [994, 24]].map(([x, h]) => pine(x, h)).join('')}
    ${tower(972)}
    <polygon points="0,${HILL_H} ${LINE} 1000,${HILL_H}"/>
  </g>
  <polyline points="${LINE}" fill="none" stroke="#f4efe6" stroke-opacity="0.35" stroke-width="1.6"/>
</svg>
<svg class="ol-ridge ol-done" viewBox="0 0 1000 ${HILL_H}" aria-hidden="true"><polyline points="${LINE}" fill="none" stroke="#f2a93b" stroke-width="3.2"/></svg>`

const wheel = (cx: number): string => `<g class="ol-wheel"><circle cx="${cx}" cy="75" r="15" fill="#0b0b0d"/><circle cx="${cx}" cy="75" r="14" fill="none" stroke="#2c2c30" stroke-width="2.4" stroke-dasharray="4 3.3"/><circle cx="${cx}" cy="75" r="7" fill="#cfc8ba"/><path d="M${cx - 7},75 h14 M${cx},68 v14" stroke="#0b0b0d" stroke-width="2.6"/></g>`
/** The off-roader, side on, driving right: the title's orange, so it's seen on the painting and on the dark; its lamps on. */
const TRUCK = `<svg class="ol-truck" viewBox="0 0 220 90" aria-hidden="true">
  <defs><linearGradient id="ol-beam" x1="0" x2="1"><stop offset="0" stop-color="#ffd98a" stop-opacity="0.85"/><stop offset="1" stop-color="#ffd98a" stop-opacity="0"/></linearGradient></defs>
  <polygon points="184,51 290,36 290,82 184,57" fill="url(#ol-beam)"/>
  <g class="ol-bob" fill="#0b0b0d">
    <path fill="#f26a1b" stroke="#0b0b0d" stroke-width="2.5" fill-rule="evenodd" d="M22,72 V22 H138 L156,43 H180 Q186,43 186,49 V72 Z M30,28 V43 H60 V28 Z M66,28 V43 H98 V28 Z M104,28 V43 H147 L134,28 Z"/>
    <path d="M30,28 H60 V43 H30 Z M66,28 H98 V43 H66 Z M104,28 H134 L147,43 H104 Z" fill="#22383f"/>
    <path d="M22,64 H186 V72 H22 Z M33,72 A19,19 0 0 1 71,72 Z M135,72 A19,19 0 0 1 173,72 Z"/>
    <path d="M30,15 H140 V18 H30 Z M36,18 H39 V23 H36 Z M84,18 H87 V23 H84 Z M130,18 H133 V23 H130 Z M38,3 H52 V15 H38 Z M55,6 H86 V15 H55 Z M90,1 H108 V15 H90 Z M111,8 H130 V15 H111 Z"/>
    <path d="M10,32 H21 V60 H10 Z M182,60 H198 V70 H182 Z M14,62 H26 V71 H14 Z M150,40 L153,20 H156 L155,43 Z M151,17 H160 V22 H151 Z"/>
    <rect x="181" y="49" width="5" height="8" fill="#ffe3a3"/><rect x="21" y="46" width="3" height="9" fill="#e2552b"/>
  </g>
  ${wheel(52)}${wheel(154)}
</svg>`

/** Which line shows — one for the page's loader and the title's alike (the one takes over from the other). */
let order: string[] = [], from: string[] = [], line = '', since = -1e9
function nextLine(set: string[], now: number): string {
  if (from !== set || now - since >= EVERY) {
    if (from !== set || !order.length) {
      order = [...set]
      for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]] }
      if (order.length > 1 && order[order.length - 1] === line) order.reverse()
    }
    from = set; line = order.pop()!; since = now
  }
  return line
}

export interface Loader {
  readonly el: HTMLElement
  /** What the game says it's doing (shown only if it's a failure) and how far the whole load is (0 … 1; NaN: the last kept). */
  set(text: string, f: number): void
}

/** `art`: with the title's painting behind it (the page's own; the title has it already). */
export function makeLoader(art = false): Loader {
  const el = document.createElement('div')
  el.className = 'oth-ld'
  if (art) { const b = document.createElement('div'); b.className = 'ol-art'; putTitleArt(b); el.append(b) }
  el.insertAdjacentHTML('beforeend', `
    <div class="ol-foot">
      <div class="ol-hill">${HILL}<div class="ol-drive"><div class="ol-dust">${'<i></i>'.repeat(5)}</div>${TRUCK}</div></div>
      <div class="ol-words"><span class="ol-text"></span><b class="ol-pc">0%</b></div>
    </div>`)
  const text = el.querySelector('.ol-text') as HTMLElement, pc = el.querySelector('.ol-pc') as HTMLElement
  const drive = el.querySelector('.ol-drive') as HTMLElement, done = el.querySelector('.ol-done') as HTMLElement
  let last = 0, said = '', timer = 0
  const show = () => {
    // (what the game is doing is never shown; anything else it has to say — "Failed: …" — is, as it is)
    const own = !said || /^(Loading|Getting|Joining)/i.test(said)
    const t = own ? nextLine(/garage/i.test(said) && /^Getting/i.test(said) ? GARAGE : LINES, performance.now()) : said
    el.classList.toggle('bad', !own)
    if (text.textContent !== t) { text.textContent = t; text.classList.remove('in'); void text.offsetWidth; text.classList.add('in') }
  }
  // (its own clock: a long step of the load doesn't leave one line up; it stops with the loader)
  const tick = () => { timer = 0; if (!el.isConnected) return; if (el.style.visibility !== 'hidden') show(); timer = window.setTimeout(tick, 400) }
  const place = () => {
    const x = 70 + 860 * last, a = Math.atan2(ridge(x + 34) - ridge(x - 34), 68)
    drive.style.transform = `translate(calc(${(x / 10).toFixed(2)}vw - 50%), calc(${(ridge(x) / 10).toFixed(2)}vw - 100%)) rotate(${a.toFixed(3)}rad)`
    done.style.clipPath = `inset(0 ${(100 - x / 10).toFixed(2)}% 0 0)`
    pc.textContent = `${Math.round(last * 100)}%`
  }
  place()
  return {
    el,
    set(t: string, f: number) {
      said = t
      if (Number.isFinite(f)) last = Math.max(0, Math.min(1, f))
      place()
      if (el.style.visibility !== 'hidden') show()
      if (!timer) timer = window.setTimeout(tick, 400)
    },
  }
}

/** The page's own loader over #status: what the game writes there ("Loading The Valley · … 55%") read into it;
 *  gone with #status (oth/main.ts removes it when play starts), hidden with it (the title's way in). */
export function mountLoader(status: HTMLElement): HTMLElement {
  const ld = makeLoader(true)
  ld.el.id = 'oth-loader'
  status.parentElement?.insertBefore(ld.el, status)
  ld.el.appendChild(status)
  const read = () => {
    const t = status.textContent ?? ''
    const m = /(\d+)%\s*$/.exec(t)
    ld.el.classList.toggle('over-cover', status.classList.contains('over-cover'))
    ld.el.style.visibility = status.style.visibility
    ld.set(t.replace(/\s*\d+%\s*$/, '').trim(), m ? Number(m[1]) / 100 : NaN)
  }
  new MutationObserver(read).observe(status, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] })
  // (#status taken away — play has started: the loader with it)
  new MutationObserver(() => { if (!ld.el.contains(status)) ld.el.remove() }).observe(ld.el, { childList: true })
  read()
  return ld.el
}
