import { beforeEach, describe, expect, it } from 'vitest'
import { avatarInput, joinName, nameParts, profileInput } from '#shared/schemas/account'
import type { Db } from '../server/db/client'
import { DEMO_PASSWORD, seedDemo } from '../server/db/seed'
import { listAccounts } from '../server/services/accounts'
import { login, stationUsers } from '../server/services/auth'
import { avatarsFor, getAvatar, removeAvatar, setAvatar, updateProfile } from '../server/services/profile'
import { clampCrop, coverScale } from '../app/utils/avatar'
import { freshDb } from './helpers'

/** A 1×1 WebP, as a browser's canvas would write it. */
const WEBP = 'data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA=='

describe('Own account', () => {
  let db: Db
  let nurse: Awaited<ReturnType<typeof login>>['user']
  beforeEach(async () => {
    db = await freshDb()
    await seedDemo(db)
    nurse = (await login(db, { login: 'petrenko.o', password: DEMO_PASSWORD }, null)).user
  })

  it('changes a person’s own name from its parts, and records it', async () => {
    expect(nameParts('Петренко Олена Василівна')).toEqual({ lastName: 'Петренко', firstName: 'Олена', patronymic: 'Василівна' })
    expect(joinName({ lastName: 'Коваленко-Шевчук', firstName: 'Олена', patronymic: '' })).toBe('Коваленко-Шевчук Олена')
    expect(profileInput.safeParse({ lastName: 'Ван Дейк', firstName: 'Олена' }).success).toBe(false)
    expect(profileInput.safeParse({ lastName: '', firstName: 'Олена' }).success).toBe(false)

    const result = await updateProfile(db, nurse, { lastName: 'Петренко-Мороз', firstName: 'Олена', patronymic: 'Василівна' })
    expect(result.name).toBe('Петренко-Мороз Олена Василівна')
    expect((await db.selectFrom('users').select('name').where('id', '=', nurse.id as never).executeTakeFirstOrThrow()).name).toBe('Петренко-Мороз Олена Василівна')
    expect(await db.selectFrom('audit_log').select('action').where('action', '=', 'profile').execute()).toHaveLength(1)
  })

  it('keeps a small photo, shows it wherever the person appears, and removes it', async () => {
    const { avatar } = await setAvatar(db, nurse, WEBP)
    expect(avatar).toMatch(new RegExp(`^/api/accounts/${nurse.id}/avatar\\?v=`))
    expect((await getAvatar(db, nurse.id)).mime).toBe('image/webp')
    expect((await avatarsFor(db, [nurse.id])).get(nurse.id)).toBe(avatar)
    expect((await stationUsers(db)).find((p) => p.id === nurse.id)?.avatar).toBe(avatar)
    expect((await listAccounts(db)).find((p) => p.id === nurse.id)?.avatar).toBe(avatar)

    await removeAvatar(db, nurse)
    await expect(getAvatar(db, nurse.id)).rejects.toMatchObject({ code: 'not_found' })
    expect((await stationUsers(db)).find((p) => p.id === nurse.id)?.avatar).toBeNull()
  })

  it('refuses anything that is not a small picture', async () => {
    expect(avatarInput.safeParse({ image: 'data:image/svg+xml;base64,PHN2Zz4=' }).success).toBe(false)
    expect(avatarInput.safeParse({ image: `data:image/webp;base64,${'A'.repeat(300_000)}` }).success).toBe(false)
    await expect(setAvatar(db, nurse, `data:image/png;base64,${Buffer.from('<html>not a png</html>').toString('base64')}`)).rejects.toMatchObject({ code: 'not_an_image' })
  })

  it('crops so the circle is always covered', () => {
    expect(coverScale(4000, 3000, 280)).toBeCloseTo(280 / 3000)
    // At zoom 1 a landscape photo can slide sideways but not up or down.
    const slid = clampCrop({ zoom: 1, x: 999, y: 999 }, 4000, 3000, 280)
    expect(slid.x).toBeCloseTo((4000 * 280 / 3000 - 280) / 2)
    expect(Math.abs(slid.y)).toBe(0)
    expect(clampCrop({ zoom: 2, x: -999, y: 0 }, 1000, 1000, 280).x).toBe(-140)
  })
})
