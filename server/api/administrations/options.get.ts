import { writeOffOptionsQuery } from '#shared/schemas/administrations'
import { writeOffOptions } from '../../services/administrations'

/** Drugs to offer in the write-off for a stay (?admissionId=…): every active drug with stock, recent ones first. */
export default defineApi({ can: 'administrations.write', query: writeOffOptionsQuery, handler: ({ db, query }) => writeOffOptions(db, query) })
