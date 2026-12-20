import { z } from 'zod'
import { msg } from '../zod'
import { NAME_MAX } from './common'

/** Make the browser that sends this a station. */
export const registerStationInput = z.object({
  name: z.string().trim().min(1, msg('station.nameRequired')).max(NAME_MAX, msg('station.nameTooLong')),
})
