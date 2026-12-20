import { z } from 'zod'
import { getAvatar } from '../../../services/profile'

/** A person's photo (image bytes). Its address carries a version, so it is cached until it changes. */
export default defineApi({
  whileLocked: true,
  params: z.object({ id: z.string() }),
  handler: async ({ db, event, params }) => {
    const { image, mime } = await getAvatar(db, params.id)
    setResponseHeaders(event, { 'content-type': mime, 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' })
    return image
  },
})
