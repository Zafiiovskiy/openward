import { endRipple, pressableFor, startRipple } from '~/utils/ripple'

/** One listener for the whole app: every pressable ripples from where it was pressed. */
export default defineNuxtPlugin(() => {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

  document.addEventListener('pointerdown', (event) => {
    if (reducedMotion.matches || !event.isPrimary || event.button !== 0) return
    const el = pressableFor(event.target)
    if (el) startRipple(el, { x: event.clientX, y: event.clientY })
  }, { passive: true })

  // Enter and Space arrive as a click with no pointer: ripple from the middle.
  document.addEventListener('click', (event) => {
    if (reducedMotion.matches || event.detail !== 0) return
    const el = pressableFor(event.target)
    if (el) startRipple(el)
  })

  const done = (event: AnimationEvent) => {
    if (event.animationName === 'ripple' && event.target instanceof HTMLElement) endRipple(event.target)
  }
  document.addEventListener('animationend', done)
  document.addEventListener('animationcancel', done)
})
