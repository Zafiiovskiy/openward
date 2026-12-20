import { beforeEach, describe, expect, it } from 'vitest'
import { avatarInput, joinName, nameParts, profileInput } from '#shared/schemas/account'
import type { Db } from '../server/db/client'
import { DEMO_PASSWORD, seedDemo } from '../server/db/seed'
import { login } from '../server/services/auth'
import { setAvatar, updateProfile } from '../server/services/profile'
import { freshDb } from './helpers'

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

    expect((await updateProfile(db, nurse, { patronymic: '' })).name).toBe('Петренко-Мороз Олена')
    await expect(updateProfile(db, nurse, { firstName: 'Олена Марія' })).rejects.toMatchObject({ code: 'invalid_input' })
  })

  it('refuses anything that is not a small picture', async () => {
    expect(avatarInput.safeParse({ image: 'data:image/svg+xml;base64,PHN2Zz4=' }).success).toBe(false)
    expect(avatarInput.safeParse({ image: `data:image/webp;base64,${'A'.repeat(300_000)}` }).success).toBe(false)
    await expect(setAvatar(db, nurse, `data:image/png;base64,${Buffer.from('<html>not a png</html>').toString('base64')}`)).rejects.toMatchObject({ code: 'not_an_image' })
  })
})
