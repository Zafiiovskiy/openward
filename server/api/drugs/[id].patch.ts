import { z } from 'zod'
import { drugPatch } from '#shared/schemas/stock'
import { updateDrug } from '../../services/stock'

/** Change a drug (name, unit, minimum, the clinic's drug fields): send only what changes. */
export default defineApi({ can: 'drugs.manage', params: z.object({ id: z.string() }), body: drugPatch, handler: ({ db, user, params, body }) => updateDrug(db, user, params.id, body) })
