import { estimatedProgress } from '~/utils/progress'

export interface TrackOptions {
  /** What is happening, shown above the bar: "Формуємо звіт". */
  label: string
  /** Ms before the bar appears, so a quick task does not flash it. 0 shows it at once. */
  delay?: number
  /** Resolve only once the full bar has gone, when what comes next takes the bar's place. */
  waitForBar?: boolean
}

/**
 * Progress for a task that takes a moment (running a report, making a file), shown with UiProgress.
 * `track` runs the task; the bar appears after a short delay, moves on its own while the task
 * runs, fills when it finishes and then goes away. Errors are passed on to the caller.
 * @returns `track(task, options)`, and read-only `value`, `label`, `visible` for UiProgress and `running` to disable the buttons
 */
export function useProgress() {
  const value = ref(0)
  const label = ref('')
  const visible = ref(false)
  const running = ref(false)
  let timers: ReturnType<typeof setTimeout>[] = []
  let tick: ReturnType<typeof setInterval> | undefined

  function clear() {
    timers.forEach(clearTimeout)
    timers = []
    if (tick) clearInterval(tick)
    tick = undefined
  }

  async function track<T>(task: () => Promise<T>, options: TrackOptions): Promise<T> {
    clear()
    label.value = options.label
    value.value = 0
    running.value = true
    const started = Date.now()
    const show = () => {
      visible.value = true
      tick = setInterval(() => { value.value = estimatedProgress(Date.now() - started) }, 100)
    }
    if (options.delay === 0) show()
    else timers.push(setTimeout(show, options.delay ?? 150))
    try {
      return await task()
    } finally {
      running.value = false
      clear()
      if (visible.value) {
        value.value = 1
        // Long enough to see the bar fill before it goes.
        const gone = new Promise<void>((resolve) => timers.push(setTimeout(() => { visible.value = false; resolve() }, 300)))
        if (options.waitForBar) await gone
      }
    }
  }

  onScopeDispose(clear)
  return { value: readonly(value), label: readonly(label), visible: readonly(visible), running: readonly(running), track }
}
