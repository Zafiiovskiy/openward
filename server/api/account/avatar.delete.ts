import { removeAvatar } from '../../services/profile'

/** Remove your photo; your initials show instead. */
export default defineApi({ person: true, handler: ({ db, user }) => removeAvatar(db, user) })
