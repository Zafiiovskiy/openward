import { localeInfo } from '../../services/preferences'

/** Your own language, if you chose one (`preference`), the ward's default, and the one you read now. */
export default defineApi({ handler: ({ db, user }) => localeInfo(db, user.id) })
