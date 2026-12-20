import { z } from 'zod'

/**
 * Every change in OpenWard sends only what changes, in the app (PATCH routes) and over MCP alike.
 * `patchOf` turns a record's full schema into that: every key optional, defaults dropped (a
 * missing `required` must not mean false, missing `options` must not mean none). The service
 * then lays the patch over the record as it is and checks the whole (`applyPatch` in
 * server/services/errors.ts), so the rules live in one schema and one place.
 */
export function patchOf<S extends z.ZodObject>(full: S) {
  const shape = Object.fromEntries(Object.entries(full.shape).map(([k, v]) => {
    const inner = v instanceof z.ZodDefault ? (v.unwrap() as z.ZodType) : (v as z.ZodType)
    return [k, inner.optional()]
  })) as { [K in keyof S['shape']]: z.ZodOptional<S['shape'][K] extends z.ZodDefault<infer I extends z.ZodType> ? I : S['shape'][K]> }
  return z.object(shape)
}
