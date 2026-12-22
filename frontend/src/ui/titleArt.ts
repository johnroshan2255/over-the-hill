// THE TITLE'S PAINTING, at the screen's size — one place for the title (Menu.ts) and the page's own loader (loader.ts).
import keyArt from '../assets/ui/key-art.jpg'
import keyArtSmall from '../assets/ui/key-art-sm.jpg'
import keyArtAvif from '../assets/ui/key-art.avif'
import keyArtLargeAvif from '../assets/ui/key-art-lg.avif'
import keyArtSmallAvif from '../assets/ui/key-art-sm.avif'

/** Put on `e`: the JPEG first (a browser with no AVIF ignores the second line), then the AVIF. */
export function putTitleArt(e: HTMLElement): void {
  const small = matchMedia('(max-width: 900px)').matches, wide = innerWidth * Math.min(devicePixelRatio || 1, 2) > 1700
  e.style.backgroundImage = `url(${small ? keyArtSmall : keyArt})`
  e.style.backgroundImage = `image-set(url(${small ? keyArtSmallAvif : wide ? keyArtLargeAvif : keyArtAvif}) type("image/avif"), url(${small ? keyArtSmall : keyArt}) type("image/jpeg"))`
}
