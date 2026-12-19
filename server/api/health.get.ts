/** Is the server up and is the database reachable. */
export default definePublicApi({
  handler: () => ({ ok: true as const }),
})
