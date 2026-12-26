# Alpine for LG webOS

Alpine is an open-source, Apple TV-style replacement launcher and native iPhone Control Centre Remote stack for rooted LG webOS TVs.

It replaces the cluttered stock LG home screen with a fast 1080p launcher, local navigation and input services, custom LAN wallpaper upload, and a native Apple HomeKit TV accessory (`brutella/hap`) so any iPhone or iPad on the same network can power, navigate, and control volume directly from iOS Control Centre without relying on LG cloud services.

## Features

- **Clean 1080p Launcher (`app/`)**: Fast home grid, settings panel, local app search, Homebrew catalogue integration, and wallpaper support.
- **Native iPhone Remote (`savedbridge/` & `family/`)**: Exposes the TV as a native Apple HomeKit Television accessory (including the stable `Name` characteristic at IID `1002`), multi-device pairing management, and a local-subnet QR wallpaper uploader.
- **On-TV Control Daemon (`permanent/`)**: Local Unix-socket and HTTP bridge for remote keys, smart arrow routing, volume overlay, foreground renderer priority, Home button interception (`home-guard.js`), and safe boot management.
- **Optional Helpers (`perf22/`, `netready/`, `resume23/`, `panel-src/`)**:
  - `netready/`: Linux netlink helper that waits for `wlan0` IPv4 readiness without polling.
  - `perf22/`: Optional `_companion-link._tcp` receiver and wake-discovery helpers.
  - `resume23/`: Local recent-apps history and opt-in pause-overlay title service.
  - `panel-src/`: Overlay wrapper (`com.roomremote.channel`) for webOS Homebrew Channel.

## Repository Layout

| Path | Purpose |
| --- | --- |
| `app/` | Alpine webOS launcher UI (`com.roomremote.alpine`) |
| `permanent/` | Node.js on-TV backend deployed to `/var/lib/roomremote` (Node 0.12 / webOS 3.x compatible) |
| `savedbridge/` | Primary Go HomeKit TV accessory (`roomremote`) |
| `family/` | Multi-device HomeKit pairing manager (`familyd`) and LAN photo uploader |
| `netready/` | Go netlink network-readiness helper |
| `perf22/` | Optional Apple TV companion-link receiver and wake discovery |
| `resume23/` | Optional local recent-apps and pause-overlay service |
| `panel-src/` | Homebrew Channel wrapper app (`com.roomremote.channel`) |
| `keyboard/` | 32-bit ARM patch (`arm.patch`) for `go-atv/opack` |
| `scripts/privacy_audit.py` | Automated privacy and open-source release scanner (working tree + git history) |

## Prerequisites

