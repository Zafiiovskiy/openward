# Installing OpenWard in a hospital

OpenWard runs as one container on a small server inside the hospital. Patients' data never leaves the hospital: nurses open it in a browser on the hospital network, and the only copy outside the server is the backup on the hospital's own NAS.

## What you need

- **The server.** Any small PC that stays on: for example a Beelink S13 (N150, 16 GB RAM, SSD). OpenWard uses about 150 MB of memory.
- **A UPS** for the server and the network switch, so a power cut doesn't corrupt anything and the ward keeps working through short outages.
- **A NAS for backups.** For example a Synology DS223j with two mirrored disks.
- **A fixed address for the server** on the hospital network (reserve one in the router), for example `192.168.1.50`, and **a name for it**, for example `openward.lan`. Nurses open `https://openward.lan`.

Do not forward a port to the internet. OpenWard is meant for the hospital network only.

## 1. Prepare the server

Install Ubuntu Server 24.04 LTS (or any Linux with Docker), then Docker:

```bash
curl -fsSL https://get.docker.com | sh
```

Set the time zone, so times in the journal are local:

```bash
sudo timedatectl set-timezone Europe/Kyiv
```

Make the server start on its own after a power cut: in the BIOS, set "Restore on AC power loss" to "Power on".

## 2. Prepare the backup on the Synology

Choose one of the two ways.

**A. A shared folder mounted on the server (simplest).**

1. On the Synology, create a shared folder `openward-backup` and a user `openward` with read and write access to it only. Enable NFS (Control Panel › File Services) and allow the server's address in the folder's NFS permissions.
2. On the server, mount it permanently. Add to `/etc/fstab` (use your NAS address):

   ```
   192.168.1.20:/volume1/openward-backup  /mnt/openward-backup  nfs  defaults,_netdev  0  0
   ```

   then `sudo mkdir -p /mnt/openward-backup && sudo mount -a`.
3. In `docker-compose.yml`, keep `LITESTREAM_REPLICA_URL: file:///backup/openward`.

**B. SFTP.** Enable SFTP on the Synology for a user `openward`, then set `LITESTREAM_REPLICA_URL: sftp://openward:<password>@192.168.1.20/openward-backup` and remove the `/backup` volume line. The password is never shown in the app.

Litestream copies every change within a second, keeps 30 days of copies and takes a full snapshot every day.

## 3. Start OpenWard

```bash
sudo apt-get install -y git
git clone https://github.com/Zafiiovskiy/openward.git ~/openward
cd ~/openward
cp docker/server.env.example .env    # then set OPENWARD_HOST (and the backup, step 2)
docker compose up -d --build
```

The first build takes a few minutes. Two containers start: OpenWard, and Caddy in front of it for HTTPS.

## 4. HTTPS on the ward

OpenWard is opened by name over HTTPS, for example `https://openward.lan`. HTTPS keeps passwords and PINs from being read on the hospital Wi-Fi, and browsers allow some things only over HTTPS: keeping the app for when the connection drops, and secure sign-in cookies. Plain `http://` addresses are sent to HTTPS.

