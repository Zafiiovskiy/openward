# OpenWard

A bed board and drug write-off journal for one hospital ward.

- **Bed board.** See which beds are taken and by whom, as rooms, a floor plan or a list.
- **Drug write-offs.** Click a bed, pick the drug and the quantity, sign with a PIN. The paper journal's columns, without the rewriting.
- **Ward stock.** What came in, what was given, what is running low, every movement on one ledger.
- **Reports.** The month-end stock report and any report you build from patients, drugs and write-offs.

It runs as **one container on a small server inside the hospital**: patient data never leaves the building. The interface is in Ukrainian.

> **Status:** early development. Not ready for real patient data yet.

## Run it

On a server in the hospital, with Docker:

```bash
git clone https://github.com/Zafiiovskiy/openward.git && cd openward
docker compose up -d --build
```

Open `http://<server>:3000` and create the first administrator. Everything OpenWard stores is in the `data` folder; backups stream to a NAS through Litestream and can be checked in Settings › Резервні копії.

The full guide, from the hardware to backups on a Synology, updating and recovering on a new server, is [docs/INSTALL.md](docs/INSTALL.md).

## Develop

Requires Node 24.

```bash
cp .env.example .env    # NUXT_DEMO=1 fills an empty database with an invented ward
npm install
npm run dev             # http://localhost:3000
npm run check           # types, lint and tests: run before every commit
```

With `NUXT_DEMO=1` the invented ward comes with these sign-ins (never use them on a real install):

| Login | Password | PIN | Role |
|---|---|---|---|
| `admin` | `openward-demo` | 1234 | Адміністратор |
| `petrenko.o` | `openward-demo` | 1234 | Медсестра |
| `humeniuk.t` | `openward-demo` | 2345 | Медсестра |
| `shevchuk.l` | `openward-demo` | 3456 | Старша медсестра |
| `hnatyshyn.r` | `openward-demo` | 4567 | Лікар |

A fresh install without the demo opens a one-time setup screen to create the first administrator.

| Folder | What's in it |
|---|---|
| `app/` | The Vue app: pages, layout, components (`ui/` are the reusable ones) |
| `server/api/` | Thin API routes: validate input, call a service |
| `server/services/` | All business logic, plain TypeScript, tested without a server |
| `server/db/` | Schema types, migrations, demo seed |
| `shared/` | Types and helpers used by both the app and the server |
| `design-system/` | Design tokens, brand book and component references |
| `docs/` | Design decisions |

## Patient data

Never commit real patient data: not in seeds, tests, screenshots or issues. Every name in this repository is invented.

## Licence

MIT. Anyone can use, change and build on OpenWard. See `LICENSE`.

## API

Everything the app does goes through a JSON API, listed in [docs/API.md](docs/API.md) (generated from the code). AI agents connect over MCP at `/mcp` with an API key: see [docs/MCP.md](docs/MCP.md).
