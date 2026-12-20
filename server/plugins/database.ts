import { migrate } from '../db/client'
import { isEmpty, seedDemo } from '../db/seed'
import { seedClinicDemo } from '../db/seed-clinic'

export default defineNitroPlugin(async () => {
  const db = useDb()
  const config = useRuntimeConfig()
  // The updater's trial run: upgrade a copy of the database, say whether it worked, and stop.
  if (config.migrateOnly) {
    try {
      const { newer } = await migrate(db)
      console.info(newer.length ? `[openward] The database is newer than this version (${newer.join(', ')}); left as it is.` : '[openward] The database is up to date.')
      process.exit(0)
    } catch (error) {
      console.error('[openward] The database could not be upgraded:', error)
      process.exit(1)
    }
  }
  const { newer } = await migrate(db)
  if (newer.length) console.warn(`[openward] The database is newer than this version (${newer.join(', ')}): running on it as it is, after a rollback.`)
  if (config.demo === 'clinic' && await isEmpty(db)) {
    if (!config.demoPassword || !config.demoAdminPassword) throw new Error('[openward] NUXT_DEMO=clinic needs NUXT_DEMO_PASSWORD and NUXT_DEMO_ADMIN_PASSWORD.')
    await seedClinicDemo(db, { people: config.demoPassword, admin: config.demoAdminPassword }, new Date(), config.demoHeadOfWard || undefined)
    console.info('[openward] Filled an empty database with the clinic demo.')
  } else if (config.demo && config.demo !== 'clinic' && await isEmpty(db)) {
    await seedDemo(db)
    console.info('[openward] Filled an empty database with the invented demo ward.')
  }
})
