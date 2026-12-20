# OpenWard API

Generated from `server/api` by `npm run api:docs`. Do not edit by hand.

Every screen in OpenWard uses this API, so anything a nurse or an administrator can do in the app, a script or an agent can do too (MCP tools are built on the same services). Requests and responses are JSON. Input is checked with the same zod schemas the app uses (`shared/schemas`); problems come back as `{ "errors": [{ "field": "fields.protocol", "code": "required_when", "message": "…", "because": "Діагноз: ГЛЛ" }] }` with status 4xx (also for a body that isn't JSON, `bad_json`, and a path that isn't a route, `not_found`; 500 is `server_error`, 429 says when to try again in `Retry-After`). `GET /api/health` gives `api`, the contract's version: within it changes only add.

Sign in with `POST /api/auth/login` (a session cookie; an app sends `X-OpenWard-Client: app` and gets a token for `Authorization: Bearer ows_…`, see [CLIENTS.md](CLIENTS.md)), or send an API key: `Authorization: Bearer ow_…` (Settings › Ключі доступу). AI agents can use the same through MCP: see [MCP.md](MCP.md).

## Відділення: палати, ліжка, план

| Method | Path | Permission | Input | What it does |
|---|---|---|---|---|
| POST | `/api/beds/:id/archive` | settings.manage | body: `archiveInput` | Remove a bed from the board and plan (or bring it back). Its history stays. |
| POST | `/api/beds/:id/in-use` | patients.move | body: `bedUseInput` | Close a bed for a while or open it again: a day-to-day step for whoever moves patients. |
| GET | `/api/beds/free` | patients.move | — | Beds a patient can be put in now. |
| POST | `/api/rooms` | settings.manage | body: `createRoomInput` | Add a room with its beds. |
| PATCH | `/api/rooms/:id` | settings.manage | body: `roomPatch` | Rename a room or change its kind: send only what changes. |
| POST | `/api/rooms/:id/archive` | settings.manage | body: `archiveInput` | Remove a room and its beds from the board and plan (or bring them back). History stays. |
| POST | `/api/rooms/:id/beds` | settings.manage | body: `addBedsInput` | Add beds to a room, numbered after the last one. |
| POST | `/api/rooms/order` | settings.manage | body: `orderInput` | Change the order of rooms. |
| GET | `/api/ward` | settings.manage | — | The ward: rooms, beds and the floor plan, archived ones included. |
| PATCH | `/api/ward` | settings.manage | body: `wardPatch` | Change the ward's name and the hospital's (printed on the journal): send only what changes; `hospital: null` clears it. |
| GET | `/api/ward/info` | будь-хто, хто ввійшов | — | The ward's and hospital's names, for printed headers. Anyone signed in. |
| PUT | `/api/ward/layout` | settings.manage | body: `layoutInput` | Save the floor plan: floor size, room shapes with doors and windows, bed places. Overlapping rooms or beds are refused. |
| GET | `/api/ward/layout-suggestion` | settings.manage | — | A first layout (rooms along a corridor) for the current rooms and beds. Not saved. |

## Пацієнти і перебування

| Method | Path | Permission | Input | What it does |
|---|---|---|---|---|
| POST | `/api/admissions` | patients.move | body: `admitInput` | Admit a patient to a free bed. A known history number re-admits that patient. |
| PATCH | `/api/admissions/:id` | patients.edit | body: `updateStayInput` | Save some of a stay's fields (checked against the clinic's field definitions). |
| POST | `/api/admissions/:id/status` | patients.move | body: `changeStatusInput` | Move a stay to a next status; one that ends the stay discharges the patient. |
| POST | `/api/admissions/:id/transfer` | patients.move | body: `transferInput` | Move a stay to another free bed. |
| GET | `/api/admissions/:id/transfer-options` | patients.move | — | Where a stay can be moved: free beds, and beds whose patient it can change places with. |
| GET | `/api/history-numbers/:number` | patients.move | — | Used while admitting: is this history number already on file, and is that patient on the ward? |
| GET | `/api/patients` | patients.view | query: `patientsQuery` | Patients on the ward, discharged, or all (?status=in|out|all), with their list fields. |
| GET | `/api/patients/:id` | patients.view | — | One patient: details, fields, current or last stay, its history, doses and changes. |
| PATCH | `/api/patients/:id` | patients.edit | body: `updatePatientInput` | Save some of a patient's details and fields. |
| GET | `/api/patients/find` | patients.view | query: `findPatientsQuery` | The patients a name (in any case, either order), history number or bed may mean (?q=…), best first, with their stay. |

## Списання і журнал

