import { z } from 'zod'
import { fieldPatch } from '#shared/schemas/fields'
import { updateField } from '../../services/fields'

/** Change a field: send only what changes. Key and type never change; options left out of a new list are archived. */
export default defineApi({ can: 'fields.manage', params: z.object({ id: z.string() }), body: fieldPatch, handler: ({ db, user, params, body }) => updateField(db, user, params.id, body) })
