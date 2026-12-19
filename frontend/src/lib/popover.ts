// Where a box opened from a button goes — a menu, a list, a hint: below it, or above it when
// it wouldn't fit below and there is more room above. `maxHeight` is the room on that side,
// so a box taller than it scrolls instead of running off the screen, where it couldn't be
// reached: scrolling the page closes these boxes. `height` is what the box needs at most; a
// guess will do, since it only picks the side.

const EDGE = 8; // kept clear of the screen's edge

export interface BoxPlace {
  top?: number;
  bottom?: number;
  maxHeight: number;
}

export function placeBox(anchor: DOMRect, height: number, gap = 4): BoxPlace {
  const below = window.innerHeight - anchor.bottom - gap - EDGE;
  const above = anchor.top - gap - EDGE;
  return height <= below || below >= above
    ? { top: anchor.bottom + gap, maxHeight: below }
    : { bottom: window.innerHeight - anchor.top + gap, maxHeight: above };
}
