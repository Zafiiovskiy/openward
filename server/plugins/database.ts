import { migrate } from '../db/client'
import { isEmpty, seedDemo } from '../db/seed'
import { seedClinicDemo } from '../db/seed-clinic'

export default defineNitroPlugin(async () => {
  const db = useDb()
  await migrate(db)
  const config = useRuntimeConfig()
  if (config.demo === 'clinic' && await isEmpty(db)) {
    if (!config.demoPassword || !config.demoAdminPassword) throw new Error('[openward] NUXT_DEMO=clinic needs NUXT_DEMO_PASSWORD and NUXT_DEMO_ADMIN_PASSWORD.')
    await seedClinicDemo(db, { people: config.demoPassword, admin: config.demoAdminPassword })
    console.info('[openward] Filled an empty database with the clinic demo.')
  } else if (config.demo && config.demo !== 'clinic' && await isEmpty(db)) {
    await seedDemo(db)
    console.info('[openward] Filled an empty database with the invented demo ward.')
  }
})
