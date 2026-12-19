import { migrate } from '../db/client'
import { isEmpty, seedDemo } from '../db/seed'

export default defineNitroPlugin(async () => {
  const db = useDb()
  await migrate(db)
  if (useRuntimeConfig().demo && await isEmpty(db)) {
    await seedDemo(db)
    console.info('[openward] Filled an empty database with the invented demo ward.')
  }
})
