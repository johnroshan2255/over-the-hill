// THE LOADER (2026-12-20 — the user's picture, "Beyond the Ridge Loading Screen": "our game has this black loader, change
// it to this; make sure the car and its tyres are moving and the smoke going"): the valley blurred behind, our orange
// off-roader on a strip of grass — its wheels turning, its body bobbing, the ground running under it, dust off its back
// wheel —, the step being loaded, a striped green bar and its percentage. Drawn by the page (SVG + CSS animations: the
// compositor's work, nothing of the game's frame); its background a 2 KB picture of the valley, inlined by the build.
// One loader for both ways in: the page's own (#status — src/main.ts mountLoader) and the title's after PLAY
// (Menu.loading).
import './loader.css'
import bgUrl from '../assets/textures/ui/loading-bg.webp'

const SVGNS = 'http://www.w3.org/2000/svg'

/** A wheel at (cx, cy): its tyre, tread, rim and spokes — the group turned by CSS about its own middle. */
function wheel(cx: number, cy: number, r: number, spare = false): string {
  const spokes = [0, 72, 144, 216, 288].map((a) => {
    const t = (a * Math.PI) / 180
    return `<line x1="${cx}" y1="${cy}" x2="${(cx + Math.cos(t) * r * 0.5).toFixed(2)}" y2="${(cy + Math.sin(t) * r * 0.5).toFixed(2)}"/>`
  }).join('')
  return `<g class="${spare ? 'ol-spare' : 'ol-wheel'}">
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="#1c1c1e"/>
    <circle cx="${cx}" cy="${cy}" r="${r - 1.6}" fill="none" stroke="#38383b" stroke-width="2.2" stroke-dasharray="2.4 2.2"/>
    <circle cx="${cx}" cy="${cy}" r="${r * 0.56}" fill="#8f969b"/>
    <circle cx="${cx}" cy="${cy}" r="${r * 0.56}" fill="none" stroke="#5d6368" stroke-width="1"/>
    <g stroke="#4c5156" stroke-width="1.8" stroke-linecap="round">${spokes}</g>
    <circle cx="${cx}" cy="${cy}" r="${r * 0.17}" fill="#3e4246"/>
  </g>`
}

/** The off-roader, side on, facing right (it drives right; its dust goes left): 240 × 104 user units. */
const CAR_SVG = `
<svg class="ol-car" viewBox="0 -10 240 114" xmlns="${SVGNS}" aria-hidden="true">
  <defs>
    <clipPath id="ol-body"><path d="M30,82 L30,24 Q30,19 35,19 L156,19 Q161,19 164,23 L180,49 L207,52 Q212,53 212,58 L212,78 Q212,82 208,82 L189,82 A19,19 0 0 0 151,82 L79,82 A19,19 0 0 0 41,82 Z"/></clipPath>
    <linearGradient id="ol-paint" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f07a3a"/><stop offset="0.55" stop-color="#e0622a"/><stop offset="1" stop-color="#bf4d1f"/></linearGradient>
    <linearGradient id="ol-glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3e6470"/><stop offset="1" stop-color="#22383f"/></linearGradient>
  </defs>
  <g class="ol-bob">
    <!-- the roof rack and what's on it -->
    <g class="ol-rack">
      <rect x="40" y="12" width="118" height="2.6" fill="#232325"/>
      <rect x="44" y="14" width="3" height="5" fill="#232325"/><rect x="98" y="14" width="3" height="5" fill="#232325"/><rect x="151" y="14" width="3" height="5" fill="#232325"/>
      <rect x="46" y="-2" width="15" height="14" rx="1.5" fill="#c9332b"/><rect x="50" y="-4.5" width="7" height="3" rx="1" fill="#9e2620"/><line x1="49" y1="1" x2="58" y2="9" stroke="#a52a23" stroke-width="1.2"/>
      <rect x="64" y="0" width="30" height="12" rx="1.5" fill="#86a83a"/><line x1="79" y1="0" x2="79" y2="12" stroke="#6c8a2c" stroke-width="1.2"/>
      <rect x="97" y="3" width="24" height="9" rx="1.5" fill="#2f9a93"/><rect x="97" y="6.5" width="24" height="1.4" fill="#237a74"/>
      <rect x="124" y="4" width="20" height="8" rx="3.5" fill="#6f9a3c"/>
    </g>
    <!-- the spare wheel on its back door -->
    <g>${wheel(23, 52, 13, true)}</g>
    <!-- the wheel arches' dark insides -->
    <path d="M41,82 A19,19 0 0 1 79,82 Z M151,82 A19,19 0 0 1 189,82 Z" fill="#242426"/>
    <!-- the body -->
    <path d="M30,82 L30,24 Q30,19 35,19 L156,19 Q161,19 164,23 L180,49 L207,52 Q212,53 212,58 L212,78 Q212,82 208,82 L189,82 A19,19 0 0 0 151,82 L79,82 A19,19 0 0 0 41,82 Z" fill="url(#ol-paint)"/>
    <g clip-path="url(#ol-body)">
      <rect x="20" y="72" width="200" height="12" fill="#3b3b3e"/>
      <rect x="20" y="19" width="200" height="1.6" fill="#f7a06a" opacity="0.8"/>
      <rect x="20" y="62" width="200" height="1.3" fill="#a8441b" opacity="0.7"/>
    </g>
    <!-- the windows -->
    <path d="M36,25 L69,25 L69,48 L36,48 Z" fill="url(#ol-glass)"/>
    <path d="M74,25 L112,25 L112,48 L74,48 Z" fill="url(#ol-glass)"/>
    <path d="M117,25 L157,25 L171,48 L117,48 Z" fill="url(#ol-glass)"/>
    <path d="M40,27 L49,27 L42,46 L38,46 Z M80,27 L89,27 L82,46 L78,46 Z M123,27 L132,27 L125,46 L121,46 Z" fill="#ffffff" opacity="0.13"/>
    <!-- the doors, handles, mirror, lamps, bumpers -->
    <g stroke="#9c3f17" stroke-width="1" fill="none"><path d="M71.5,23 L71.5,76"/><path d="M114.5,23 L114.5,76"/><path d="M175,51 L175,76"/></g>
    <rect x="100" y="55" width="7" height="1.8" rx="0.9" fill="#4a2a1a"/><rect x="143" y="55" width="7" height="1.8" rx="0.9" fill="#4a2a1a"/>
    <path d="M166,43 L173,41 L174,46 L168,47 Z" fill="#2a2a2c"/>
    <rect x="206" y="57" width="5" height="5" rx="1" fill="#fff3c4"/>
    <rect x="30" y="30" width="3" height="10" fill="#d63a2a"/>
    <rect x="203" y="71" width="14" height="7" rx="1.5" fill="#2b2b2d"/>
    <rect x="25" y="71" width="10" height="7" rx="1.5" fill="#2b2b2d"/>
    <!-- the light pods on the bonnet's front -->
    <circle cx="200" cy="49" r="2.4" fill="#f1ede0"/>
  </g>
  ${wheel(60, 84, 16)}
  ${wheel(170, 84, 16)}
</svg>`

