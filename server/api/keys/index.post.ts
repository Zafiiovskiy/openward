import { createKeyInput } from '#shared/schemas/keys'
import { createKey } from '../../services/keys'

/** Make an API key for a script or an MCP client. The key is shown once, in this response. */
export default defineApi({ person: true, can: 'settings.manage', body: createKeyInput, handler: ({ db, user, body }) => createKey(db, user, body) })