### On your LG TV
- A **rooted / jailbroken LG webOS TV** (tested on webOS 3.5 / 3.9.3; adapt service hooks as needed for newer webOS versions).
- **[webOS Homebrew Channel](https://github.com/webosbrew/webos-homebrew-channel)** installed with SSH/root shell access and startup script support enabled.
- Keep the stock LG launcher and Homebrew Channel recovery path intact before enabling custom boot preferences.

### On your build machine (Linux or WSL)
- Python 3
- `dpkg-deb`
- Node.js (for running unit tests)
- Go (matching the versions in `savedbridge/go.mod`, `family/go.mod`, and `netready/go.mod`)

## Installation Guide

### Option A: Prebuilt Release (Fastest)
If a GitHub Release is published (or triggered via the `Build & Publish Release` GitHub Action), download `Alpine.ipk`, `permanent.tar.gz`, and the precompiled ARMv7 binaries (`roomremote`, `familyd`, `netready`) directly from **Releases** and skip straight to **Step 4**.

### Option B: Build from Source

### 1. Clone and customize (optional)
```sh
git clone https://github.com/rboy771/Lg-TV-App.git
cd Lg-TV-App
```

Before building, you may want to customize:
- **Default home screen apps**: Edit the default app IDs in `app/alpine.js` to match the streaming apps installed in your region.
- **Room / TV display name**: Search for `Living Room` in `app/` and `family/family.go` if you want a different default name.
- **Custom icons & wallpapers**: Clean default wallpapers (`alpine.png`, `coast.png`) and launcher icons (`icon80.png`, `icon130.png`) are included out of the box. You can replace them or upload custom wallpapers over LAN from the Alpine Settings panel.

### 2. Build the launcher package (`Alpine.ipk`)
```sh
sh build.sh
```
This runs `pack-startup.py` to inline core JS/CSS for fast cold-start rendering and outputs `Alpine.ipk` (leaving `access.js` and `kb.js` external so runtime secrets are generated on the TV itself).

### 3. Cross-compile the Go daemons for ARMv7 webOS
```sh
(cd savedbridge && CGO_ENABLED=0 GOOS=linux GOARCH=arm GOARM=7 go build -trimpath -buildvcs=false -o ../roomremote .)
(cd family      && CGO_ENABLED=0 GOOS=linux GOARCH=arm GOARM=7 go build -trimpath -buildvcs=false -o ../familyd .)
(cd netready    && CGO_ENABLED=0 GOOS=linux GOARCH=arm GOARM=7 go build -trimpath -buildvcs=false -o ../netready-bin .)
```

*(Optional)* Build the companion-link receiver and wake helper if needed:
```sh
(cd perf22/unified && CGO_ENABLED=0 GOOS=linux GOARCH=arm GOARM=7 go build -trimpath -buildvcs=false -o ../../receiver .)
(cd perf22         && CGO_ENABLED=0 GOOS=linux GOARCH=arm GOARM=7 go build -trimpath -buildvcs=false -o ../wake-discovery wake.go)
```

### 4. Deploy to your rooted LG TV
Copy the `.ipk`, `permanent/` files, and compiled binaries to the TV over SSH/SCP:

```sh
# Replace <TV_IP> with your TV's local IP address
ssh root@<TV_IP> "mkdir -p /var/lib/roomremote"
scp Alpine.ipk root@<TV_IP>:/tmp/
scp -r permanent/* root@<TV_IP>:/var/lib/roomremote/
scp roomremote familyd netready-bin root@<TV_IP>:/var/lib/roomremote/
```

On the TV (`ssh root@<TV_IP>`):
```sh
# Rename netready binary and set executable permissions
mv /var/lib/roomremote/netready-bin /var/lib/roomremote/netready
chmod +x /var/lib/roomremote/roomremote /var/lib/roomremote/familyd /var/lib/roomremote/netready
chmod +x /var/lib/roomremote/start /var/lib/roomremote/supervise /var/lib/roomremote/start-family /var/lib/roomremote/family-service

# Install the Alpine launcher IPK via Luna
luna-send -n 1 luna://com.webos.appInstallService/dev/install '{"id":"com.roomremote.alpine","ipkUrl":"/tmp/Alpine.ipk","subscribe":false}'
```

### 5. Enable startup hooks and launcher mode
1. Register `/var/lib/roomremote/start` and `/var/lib/roomremote/start-family` with your Homebrew Channel init/startup directory (typically `/var/lib/webosbrew/init.d/`).
2. Run `/var/lib/roomremote/start` once (or reboot) so `provision.js` generates a fresh local access key at `/var/lib/roomremote/family/access` and writes `access.js` into the installed app directory (`0640 root:505`).
3. Verify Alpine launches cleanly from the LG launcher before enabling full replacement mode:
   ```sh
   touch /var/lib/roomremote/use-launcher
   ```
4. *(Optional)* To set Alpine as the default boot app on webOS 3.x:
   ```sh
   node /var/lib/roomremote/firstapp.js alpine
   ```

### 6. Pair with Apple Home / iPhone Remote
You can pair an iPhone in either of two ways:

1. **Direct first-time pairing with `roomremote` (primary TV accessory):**
   On the TV over SSH (with `remote.js` running):
   ```sh
   cd /var/lib/roomremote
   ./roomremote -pair
   ```
   It prints a fresh 8-digit HomeKit setup code (`XXX-XX-XXX`). Open **Apple Home** on your iPhone -> **Add Accessory** -> **More Options** -> select **Living Room LG** and enter the code. Once paired, `roomremote -pair` saves the pairing to `state/` and exits so the normal `-serve` supervisor takes over.
2. **In-app multi-device pairing with `familyd`:**
   Open **Settings** inside the Alpine launcher on the TV to pair additional iPhones via QR/PIN (`app/family.js`).

Once paired, the TV appears natively in **iOS Control Centre Remote**.

> **Cold-boot remote tip:** If you enable the optional companion receiver (`perf22`), it advertises over `_companion-link._tcp` independently of the HomeKit TV accessory (`_hap._tcp`). On some TVs, creating `combined/STOP` keeps Control Centre Remote reliably pinned to the primary HomeKit TV.

## Safe Recovery & Kill Switch

You can stop all Alpine background services immediately without uninstalling anything:

```sh
touch /var/lib/roomremote/STOP
```

To revert back to the stock LG launcher:
```sh
rm -f /var/lib/roomremote/use-launcher
node /var/lib/roomremote/firstapp.js stock
```

## Running Tests & Privacy Audit

```sh
node startup-test.js
node test-speed.js
node test-wallpaper.js
(cd netready && go test .)
(cd savedbridge && go test .)
(cd family && go test .)
python3 scripts/privacy_audit.py
```

`scripts/privacy_audit.py` (also enforced automatically in GitHub Actions via `.github/workflows/privacy-guard.yml`) verifies that no personal identifiers, credentials, pairing records, home IPs, MAC addresses, or private apps are present in the working tree or git history.

## Privacy & Security

Never commit HomeKit identities, pairing records, access keys (`access.js`, `kb.js`, `family/access`), private keys, TV IP addresses, wallpapers, or compiled binaries. All runtime secrets are generated locally on the TV on first boot. See [PUBLIC_REPO_NOTICE.md](PUBLIC_REPO_NOTICE.md).

## License & Third-Party Notices

Released under the [MIT License](LICENSE). See [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt) and [permanent/LICENSE](permanent/LICENSE) for upstream attributions (including Glasshouse and `brutella/hap`).
