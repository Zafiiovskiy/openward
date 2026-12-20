import { permissionsCatalog } from '../services/permissions'

/** Every role with its permissions and the extras it can be given, and every permission: whether it marks patient data, comes only with a role, or is kept from keys. Words in the reader's language. */
export default defineApi({ handler: () => permissionsCatalog() })
