import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto'

/**
 * Passwords and PINs are stored as scrypt hashes from Node's own crypto: no native
 * dependency to build. Format: scrypt$N$r$p$salt$key (base64url).
 */
const N = 16384
const R = 8
const P = 1
const KEY_LENGTH = 32

function derive(secret: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(secret.normalize('NFKC'), salt, KEY_LENGTH, { N: n, r, p, maxmem: 64 * 1024 * 1024 }, (error, key) => (error ? reject(error) : resolve(key)))
  })
}

export async function hashSecret(secret: string): Promise<string> {
  const salt = randomBytes(16)
  const key = await derive(secret, salt, N, R, P)
  return ['scrypt', N, R, P, salt.toString('base64url'), key.toString('base64url')].join('$')
}

export async function verifySecret(secret: string, stored: string | null): Promise<boolean> {
  if (!stored) return false
  const [scheme, n, r, p, salt, key] = stored.split('$')
  if (scheme !== 'scrypt' || !n || !r || !p || !salt || !key) return false
  const expected = Buffer.from(key, 'base64url')
  const actual = await derive(secret, Buffer.from(salt, 'base64url'), Number(n), Number(r), Number(p))
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')

/** URL-safe random token for session cookies and invite links. */
export const randomToken = (bytes = 24) => randomBytes(bytes).toString('base64url')

const WORDS = ['lypa', 'sosna', 'kalyna', 'verba', 'dub', 'klen', 'buk', 'yasen', 'grab', 'vyshnia', 'yablunia', 'bereza', 'topolia', 'riabyna', 'liska', 'zirka', 'khmara', 'richka', 'pole', 'gora']

/** Easy to read aloud and type once: "lypa-sosna-42". Changed at first login. */
export function temporaryPassword(): string {
  const word = () => WORDS[randomInt(WORDS.length)] ?? 'lypa'
  return `${word()}-${word()}-${randomInt(10, 100)}`
}
