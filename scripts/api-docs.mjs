// Writes docs/API.md from the route files in server/api, so the reference never drifts from the code.
// Run: npm run api:docs (a test fails when the file is out of date).
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const ROOT = new URL('..', import.meta.url).pathname
const API = join(ROOT, 'server/api')

const walk = (dir) => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p] })

export function routes() {
  return walk(API).filter((f) => f.endsWith('.ts')).map((file) => {
    const rel = relative(API, file).replace(/\.ts$/, '')
    const m = rel.match(/^(.*)\.(get|post|put|patch|delete)$/)
    const [path, method] = m ? [m[1], m[2]] : [rel, 'any']
    const url = '/api/' + path.replace(/(^|\/)index$/, '').replace(/\[([^\]]+)\]/g, ':$1')
    const src = readFileSync(file, 'utf8')
    const can = src.match(/can:\s*'([^']+)'/)?.[1] ?? (src.includes('definePublicApi') ? 'без входу' : 'будь-хто, хто ввійшов')
    const body = src.match(/body:\s*([A-Za-z]+)/)?.[1]
    const query = src.match(/query:\s*([A-Za-z]+)/)?.[1]
    const doc = src.match(/\/\*\*\s*([\s\S]*?)\*\//)?.[1].replace(/\s*\*\s?/g, ' ').trim()
    return { method: method.toUpperCase(), url: url.replace(/\/$/, '') || '/api', can, body, query, doc }
  }).sort((a, b) => a.url.localeCompare(b.url) || a.method.localeCompare(b.method))
}

const GROUPS = [
  ['Відділення: палати, ліжка, план', /^\/api\/(ward|rooms|beds)/],
  ['Пацієнти і перебування', /^\/api\/(patients|admissions|history-numbers)/],
  ['Списання і журнал', /^\/api\/(administrations|journal)/],
  ['Склад і препарати', /^\/api\/(stock|drugs)/],
  ['Звіти', /^\/api\/reports/],
  ['Поля, статуси, шаблони', /^\/api\/(fields|statuses|templates)/],
  ['Облікові записи і вхід', /^\/api\/(auth|account|accounts|invites|setup|station|stations)\b/],
  ['Інше', /./],
]

export function render() {
  const all = routes()
  const used = new Set()
  const lines = [
    '# OpenWard API',
    '',
    'Generated from `server/api` by `npm run api:docs`. Do not edit by hand.',
    '',
    'Every screen in OpenWard uses this API, so anything a nurse or an administrator can do in the app, a script or an agent can do too (MCP tools are built on the same services). Requests and responses are JSON. Input is checked with the same zod schemas the app uses (`shared/schemas`); problems come back as `{ "errors": [{ "field": "fields.protocol", "code": "required_when", "message": "…", "because": "Діагноз: ГЛЛ" }] }` with status 4xx (also for a body that isn\'t JSON, `bad_json`, and a path that isn\'t a route, `not_found`; 500 is `server_error`, 429 says when to try again in `Retry-After`). `GET /api/health` gives `api`, the contract\'s version: within it changes only add.',
    '',
    'Sign in with `POST /api/auth/login` (a session cookie; an app sends `X-OpenWard-Client: app` and gets a token for `Authorization: Bearer ows_…`, see [CLIENTS.md](CLIENTS.md)), or send an API key: `Authorization: Bearer ow_…` (Settings › Ключі доступу). AI agents can use the same through MCP: see [MCP.md](MCP.md).',
    '',
  ]
  for (const [title, re] of GROUPS) {
    const rows = all.filter((r) => !used.has(r) && re.test(r.url))
    if (!rows.length) continue
    rows.forEach((r) => used.add(r))
    lines.push(`## ${title}`, '', '| Method | Path | Permission | Input | What it does |', '|---|---|---|---|---|')
    for (const r of rows) lines.push(`| ${r.method} | \`${r.url}\` | ${r.can} | ${[r.body && `body: \`${r.body}\``, r.query && `query: \`${r.query}\``].filter(Boolean).join(', ') || '—'} | ${r.doc ?? ''} |`)
    lines.push('')
  }
  return lines.join('\n')
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  writeFileSync(join(ROOT, 'docs/API.md'), render())
  console.log('docs/API.md written')
}
