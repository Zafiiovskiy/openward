/** Breakpoints in one place (they match Tailwind's sm, md, lg). */
export const BREAKPOINT = { sm: 640, md: 768, lg: 1024 } as const

/** True while the window is at least `min` pixels wide; follows resizes. */
export function useMinWidth(min: number) {
  const matches = ref(typeof window === 'undefined' ? true : window.matchMedia(`(min-width: ${min}px)`).matches)
  if (typeof window !== 'undefined') {
    const query = window.matchMedia(`(min-width: ${min}px)`)
    const update = () => (matches.value = query.matches)
    onMounted(() => query.addEventListener('change', update))
    onBeforeUnmount(() => query.removeEventListener('change', update))
  }
  return matches
}
