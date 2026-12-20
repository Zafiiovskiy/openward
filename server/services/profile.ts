import { t } from '#shared/i18n'
import type { UserId } from '#shared/ids'
import { AVATAR_MAX_BYTES, AVATAR_MIME, joinName, nameParts, profileInput, type AvatarMime, type ProfilePatch } from '#shared/schemas/account'
import type { Db } from '../db/client'
import { audit, type Actor } from './audit'
import { AppError, applyPatch, notFound } from './errors'
import { renameUser } from './users'

/** A person's own account page: their name and photo (their language is in preferences.ts). */

/**
 * Renames the person themselves: the parts sent are laid over their name as it is, and the whole is checked.
 * @param input the parts that change: surname, first name, patronymic
 * @returns `{ id, name, message }`: the name as stored
 * @throws AppError 422 for a part that isn't one word
 */
export async function updateProfile(db: Db, user: Actor, input: ProfilePatch, now = new Date()) {
  const id = user.id as UserId
  const before = await db.selectFrom('users').select('name').where('id', '=', id).executeTakeFirstOrThrow()
  const parts = applyPatch(profileInput, nameParts(before.name), input)
  const name = joinName(parts)
  await renameUser(db, id, name)
  await audit(db, { userId: user.id, action: 'profile', object: 'user', objectId: user.id, data: { before: nameParts(before.name), after: parts } }, now)
  return { id, name, message: t('account.name.saved') }
}

/** What a picture really is, by its first bytes: only these are ever stored or served. */
function sniff(bytes: Buffer): AvatarMime | null {
  if (bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP') return AVATAR_MIME.webp
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return AVATAR_MIME.png
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return AVATAR_MIME.jpeg
  return null
}

/** Where a photo is served, with its version so browsers keep it until it changes. */
const avatarUrl = (userId: string, updatedAt: string) => `/api/accounts/${userId}/avatar?v=${Date.parse(updatedAt).toString(36)}`

/**
 * Saves the cropped, compressed photo the browser made (`data:image/webp;base64,…`).
 * @throws AppError 422 `image_too_big`, 422 `not_an_image` (WebP, PNG and JPEG only, by their bytes)
 */
export async function setAvatar(db: Db, user: Actor, dataUrl: string, now = new Date()) {
  const bytes = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64')
  if (bytes.length > AVATAR_MAX_BYTES) throw new AppError(422, 'image_too_big', t('account.validation.imageTooBig'), 'image')
  const mime = sniff(bytes)
  if (!mime) throw new AppError(422, 'not_an_image', t('account.validation.image'), 'image')
  const updatedAt = now.toISOString()
  await db.insertInto('user_avatars').values({ user_id: user.id as never, image: bytes, mime, updated_at: updatedAt })
    .onConflict((oc) => oc.column('user_id').doUpdateSet({ image: bytes, mime, updated_at: updatedAt })).execute()
  await audit(db, { userId: user.id, action: 'avatar', object: 'user', objectId: user.id, data: { bytes: bytes.length, mime } }, now)
  return { avatar: avatarUrl(user.id, updatedAt), message: t('account.avatar.saved') }
}

/** Removes the person's own photo; their initials show instead. */
export async function removeAvatar(db: Db, user: Actor, now = new Date()) {
  await db.deleteFrom('user_avatars').where('user_id', '=', user.id as never).execute()
  await audit(db, { userId: user.id, action: 'avatar_remove', object: 'user', objectId: user.id }, now)
  return { avatar: null, message: t('account.avatar.removed') }
}

/**
 * A person's photo as stored, to serve.
 * @throws AppError 404 when they have none
 */
export async function getAvatar(db: Db, userId: string) {
  const row = await db.selectFrom('user_avatars').select(['image', 'mime']).where('user_id', '=', userId as never).executeTakeFirst()
  if (!row) throw notFound(t('account.nouns.avatar'))
  return row
}

/** Photo addresses for these people, in one query; people without a photo aren't in the map. */
export async function avatarsFor(db: Db, userIds: string[]): Promise<Map<string, string>> {
  if (!userIds.length) return new Map()
  const rows = await db.selectFrom('user_avatars').select(['user_id', 'updated_at']).where('user_id', 'in', userIds as never[]).execute()
  return new Map(rows.map((r) => [r.user_id as string, avatarUrl(r.user_id, r.updated_at)]))
}
