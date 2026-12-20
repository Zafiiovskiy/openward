import { fieldsQuery } from '#shared/schemas/fields'
import { listFieldDefs } from '../../services/fields'

/** Every field definition (`?object=` for one object's), for forms and pages. Anyone signed in may read them. */
export default defineApi({ query: fieldsQuery, handler: ({ db, query }) => listFieldDefs(db, query.object) })
