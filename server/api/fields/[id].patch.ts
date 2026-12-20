import { z } from 'zod'
import { updateFieldInput } from '#shared/schemas/fields'
import { updateField } from '../../services/fields'
import { t } from '#shared/i18n'

/** Change a field. Key and type never change; removed options are archived. */
export default defineApi({
  can: 'fields.manage',
  params: z.object({ id: z.string() }),
  body: updateFieldInput,
  handler: async ({ db, user, params, body }) => ({ field: await updateField(db, user, params.id, body), message: t('fields.messages.saved', { label: body.label }) }),
})