| Method | Path | Permission | Input | What it does |
|---|---|---|---|---|
| POST | `/api/administrations` | administrations.write | body: `writeOffInput` | Write off a drug for a patient on a bed, signed with a PIN. Lowers the stock. |
| POST | `/api/administrations/:id/correct` | administrations.write | body: `correctInput` | Correct a journal line: the right quantity and a reason, signed with a PIN. The original stays. |
| GET | `/api/administrations/options` | administrations.write | query: `writeOffOptionsQuery` | Drugs to offer in the write-off for a stay (?admissionId=…): every active drug with stock, recent ones first. |
| GET | `/api/journal` | journal.view | query: `journalQuery` | The write-off journal for one day (?date=YYYY-MM-DD), each correction under the line it corrects, with whether the reader may correct each line. |

## Склад і препарати

| Method | Path | Permission | Input | What it does |
|---|---|---|---|---|
| POST | `/api/drugs` | drugs.manage | body: `drugInput` | Add a drug. |
| GET | `/api/drugs/:id` | stock.view | query: `drugQuery` | One drug: stock, batches on the shelf, the month's movements (?month=YYYY-MM). |
| PATCH | `/api/drugs/:id` | drugs.manage | body: `drugPatch` | Change a drug (name, unit, minimum, the clinic's drug fields): send only what changes. |
| POST | `/api/drugs/:id/archive` | drugs.manage | body: `archiveInput` | Take a drug off the list (archived: true) or bring it back. Refused while any is on the shelf. |
| GET | `/api/drugs/match` | stock.view | query: `drugMatchQuery` | The ward's drugs a typed or dictated name may mean (?name=…&detail=…), best first: same, other_strength or similar. |
| GET | `/api/stock` | stock.view | — | Every active drug with stock, minimum, week's use, days left and nearest expiry. |
| POST | `/api/stock/deliveries` | stock.receive | body: `deliveryInput` | Receive a delivery note: one document and source, its lines (one or many). Signed with the receiver's PIN, or by the key that sends it. |
| POST | `/api/stock/opening` | drugs.manage | body: `openingInput` | Record what is on the shelf when the ward starts, batch by batch; only for a drug with no history yet. |
| POST | `/api/stock/recount` | stock.recount | body: `recountInput` | A count of the shelf: each drug's counted amount and why it differs (requireChange refuses one that matches the books). Signed with a PIN, or by the key that sends it. |

## Звіти

| Method | Path | Permission | Input | What it does |
|---|---|---|---|---|
| GET | `/api/reports` | reports.run | query: `reportsQuery` | Built-in and saved reports (?archived=true: the archived ones, to restore). |
| POST | `/api/reports` | reports.run | body: `saveReportInput` | Save a report definition. |
| PATCH | `/api/reports/:id` | reports.run | body: `reportPatch` | Change a saved report: send only what changes (its name, or parts of its definition). Built-in reports don't change. |
| POST | `/api/reports/:id/archive` | reports.run | body: `archiveInput` | Take a saved report off the list ({ archived: true }) or bring it back (false). |
| GET | `/api/reports/catalog` | reports.run | — | What reports can show: each source with its columns, including the clinic's fields. |
| POST | `/api/reports/excel` | reports.run | body: `runReportInput` | The same report as an Excel file, its name (the report's and the period) in Content-Disposition. |
| POST | `/api/reports/run` | reports.run | body: `runReportInput` | Run a report for a period: rows, totals and a summary. |

## Поля, статуси, шаблони

| Method | Path | Permission | Input | What it does |
|---|---|---|---|---|
| GET | `/api/fields` | будь-хто, хто ввійшов | query: `fieldsQuery` | Every field definition (`?object=` for one object's), for forms and pages. Anyone signed in may read them. |
| POST | `/api/fields` | fields.manage | body: `createFieldInput` | Add a custom field to patients, stays or drugs. |
| DELETE | `/api/fields/:id` | config.delete | query: `deleteQuery` | Permanent deletion: administrators only, archived fields only, the name typed (`?confirm=`) when values exist. |
| PATCH | `/api/fields/:id` | fields.manage | body: `fieldPatch` | Change a field: send only what changes. Key and type never change; options left out of a new list are archived. |
| POST | `/api/fields/:id/archive` | fields.manage | body: `archiveInput` | Archive a field (values are kept) or bring it back. |
| GET | `/api/fields/:id/usage` | fields.manage | — | How many records hold a value for a field, and what depends on it. |
| POST | `/api/fields/order` | fields.manage | body: `fieldOrderInput` | Change the order of one object's fields. |
| GET | `/api/statuses` | будь-хто, хто ввійшов | — | Every stay status with the statuses allowed after it. |
| POST | `/api/statuses` | fields.manage | body: `statusInput` | Add a stay status. |
| DELETE | `/api/statuses/:id` | config.delete | — | Permanent deletion: administrators only, archived statuses that no stay ever had. |
| PATCH | `/api/statuses/:id` | fields.manage | body: `statusPatch` | Change a stay status (words, colour, bed look, next steps): send only what changes. |
| POST | `/api/statuses/:id/archive` | fields.manage | body: `archiveInput` | Archive a stay status or bring it back. |
| GET | `/api/statuses/:id/usage` | fields.manage | — | How many stays had a status, how many have it now, and which statuses lead to it. |
| POST | `/api/statuses/order` | fields.manage | body: `orderInput` | Set the order of the stay statuses by their ids. |
| GET | `/api/templates` | без входу | query: `templatesQuery` | Clinic templates that can be applied; `?full=true` brings each one's fields and statuses. |
| GET | `/api/templates/:key` | будь-хто, хто ввійшов | — | One clinic template in full: every field (type, options, required, conditions) and status it brings. |
| POST | `/api/templates/apply` | fields.manage | body: `applyTemplateInput` | Apply a clinic template: adds the fields and statuses that are missing; with dryRun, only says what it would add. |

## Облікові записи і вхід

| Method | Path | Permission | Input | What it does |
|---|---|---|---|---|
| PATCH | `/api/account` | будь-хто, хто ввійшов | body: `profilePatch` | Change your own name (surname, first name, patronymic; send only what changes) as it shows on beds, signatures and the journal. |
| DELETE | `/api/account/avatar` | будь-хто, хто ввійшов | — | Remove your photo; your initials show instead. |
| PUT | `/api/account/avatar` | будь-хто, хто ввійшов | body: `avatarInput` | Set your photo: a data URL (WebP, PNG or JPEG) of at most 200 KB, already cropped square; it is shown as a circle. |
| GET | `/api/account/sessions` | будь-хто, хто ввійшов | — | Where you are signed in: your open sessions in browsers and apps, the most recent first, this one marked `current`. |
| DELETE | `/api/account/sessions/:id` | будь-хто, хто ввійшов | — | Sign one of your devices out (a lost phone, a browser left signed in). |
| GET | `/api/accounts` | будь-хто, хто ввійшов | — | The ward's people (needs settings.manage or accounts.manage): names, logins, roles, whether they can sign in yet; with accounts.manage in the app also extra permissions, a password waiting to be changed and the last time seen. No passwords or PINs. |
| POST | `/api/accounts` | будь-хто, хто ввійшов | body: `addStaffInput` | Add people, one or many (needs settings.manage or accounts.manage). With accounts.manage in the app each gets a temporary password, shown once, and administrators may be added; otherwise, and always through a key, people come without passwords. Names already on staff are skipped. |
| PATCH | `/api/accounts/:id` | accounts.manage | body: `updateAccountInput` | Change a person's role, extra permissions, or turn the account off or on. |
| GET | `/api/accounts/:id/avatar` | будь-хто, хто ввійшов | — | A person's photo (image bytes). Its address carries a version, so it is cached until it changes. |
| POST | `/api/accounts/:id/reset-password` | accounts.manage | — | Give a person a temporary password; they choose a new one at next sign-in. |
| POST | `/api/auth/first-login` | будь-хто, хто ввійшов | body: `firstLoginInput` | First sign-in with a temporary password: set a new password and a PIN. |
| POST | `/api/auth/lock` | будь-хто, хто ввійшов | — | Lock this session now (the shared station left idle); a PIN opens it again (`POST /api/auth/switch`). |
| POST | `/api/auth/login` | без входу | body: `loginInput` | Sign in with login and password: a session cookie, or with `X-OpenWard-Client: app` the session's `token` and `expiresAt` in the reply. |
| POST | `/api/auth/logout` | без входу | — | Sign out of this browser or app: its session ends. |
| GET | `/api/auth/me` | без входу | — | Who is signed in, with their permissions, the ward's lock time and PIN length, and the language to show. |
| POST | `/api/auth/pin` | будь-хто, хто ввійшов | body: `changePinInput` | Set one's first PIN, or change it: `currentPin` is required once there is one (wrong ones count like any PIN). |
| GET | `/api/auth/station-users` | будь-хто, хто ввійшов | — | Older name of `GET /api/station/people`, kept for pages opened before an update. |
| POST | `/api/auth/switch` | будь-хто, хто ввійшов | body: `switchInput` | Hand this signed-in device to another person, or unlock it: a PIN starts a new session (a cookie, or `token` for an app), the old one ends. |
| GET | `/api/invites` | accounts.manage | — | Invite links that are still open. |
| POST | `/api/invites` | accounts.manage | body: `createInviteInput` | Make an invite link for a role; the link is in the reply once and never again. |
| POST | `/api/invites/:id/revoke` | accounts.manage | — | Cancel an invite link. |
| POST | `/api/invites/accept` | без входу | body: `acceptInviteInput` | Create an account from an invite link. |
| GET | `/api/invites/check` | без входу | query: `z` | What an invite link is for, before someone fills it in. |
| POST | `/api/setup` | без входу | body: `setupInput` | Creates the first administrator on a fresh install and signs them in (`token` for an app); refused afterwards. |
| GET | `/api/station` | без входу | — | Is this device a station (its cookie or `X-OpenWard-Station`)? Its name if so; asked before anyone signs in. |
| GET | `/api/station/people` | без входу | — | The people who can sign in or switch with a PIN (names, roles, PIN lengths): at a station before sign-in, or for anyone signed in (also while locked). |
| POST | `/api/station/sign-in` | без входу | body: `switchInput` | Sign in at a station with a PIN, no password (a cookie, or `token` for an app). Wrong PINs count towards the same lock as switching user. |
| GET | `/api/stations` | settings.manage | — | The ward's station computers: name, who added it, when it was last used, revoked or not, and which one this is. |
| POST | `/api/stations` | settings.manage | body: `registerStationInput` | Make the device that sends this a station: it opens to "Хто працює?" and people sign in with their PIN. An app gets the station's `token` (send it as `X-OpenWard-Station`). |
| POST | `/api/stations/:id/revoke` | settings.manage | — | Revoke a station: its computer signs in with a password again. |

## Інше

| Method | Path | Permission | Input | What it does |
|---|---|---|---|---|
| GET | `/api/audit` | settings.manage | query: `auditQuery` | One day of the Журнал дій: who did what and when, in words, newest first; filter by person or kind. |
| GET | `/api/backups` | settings.manage | — | Backup state: where copies go, when the copy last caught up, the database's size and counts. |
| POST | `/api/backups/check` | settings.manage | — | Restore the backup into a temporary file and check it is whole and up to date. The live data is not touched. |
| GET | `/api/board` | beds.view | — | The bed board: every room and bed with its patient, stay status and place on the plan. |
| GET | `/api/drafts` | journal.view | query: `draftsQuery` | Write-offs waiting to be signed, oldest dose first (?mine=true: the signed-in nurse's and those naming nobody). |
| POST | `/api/drafts` | administrations.prepare | body: `prepareInput` | Write down doses already given, for the nurse who gave them to sign in «На підпис». |
| POST | `/api/drafts/discard` | administrations.prepare | body: `discardDraftsInput` | Discard prepared write-offs: nothing reaches the journal. |
| POST | `/api/drafts/sign` | administrations.write | body: `signDraftsInput` | Sign prepared write-offs with the nurse's PIN: they become journal lines in their name. |
| GET | `/api/drafts/signers` | administrations.prepare | — | The people who can sign write-offs: whom a prepared write-off may name as the nurse who gave it. |
| GET | `/api/events` | будь-хто, хто ввійшов | — | Live updates (Server-Sent Events): `change` with the kind of record and the action, whenever anyone changes something. |
| GET | `/api/health` | без входу | — | Is the server up and is the database readable: the running version and the database's last migration. |
| GET | `/api/keys` | settings.manage | — | API keys: who owns each, what it may do, whether it may see patients' data, when it was last used. |
| POST | `/api/keys` | settings.manage | body: `createKeyInput` | Make an API key for a script or an MCP client. The key is shown once, in this response. |
| POST | `/api/keys/:id/revoke` | settings.manage | — | Revoke an API key; it stops working at once. |
| GET | `/api/permissions` | будь-хто, хто ввійшов | — | Every role with its permissions and the extras it can be given, and every permission: whether it marks patient data, comes only with a role, or is kept from keys. Words in the reader's language. |
| GET | `/api/preferences` | будь-хто, хто ввійшов | — | Your own language, if you chose one (`preference`), the ward's default, and the one you read now. |
| PUT | `/api/preferences` | будь-хто, хто ввійшов | body: `preferencesInput` | Choose your own interface language (`uk` or `en`), or `null` to follow the ward's default. |
| GET | `/api/settings/localization` | settings.manage | — | The ward's default language: for everyone who hasn't chosen their own, and on the sign-in page. |
| PUT | `/api/settings/localization` | settings.manage | body: `localizationInput` | Set the ward's default language (`uk` or `en`). People who chose their own keep it. |
| GET | `/api/settings/security` | settings.manage | — | The lock time and PIN length, and how many people still have a PIN of the other length. |
| PUT | `/api/settings/security` | settings.manage | body: `securityInput` | Set how long the station may stay idle before it locks (0: never) and how many digits new PINs have. |
