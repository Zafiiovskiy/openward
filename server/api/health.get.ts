import { health } from '../services/health'

/** Is the server up and is the database readable: the running version and the database's last migration. */
export default definePublicApi({
  handler: ({ db }) => health(db, useRuntimeConfig().release),
})