**The name.** Choose a name ending in `.lan` (or the hospital's own internal domain; avoid `.local`, which some computers look up differently) and set it as `OPENWARD_HOST` in `.env`. Then make it point at the server's address, one of two ways:

- **In the hospital router** (best: one place for every computer): add a DNS entry `openward.lan → 192.168.1.50`. Most routers call it "Static DNS", "Local DNS" or "Host names".
- **On each computer**, in its hosts file: `192.168.1.50  openward.lan` in `C:\Windows\System32\drivers\etc\hosts` (Windows, as administrator) or `/etc/hosts` (Linux, macOS).

**The certificate.** The hospital network can't reach a public certificate authority, so Caddy runs its own: it makes a root certificate once (in `~/openward/caddy/data`) and renews the server's certificate by itself. Each computer, tablet or phone that opens OpenWard trusts that root **once**. Download it from the server over plain HTTP: `http://openward.lan/openward-root.crt`. Then:

- **Windows:** open the file › Install certificate › Local machine › "Place all certificates in the following store" › **Trusted Root Certification Authorities**. Chrome and Edge use it at once; restart them if open.
- **Ubuntu / Linux Mint:** `sudo cp openward-root.crt /usr/local/share/ca-certificates/ && sudo update-ca-certificates`. Firefox keeps its own list: Settings › Privacy & Security › Certificates › View certificates › Authorities › Import, and tick "Trust this CA to identify websites".
- **macOS:** open the file, add it to the System keychain, open it in Keychain Access and set "When using this certificate" to **Always trust**.
- **Android:** Settings › Security › Encryption & credentials › Install a certificate › CA certificate.
- **iPad / iPhone:** open the link in Safari, install the profile (Settings › Profile downloaded), then Settings › General › About › Certificate Trust Settings › turn it on.

Check: `https://openward.lan` opens with a padlock and no warning.

**Keep the root.** If `caddy/data` is lost, Caddy makes a new root and every computer has to trust it again. Copy it to the backup share once a week (`crontab -e` on the server):

```
0 3 * * 0  rsync -a ~/openward/caddy/data/ /mnt/openward-backup/caddy-data/
```

and on a new server, copy it back to `~/openward/caddy/data` before the first start.

## 5. First setup

Open `https://openward.lan`. The first page creates the administrator's account and asks which clinic template to start from (fields and statuses; both can be changed later).

Then, as the administrator:

1. **Налаштування › Відділення:** the ward's and the hospital's names (printed on the journal).
2. **Налаштування › Палати та ліжка**, then **План поверху:** rooms, beds and the floor plan.
3. **Налаштування › Облікові записи:** invite the nurses, the head nurse and the doctors. Each sets a password and a 4-digit PIN.
4. **Склад:** add the ward's drugs and receive what is on the shelf.
5. **Налаштування › Резервні копії:** press "Перевірити відновлення" and see that it says the copy is whole.
6. **On each computer on the ward** (once its browser trusts the certificate, step 4): sign in as the administrator, open **Налаштування › Пости** and press "Зробити цей комп'ютер постом". From then on that computer opens to «Хто працює?»: people choose themselves and type their PIN, no password. Phones, laptops taken home and any other device keep signing in with a login and password. A station is revoked in the same place.

If a computer loses the hospital network, OpenWard still opens on it and says so at the top; it carries on by itself when the connection is back. Nothing is saved while it is away.

## 6. Every day

Nothing to do. Check **Резервні копії** once a week: the state should say «працює» and the last copy should be seconds old.

## Updating

OpenWard can update itself every night: it tries each new release on a copy of the database first and goes back to the previous version if the new one doesn't answer. Turn it on with `OPENWARD_UPDATE_IMAGE` in `.env` and `sudo docker/update.sh --install`. See [UPDATES.md](UPDATES.md), which also covers remote access for support.

To build from source instead:

```bash
cd ~/openward
git pull
docker compose up -d --build
```

The database is upgraded on start; upgrades only add to it, so the data stays. The backup keeps running throughout.

## If the server breaks

Your data is on the Synology. On the new server, do steps 1 to 3 with the same `.env` and an **empty** `data` folder, and copy `caddy-data` from the backup share to `~/openward/caddy/data` first, so the ward's computers keep trusting it. On start, OpenWard finds no database, restores the latest copy from the backup, and carries on. Then check **Резервні копії**.

If the Synology breaks instead, OpenWard keeps working; replace a disk (the mirror keeps the data) or point the backup to a new NAS and restart.

## Using it from other systems

Everything the app does is available through the API ([API.md](API.md)) and to AI agents through MCP ([MCP.md](MCP.md)), with keys made in **Налаштування › Ключі доступу**. A key sees patients' data only if allowed, and never signs write-offs: that stays with the nurses.

## Running without Docker (development)

```bash
npm ci
cp .env.example .env   # NUXT_DEMO=1 fills an invented ward
npm run dev
```
