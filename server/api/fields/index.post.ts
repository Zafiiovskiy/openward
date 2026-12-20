import { createFieldInput } from '#shared/schemas/fields'
import { createField } from '../../services/fields'
import { t } from '#shared/i18n'

/** Add a custom field to patients, stays or drugs. */
export default defineApi({
  can: 'fields.manage',
  body: createFieldInput,
  handler: async ({ db, user, body }) => ({ field: await createField(db, user, body), message: t('fields.messages.added', { label: body.label }) }),
})
