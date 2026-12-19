# Installing OpenWard in a hospital

OpenWard runs as one container on a small server inside the hospital. Patients' data never leaves the hospital: nurses open it in a browser on the hospital network, and the only copy outside the server is the backup on the hospital's own NAS.

## What you need

- **The server.** Any small PC that stays on: for example a Beelink S13 (N150, 16 GB RAM, SSD). OpenWard uses about 150 MB of memory.
- **A UPS** for the server and the network switch, so a power cut doesn't corrupt anything and the ward keeps working through short outages.
- **A NAS for backups.** For example a Synology DS223j with two mirrored disks.
- **A fixed address for the server** on the hospital network (reserve one in the router), for example `192.168.1.50`. Nurses then open `http://192.168.1.50:3000`.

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
docker compose up -d --build
```

The first build takes a few minutes.

Open `http://<server address>:3000`. The first page creates the administrator's account and asks which clinic template to start from (fields and statuses; both can be changed later).

Then, as the administrator:

1. **Налаштування › Відділення:** the ward's and the hospital's names (printed on the journal).
2. **Налаштування › Палати та ліжка**, then **План поверху:** rooms, beds and the floor plan.
3. **Налаштування › Облікові записи:** invite the nurses, the head nurse and the doctors. Each sets a password and a 4-digit PIN.
4. **Склад:** add the ward's drugs and receive what is on the shelf.
5. **Налаштування › Резервні копії:** press "Перевірити відновлення" and see that it says the copy is whole.

## 4. Every day

Nothing to do. Check **Резервні копії** once a week: the state should say «працює» and the last copy should be seconds old.

## Updating

```bash
cd ~/openward
git pull
docker compose up -d --build
```

The database is upgraded on start; upgrades only add to it, so the data stays. The backup keeps running throughout. Before a large update you can also copy `~/openward/data` somewhere safe.

## If the server breaks

Your data is on the Synology. On the new server, do steps 1 to 3 with the same `docker-compose.yml` settings and an **empty** `data` folder. On start, OpenWard finds no database, restores the latest copy from the backup, and carries on. Then check **Резервні копії**.

If the Synology breaks instead, OpenWard keeps working; replace a disk (the mirror keeps the data) or point the backup to a new NAS and restart.

## Using it from other systems

Everything the app does is available through the API ([API.md](API.md)) and to AI agents through MCP ([MCP.md](MCP.md)), with keys made in **Налаштування › Ключі доступу**. A key sees patients' data only if allowed, and never signs write-offs: that stays with the nurses.

## Running without Docker (development)

```bash
npm ci
cp .env.example .env   # NUXT_DEMO=1 fills an invented ward
npm run dev
```
