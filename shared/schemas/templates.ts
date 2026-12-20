import { z } from 'zod'

/** Apply a clinic template by its key; `dryRun` only says what it would add and change. */
export const applyTemplateInput = z.object({ template: z.string().min(1), dryRun: z.boolean().optional() })

/** The templates on offer: `full` brings every field and status of each, not only its name and description. A query string's "true" counts too. */
export const templatesQuery = z.object({ full: z.union([z.boolean(), z.stringbool()]).default(false) })
