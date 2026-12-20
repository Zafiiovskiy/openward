import { z } from 'zod'
import { msg } from '../zod'

/** Make the browser that sends this a station. */
export const registerStationInput = z.object({
  name: z.string().trim().min(1, msg('station.nameRequired')).max(60, msg('station.nameTooLong')),
})
