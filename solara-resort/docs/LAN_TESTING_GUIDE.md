# Solara Resort — LAN cross-device testing runbook

Use this guide to open the **guest website** and **AI concierge (Reaksa)** on a phone or tablet on the same Wi‑Fi as your development PC. Total setup: about **2 minutes** after firewall rules exist.

Replace `192.168.1.105` everywhere with **your** PC IPv4 address from Step 1.

---

## Prerequisites

| Item | Notes |
|------|--------|
| Same Wi‑Fi | Phone and PC must be on one network (not guest/isolated VLAN). |
| `.env` | `Web_Resort_api` has a valid `GEMINI_API_KEY`; guest app may use `VITE_API_URL=http://localhost:8000/api` — the SPA rewrites `localhost` to your LAN IP automatically when opened from a phone. |
| Two terminals | One for Laravel, one for Vite. |

---

## Step 1 — Discover your PC LAN IP

**PowerShell** (any window):

```powershell
ipconfig
```

Under your active adapter (usually **Wi‑Fi** or **Ethernet**), note **IPv4 Address**, e.g. `192.168.1.105`.

---

## Step 2 — Start the API on all interfaces

**Terminal A** — project API root:

```powershell
cd "d:\Web Developer\ICT_Web Development\web-resort-project\Web_Resort_api"
php artisan serve --host=0.0.0.0 --port=8000
```

**Why `0.0.0.0`:** Binds Laravel to every network interface so phones can reach port **8000**, not only `127.0.0.1`.

Leave this terminal running. You should see: `Server running on [http://0.0.0.0:8000]`.

**Quick check from the PC:** `http://127.0.0.1:8000/api` (or a known health/route) responds.

---

## Step 3 — Start the guest website on the LAN

**Terminal B** — guest SPA:

```powershell
cd "d:\Web Developer\ICT_Web Development\web-resort-project\solara-resort"
npm run dev
```

This project’s `dev` script already runs Vite with `--host=0.0.0.0` on port **3000**. Equivalent explicit form:

```powershell
npm run dev -- --host
```

In the Vite output, use the **Network** line, e.g.:

```text
Network: http://192.168.1.105:3000/
```

That URL is what you open on your phone.

---

## Step 4 — Windows Firewall (one-time, Admin PowerShell)

Run **PowerShell as Administrator** once per machine (or after rule removal):

```powershell
New-NetFirewallRule -DisplayName "Solara API Port 8000" -Direction Inbound -LocalPort 8000 -Protocol TCP -Action Allow
New-NetFirewallRule -DisplayName "Solara Vite Port 3000" -Direction Inbound -LocalPort 3000 -Protocol TCP -Action Allow
```

Optional — dashboard on port **5173**:

```powershell
New-NetFirewallRule -DisplayName "Solara Dashboard Port 5173" -Direction Inbound -LocalPort 5173 -Protocol TCP -Action Allow
```

Verify rules:

```powershell
Get-NetFirewallRule -DisplayName "Solara*" | Format-Table DisplayName, Enabled, Direction, Action
```

---

## Step 5 — Test from a mobile phone

1. Connect the phone to the **same Wi‑Fi** as the PC.
2. Open the browser and go to: **`http://192.168.1.105:3000`** (your IPv4 from Step 1).
3. Open **Reaksa** (AI concierge), send a message (e.g. “What are check-in hours?”).
4. **Pass:** Streaming reply appears (typewriter effect), not a generic offline FAQ.
5. **If Laravel is stopped or the API IP is wrong:** Amber **Retry** card (`Server unreachable`) — not a fake AI answer.

**Sanity checks**

| From phone browser | Expected |
|--------------------|----------|
| Guest site loads | Step 3 URL works |
| API reachable (optional) | DevTools on PC while testing, or temporary route hit from phone — chat success is enough |

---

## Troubleshooting (30-second fixes)

| Symptom | Fix |
|---------|-----|
| Phone cannot open `:3000` | Step 4 firewall rule; confirm Vite **Network** URL; disable VPN on PC/phone. |
| Site loads, chat shows **Retry** | Ensure Step 2 is running with `--host=0.0.0.0`; firewall rule for **8000**; PC IP unchanged (DHCP may reassign — re-run `ipconfig`). |
| CORS error in phone devtools (remote debug) | `Web_Resort_api/config/cors.php` allows LAN origins; run `php artisan config:clear` after CORS changes. |
| Connection refused to `:8000` | Laravel not bound to `0.0.0.0`, or wrong API URL hardcoded to `127.0.0.1` without LAN rewrite (guest app should rewrite when env uses `localhost`). |

---

## Command cheat sheet

```powershell
# IP
ipconfig

# API (Terminal A)
cd Web_Resort_api
php artisan serve --host=0.0.0.0 --port=8000

# Guest (Terminal B)
cd solara-resort
npm run dev

# Phone URL
# http://<YOUR_IPV4>:3000
```

---

## Related code (for maintainers)

- Guest API base URL LAN rewrite: `solara-resort/src/config/resolveBackendUrl.js`
- SSE streaming proxy: `Web_Resort_api/app/Http/Controllers/Api/Customer/AIChatController.php`
- CORS LAN patterns: `Web_Resort_api/config/cors.php`