/**
 * An event's mark on the screen (its diamond and distance, anchored at its bottom centre, ~70 × 40 px) kept from under
 * the event's card: the card's Accept / Decline show through it — on a phone the mark clamped to the screen's right
 * edge sat on Decline. Under the card, it goes just below it. Returns the anchor's y.
 */
export function markClearOfCard(card: HTMLElement, sx: number, sy: number): number {
  if (!card.classList.contains('on')) return sy
  const c = card.getBoundingClientRect()
  return sx + 35 > c.left && sx - 35 < c.right && sy > c.top && sy - 40 < c.bottom ? c.bottom + 44 : sy
}
