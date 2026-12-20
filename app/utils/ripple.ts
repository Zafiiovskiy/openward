/**
 * The press ripple every button, link and menu item gets (started by plugins/ripple.client.ts,
 * drawn by the `[data-ripple]` rule in main.css). It is painted as the element's own background
 * in its text colour, so nothing is added to the page and no layout changes.
 */

/** Everything that reacts to a press. `data-no-ripple` on an element opts it and everything inside it out. */
export const PRESSABLE = [
  'button',
  'a[href]',
  'summary',
  '[role="button"]',
  '[role="menuitem"]',
  '[role="menuitemradio"]',
  '[role="menuitemcheckbox"]',
  '[role="option"]',
  '[role="radio"]',
  '[role="switch"]',
  '[role="tab"]',
].join(',')

const DISABLED = ':disabled, [aria-disabled="true"], [data-disabled]'

/** The element's border box on screen and its border widths, as `rippleGeometry` needs them. */
export type RippleBox = { left: number; top: number; width: number; height: number; borderLeft: number; borderTop: number }
/** The ripple's centre in the padding box and the radius that covers the element. */
export type Ripple = { x: number; y: number; size: number }

/**
 * Where the ripple starts and how far it must grow to cover the element. `point` is in viewport
 * coordinates; without one (a key press) it starts in the middle. The result is measured from
 * the padding box, which is where a background image is positioned.
 */
export function rippleGeometry(box: RippleBox, point?: { x: number; y: number }): Ripple {
  const inside = (value: number, max: number) => Math.min(Math.max(value, 0), max)
  const px = point ? inside(point.x - box.left, box.width) : box.width / 2
  const py = point ? inside(point.y - box.top, box.height) : box.height / 2
  const size = Math.hypot(Math.max(px, box.width - px), Math.max(py, box.height - py))
  // The edge is feathered over its last quarter, so the solid part reaches the far corner at 4/3.
  return { x: px - box.borderLeft, y: py - box.borderTop, size: Math.ceil(size * 4 / 3) }
}

/** The element to ripple for an event target, or null when nothing pressable is under it or it should not ripple. */
export function pressableFor(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null
  const el = target.closest(PRESSABLE)
  if (!(el instanceof HTMLElement)) return null
  if (el.matches(DISABLED) || el.closest('[data-no-ripple]')) return null
  // A link stretched over a bigger box names it, for example data-ripple-host="tr" on a row link.
  const host = el.dataset['rippleHost']
  const surface = host ? el.closest(host) : el
  if (!(surface instanceof HTMLElement)) return null
  // A link inside a sentence can wrap over lines; a ripple only suits something with a box.
  if (getComputedStyle(surface).display === 'inline') return null
  return surface
}

/**
 * Starts the ripple on `el`, from `point` (viewport coordinates) or from the middle for a key press.
 * Pressing again before it finished starts it over.
 */
export function startRipple(el: HTMLElement, point?: { x: number; y: number }) {
  const rect = el.getBoundingClientRect()
  const { x, y, size } = rippleGeometry(
    { left: rect.left, top: rect.top, width: rect.width, height: rect.height, borderLeft: el.clientLeft, borderTop: el.clientTop },
    point,
  )
  // Removing the attribute and reading a layout value restarts the CSS animation.
  if (el.hasAttribute('data-ripple')) {
    el.removeAttribute('data-ripple')
    void el.offsetWidth
  }
  el.style.setProperty('--ripple-x', `${x}px`)
  el.style.setProperty('--ripple-y', `${y}px`)
  el.style.setProperty('--ripple-max', `${size}px`)
  el.setAttribute('data-ripple', '')
}

/** Removes the ripple and its custom properties from `el`, so its own background shows again. */
export function endRipple(el: HTMLElement) {
  el.removeAttribute('data-ripple')
  for (const name of ['--ripple-x', '--ripple-y', '--ripple-max']) el.style.removeProperty(name)
}
