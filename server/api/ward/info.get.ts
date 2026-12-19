import { wardInfo } from '../../services/ward'

/** The ward's and hospital's names, for printed headers. Anyone signed in. */
export default defineApi({ handler: ({ db }) => wardInfo(db) })
