import { LIVE_EVENT, PING_EVENT } from '#shared/types/events'
import { onChange } from '../services/events'

/** Live updates (Server-Sent Events): `change` with the kind of record and the action, whenever anyone changes something. */
export default defineApi({
  handler: ({ event }) => {
    const stream = createEventStream(event)
    const off = onChange((change) => void stream.push({ event: LIVE_EVENT, data: JSON.stringify(change) }))
    // A comment-like ping every 25 s keeps proxies and the browser from dropping a quiet stream.
    const ping = setInterval(() => void stream.push({ event: PING_EVENT, data: '' }), 25_000)
    stream.onClosed(async () => {
      off()
      clearInterval(ping)
      await stream.close()
    })
    return stream.send()
  },
})
