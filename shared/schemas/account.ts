import { z } from 'zod'
import { msg } from '../zod'
import { NAME_MAX } from './common'
import { patchOf } from './patch'

/** One word of a name: "Коваленко", "Коваленко-Шевчук". Spaces separate surname, first name and patronymic. */
const namePart = z.string().trim().min(1, msg('account.validation.required')).max(NAME_MAX, msg('account.validation.tooLong')).regex(/^\S+$/, msg('account.validation.oneWord'))

/** Your own name as it shows on beds, signatures and the journal. */
export const profileInput = z.object({
  lastName: namePart,
  firstName: namePart,
  patronymic: z.string().trim().max(NAME_MAX, msg('account.validation.tooLong')).regex(/^\S*$/, msg('account.validation.oneWord')).default(''),
})
export type ProfileInput = z.output<typeof profileInput>
/** `PATCH /api/account`: only the parts of the name that change. */
export const profilePatch = patchOf(profileInput)
export type ProfilePatch = z.output<typeof profilePatch>

/** Pixels on each side of a stored photo, drawn as a circle. */
export const AVATAR_SIZE = 256
/** A stored photo is never bigger than this; cropped and compressed photos are about a tenth of it. */
export const AVATAR_MAX_BYTES = 200 * 1024
/** The kinds of picture a stored photo may be: the browser makes webp, or png where it can't. */
export const AVATAR_MIME = { webp: 'image/webp', png: 'image/png', jpeg: 'image/jpeg' } as const
export type AvatarMime = (typeof AVATAR_MIME)[keyof typeof AVATAR_MIME]
/** A picture someone may choose to start from, before it is cropped and compressed in the browser. */
export const AVATAR_SOURCE_MAX_BYTES = 30 * 1024 * 1024

/** The cropped photo as a data URL (WebP, or PNG where the browser can't write WebP). */
export const avatarInput = z.object({
  image: z.string()
    .regex(/^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/, msg('account.validation.image'))
    .max(Math.ceil(AVATAR_MAX_BYTES * 4 / 3) + 40, msg('account.validation.imageTooBig')),
})

/** "Петренко Олена Василівна" as its parts, for the form. */
export function nameParts(name: string): ProfileInput {
  const [lastName = '', firstName = '', ...rest] = name.trim().split(/\s+/)
  return { lastName, firstName, patronymic: rest.join(' ') }
}

/** The parts back as one name, without an empty patronymic: "Петренко Олена". */
export const joinName = (p: ProfileInput) => [p.lastName, p.firstName, p.patronymic].filter(Boolean).join(' ')
