# Putting the relay in the cloud (relay.wavspro.com)

This puts the WAVS relay on a small DigitalOcean server, at **https://relay.wavspro.com**. You do three things
by hand (about 20 minutes, mostly waiting); one command on the Mac does the rest.

What it costs: a **$6/month** DigitalOcean "droplet" (server). It includes 1 TB of outgoing data a month,
which is about **200 hours of 1080p streaming** (or ~100 hours at 4K) to YouTube. The relay doesn't re-encode,
so the smallest server is enough.

---

## 1. Create the server (DigitalOcean website)

1. Go to **digitalocean.com** and sign up (card or PayPal needed).
2. Top right: **Create → Droplets**.
3. **Region:** the one closest to where you usually stream (New York, Toronto or San Francisco).
   Leave the datacenter number as it is.
4. **Image:** **Ubuntu**, version **24.04 (LTS) x64**.
5. **Size:** **Basic** → **Regular** → the **$6/mo** option (1 GB / 1 CPU / 25 GB disk / 1000 GB transfer).
6. **Authentication:** choose **Password** and make a strong root password.
   **Save it in your password manager**: the Mac asks for it when it installs the relay.
7. **Hostname:** change it to `wavs-relay`.
8. Leave everything else as it is and click **Create Droplet**.
9. After a minute the droplet shows an **IP address** (four numbers, like `203.0.113.10`). Copy it.

## 2. Point relay.wavspro.com at the server (DNS)

Do this where wavspro.com's DNS is managed: the same place you added the record for the WAVS portal
(often where you bought the domain or where the website is hosted).

Add a new record:

| Field | Value |
|---|---|
| Type | **A** |
| Host / Name | **relay** |
| Value / Points to / IPv4 address | the droplet's **IP address** |
| TTL | leave the default |

If the DNS is at **Cloudflare**: set the proxy status to **DNS only** (grey cloud), not Proxied.

It usually works within a few minutes. Some providers take up to an hour.

## 3. Install the relay (one command on the Mac)

In Terminal, in the WAVS-Dashboard folder:

```bash
git pull
```

```bash
npm run relay:deploy -- 203.0.113.10
```

(Use your droplet's IP address instead of `203.0.113.10`.)

- The first time, SSH asks *"Are you sure you want to continue connecting?"*: type **yes** and press Return.
- Then it asks for the **password**: paste or type the droplet's root password (nothing shows while you type)
  and press Return.
- It installs everything on the server (2–5 minutes the first time) and waits for HTTPS to work.
- At the end it says **"Done. The relay is live at https://relay.wavspro.com"**. From then on, this Mac's
  encoder sends to the relay automatically.

The relay uses the YouTube stream key from `encoder/.env` (copied to the server's own `.env`).
It is never printed.

## 4. Test it

1. Start a test stream through the relay:

   ```bash
   npm run encoder:stream -- --input test-pattern-1080 --seconds 300
   ```

2. Open YouTube Studio. The stream appears about **60 seconds later** than you start (that's the delay
   that protects against outages).
3. Check on the relay at any time:

   ```bash
   npm run relay:status
   ```

4. **The real test:** while it's streaming, **turn off the Mac's Wi-Fi for 30 seconds**, then turn it back on.
   - The encoder says it can't reach the relay and keeps the chunks safe on disk; then it catches up.
   - YouTube should show **no break at all**, because the outage was shorter than the 60 s delay.
   - Turn Wi-Fi off for **90 seconds** instead, and YouTube shows the **"We'll be right back"** slate
     for a bit, then the stream carries on exactly where it stopped.

---

## Later

- **Updating the relay** after a `git pull`: run the same `npm run relay:deploy -- <IP>` again. A stream
  in progress carries on: the relay picks up where it was after restarting.
- **Changing the delay**: edit `relay/config.json` (`delaySeconds`), then deploy again.
- **Seeing the relay's log** (for troubleshooting): `ssh root@<IP> journalctl -u wavs-relay -f`
  (Ctrl+C to stop watching).
- The server restarts the relay by itself if it ever stops, and after a reboot.
- Ubuntu installs security updates by itself.
