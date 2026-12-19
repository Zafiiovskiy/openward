import { z } from 'zod'
import { revokeKey } from '../../../services/keys'

/** Revoke an API key; it stops working at once. */
export default defineApi({ person: true, can: 'settings.manage', params: z.object({ id: z.string() }), handler: ({ db, user, params }) => revokeKey(db, user, params.id) })
