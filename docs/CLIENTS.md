# Mobile and other clients

The web app is one client of OpenWard's REST API ([API.md](API.md)); a native app (a phone or a shared ward tablet on the hospital Wi-Fi) is another. It uses the same routes, the same checks and the same replies. Nothing is looser for an app: the same idle lock, the same PIN limits, the same permissions.

## Signing in

Send `X-OpenWard-Client: app` with every request. Then signing in answers with the session in the body instead of a cookie:

```http
POST /api/auth/login
X-OpenWard-Client: app
Content-Type: application/json

{ "login": "petrenko.o", "password": "…" }
```

```json
{ "user": { "id": "user_…", "name": "…", "permissions": ["…"], "pinLength": 4, … }, "token": "ows_…", "expiresAt": "2026-12-21T07:52:00.000Z" }
```

From then on send `Authorization: Bearer ows_…`. Session tokens start with `ows_`; API keys (for scripts and agents) start with `ow_`. Anything else after `Bearer` is refused.

The same goes for every route that starts a session: `POST /api/auth/switch` (another person by PIN, or unlocking), `POST /api/station/sign-in`, `POST /api/invites/accept`, `POST /api/setup`. Switching and station sign-in end the session they replace.

- **Expiry.** A session ends after 12 hours without a request; every request moves `expiresAt` on. A request with an ended session gets 401 `unauthorized`: sign in again.
- **Idle lock.** When the ward's lock time passes without a request (Settings › Безпека), the session locks: every route for someone signed in answers 401 `locked`, except `GET /api/station/people` and `POST /api/auth/switch` (and the open ones: `GET /api/auth/me`, `POST /api/auth/logout`). Show the people, ask for a PIN, send the switch; it answers with a new token. `POST /api/auth/lock` locks at once.
- **Who is signed in.** `GET /api/auth/me`: the person, the ward's lock time and PIN length, the language.
- **Devices.** `GET /api/account/sessions` lists the person's sessions (`client`: `web` or `app`); `DELETE /api/account/sessions/:id` ends one (a lost phone). `POST /api/auth/logout` ends this one.
- **Storage.** Keep the token in the platform's secure storage (Keychain, Android Keystore). **Never store a PIN on the device**, not even to "remember" it: a PIN is a signature.

## A shared ward tablet

A tablet can be a station, like a ward PC (Settings › Пости): people pick themselves and type their PIN, no password. An administrator signed in on the tablet sends `POST /api/stations` with `X-OpenWard-Client: app`; the reply's `token` is the station key. Keep it in secure storage and send it as `X-OpenWard-Station: …` with `GET /api/station`, `GET /api/station/people` and `POST /api/station/sign-in`. Revoking the station in Settings stops it at once.

## Signing with a PIN

Write-offs, corrections, deliveries and counts carry the signer's `pin` in the body, as the web app's dialogs do. Wrong PINs are counted per person wherever they are typed: five in five minutes refuse that person's PIN for a while (429). Changing one's PIN (`POST /api/auth/pin`) needs `currentPin`.

## Errors

Every failure has the same body, with the HTTP status saying what kind:

```json
{ "errors": [{ "field": "pin", "code": "invalid_pin", "message": "Неправильний PIN." }] }
```

`field` is null for the whole action. `message` is in the person's language, ready to show. Codes to handle: `unauthorized` and `locked` (401), `invalid_pin` (401), `forbidden` and `person_only` (403), `not_found` (404, also for an address that isn't a route), `bad_json` (400), validation codes (422, one entry per field), `too_many_attempts` (429, with `Retry-After` in seconds), `server_error` (500, no details). Wrong passwords are limited per login and per address.

## Versions

`GET /api/health` answers `{ "ok": true, "api": 1, "release": "…", "schema": "…" }` without signing in. `api` is the contract's version: within it changes only add (new routes, new fields in replies, new optional input), so an app built for `api: 1` keeps working. An app should ignore fields it doesn't know and refuse to start on a higher `api` it doesn't support. The server may update at night (see [UPDATES.md](UPDATES.md)); the app should retry for a few minutes when it gets no answer.

## HTTPS

The ward server runs behind Caddy with its own certificate authority (`tls internal`, [INSTALL.md](INSTALL.md)). Browsers on ward PCs trust its root once. Phones are harder: iOS and Android apps don't trust a user-installed root by default, and managed devices need it pushed by the hospital's device management. Two ways:

- **Recommended:** give the server a public name (`openward.hospital.ua`) and a public certificate through the DNS challenge (Caddy's DNS plugins with the hospital's DNS provider). The server stays inside the hospital network; only the DNS record is public. Every phone trusts it with no setup.
- Otherwise, install the root from `http://<server>/openward-root.crt` through device management, and pin it in the app.

Never turn certificate checks off in the app. Plain HTTP would send tokens and PINs over the Wi-Fi in the clear.
