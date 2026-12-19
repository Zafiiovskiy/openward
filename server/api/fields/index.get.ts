import { listFieldDefs } from '../../services/fields'

/** Every field definition, for forms and pages. Anyone signed in may read them. */
export default defineApi({ handler: ({ db }) => listFieldDefs(db) })