/** Grass tufts and a stone or two along a strip, one tile of the ground that runs under the car. */
const GROUND_TILE = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="${SVGNS}" width="300" height="24" viewBox="0 0 300 24">
<rect x="0" y="20" width="300" height="2" fill="#5d6b2c" opacity="0.55"/>
<g stroke="#9cc63c" stroke-width="1.3" stroke-linecap="round" fill="none">
<path d="M12,21 L10,13 M14,21 L15,12 M16,21 L19,15"/><path d="M58,21 L57,16 M60,21 L62,14"/>
<path d="M101,21 L98,12 M104,21 L104,10 M106,21 L110,13 M108,21 L113,17"/><path d="M152,21 L151,15 M155,21 L157,16"/>
<path d="M199,21 L196,14 M202,21 L203,11 M205,21 L209,15"/><path d="M247,21 L245,15 M250,21 L252,13 M252,21 L256,17"/><path d="M286,21 L285,16 M289,21 L291,15"/>
</g>
<g stroke="#c2dd5a" stroke-width="1" stroke-linecap="round" fill="none"><path d="M33,21 L32,17 M35,21 L37,18"/><path d="M128,21 L127,17 M130,21 L132,18"/><path d="M224,21 L223,17 M226,21 L228,18"/></g>
<ellipse cx="80" cy="20" rx="6" ry="3.2" fill="#b7b3a6"/><ellipse cx="79" cy="19" rx="3" ry="1.3" fill="#d8d4c8"/>
<ellipse cx="176" cy="20.5" rx="3" ry="1.8" fill="#9c988c"/><ellipse cx="268" cy="20.4" rx="4" ry="2.2" fill="#aaa69a"/>
</svg>`)}`

export interface Loader {
  readonly el: HTMLElement
  /** The step being loaded and how far the whole load is (0 … 1; NaN: the last kept). */
  set(text: string, f: number): void
}

/** The loader's scene: the background, the car on its strip, the words, the bar. */
export function makeLoader(): Loader {
  const el = document.createElement('div')
  el.className = 'oth-ld'
  el.style.setProperty('--ol-bg', `url("${bgUrl}")`)
  el.innerHTML = `
    <div class="ol-bgimg"></div>
    <div class="ol-mid">
      <div class="ol-stage">
        <div class="ol-ground" style="background-image:url('${GROUND_TILE}')"></div>
        <div class="ol-dust">${'<i></i>'.repeat(7)}</div>
        ${CAR_SVG}
      </div>
      <div class="ol-text"></div>
      <div class="ol-row"><div class="ol-bar"><i></i></div><b class="ol-pc">0%</b></div>
    </div>`
  const text = el.querySelector('.ol-text') as HTMLElement, fill = el.querySelector('.ol-bar i') as HTMLElement, pc = el.querySelector('.ol-pc') as HTMLElement
  let last = 0
  return {
    el,
    set(t: string, f: number) {
      if (text.textContent !== t) text.textContent = t
      if (Number.isFinite(f)) last = Math.max(0, Math.min(1, f))
      const p = Math.round(last * 100)
      fill.style.width = `${Math.max(2, p)}%`
      pc.textContent = `${p}%`
    },
  }
}

/** The page's own loader over #status: what the game writes there ("Loading The Valley · the trees… 55%") read into it;
 *  gone with #status (oth/main.ts removes it when play starts), hidden with it (the title's way in). */
export function mountLoader(status: HTMLElement): HTMLElement {
  const ld = makeLoader()
  ld.el.id = 'oth-loader'
  status.parentElement?.insertBefore(ld.el, status)
  ld.el.appendChild(status)
  const read = () => {
    const t = status.textContent ?? ''
    const m = /(\d+)%\s*$/.exec(t)
    ld.set(t.replace(/\s*\d+%\s*$/, '').trim() || 'Loading…', m ? Number(m[1]) / 100 : NaN)
    ld.el.classList.toggle('over-cover', status.classList.contains('over-cover'))
    ld.el.style.visibility = status.style.visibility
  }
  new MutationObserver(read).observe(status, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] })
  // (#status taken away — play has started: the loader with it)
  new MutationObserver(() => { if (!ld.el.contains(status)) ld.el.remove() }).observe(ld.el, { childList: true })
  read()
  return ld.el
}
