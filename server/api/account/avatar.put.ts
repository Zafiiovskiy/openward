import { avatarInput } from '#shared/schemas/account'
import { setAvatar } from '../../services/profile'

/** Set your photo: a data URL (WebP, PNG or JPEG) of at most 200 KB, already cropped square; it is shown as a circle. */
export default defineApi({ person: true, body: avatarInput, handler: ({ db, user, body }) => setAvatar(db, user, body.image) })
