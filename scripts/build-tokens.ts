/**
 * Turns the design system's tokens.json into CSS variables for the app.
 * Run `npm run tokens` after changing design-system/project/tokens.json; the output is committed.
 */
import { readFileSync, writeFileSync } from 'node:fs'

interface Token { name: string; value: string | Record<string, string> }
interface Tokens { color: { themes: { id: string }[]; tokens: Token[] }; shadow?: { tokens: Token[] } }

const tokens = JSON.parse(readFileSync('design-system/project/tokens.json', 'utf8')) as Tokens
const themes = tokens.color.themes.map((t) => t.id)
const first = themes[0] ?? 'day'
const all = [...tokens.color.tokens, ...(tokens.shadow?.tokens ?? [])]

const resolve = (value: string) => value.replace(/^\{(.+)\}$/, 'var(--$1)')
const valueFor = (token: Token, theme: string) =>
  typeof token.value === 'string' ? (theme === first ? token.value : undefined) : token.value[theme]

const blocks = themes.map((theme) => {
  const selector = theme === first ? `:root, [data-theme="${theme}"]` : `[data-theme="${theme}"]`
  const lines = all.flatMap((token) => {
    const value = valueFor(token, theme)
    return value === undefined ? [] : [`  --${token.name}: ${resolve(value)};`]
  })
  return `${selector} {\n  color-scheme: ${theme === first ? 'light' : 'dark'};\n${lines.join('\n')}\n}`
})

writeFileSync('app/assets/css/tokens.css', `/* Generated from design-system/project/tokens.json by \`npm run tokens\`. Do not edit. */\n${blocks.join('\n\n')}\n`)
console.info(`tokens.css: ${all.length} tokens, themes ${themes.join(', ')}`)
