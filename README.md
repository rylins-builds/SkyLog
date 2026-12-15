# SkyLog

A privacy-first, self-hosted digital flight logbook for pilots. Track flights, maintain currency, and manage your aviation records — all on your own infrastructure.

![Dashboard Dark](screenshots/dashboard-darkmode.png)

> **⚠️ AI-Generated Code** — This app was almost entirely coded with the use of AI. I (the creator) unfortunately don't have the time to learn in-depth coding as I have a full-time job and family. Use at your own risk, but please help make the app better with commits!
>
> **⭐ Like SkyLog?** Give it a star to help get more involvement in its development!

## Features

- **✈️ Dashboard** — Fully customizable stat-tile dashboard with drag-and-drop reordering, show/hide toggles for 34 tile types covering all flight time categories (SEL/SES/MEL/MES, helicopter, glider, etc.), instrument approaches, night operations, and 30-day totals. Aircraft Type Totals table with per-type aggregated stats, respecting column visibility settings from Settings. Recent flights table always shown below the tile grid. Layout persists per user.
- **📖 Logbook** — Full-featured flight table with search, sort, pagination, and configurable column visibility.
- **✈️ Log / Edit Flights** — Full flight entry form covering all time categories (SEL, SES, MEL, MES, Helicopter, Gyroplane, Powered Lift, Glider, Balloon, Airship), launch types, instrument approaches, holds, night operations, and remarks. Supports file attachments per flight.
- **📊 Currency Tracker** — Check currency status across day/night takeoffs/landings, instrument approaches, and holding procedures. Configurable thresholds per category.
- **📋 FAA 8710** — Aeronautical experience summary in FAA Form 8710 format with flight time by aircraft/device, class totals (Airplane, Rotorcraft, Lighter-than-Air), glider/airship launch totals, and simulated flight device totals. Supports aircraft type to 8710-category mapping.
- **⚙️ Settings** — Customize page visibility, column visibility per user, change username/password, toggle multi-user mode, import/export flights as CSV, and wipe/import flight data. Reset all settings to defaults.
- **🔒 Self-Hosted** — Full data ownership. Single-user mode (auto-login) or multi-user mode with authentication.
- **🌙 Dark Mode** — Select light, dark, or follow system color scheme preferences.
- **🪟 Native Desktop Apps** — Windows, macOS and Linux releases open in their own app window, with the server embedded in the app. No terminal or browser required.

## Screenshots

| | |
|---|---|
| **Dashboard (Dark Mode)** | **Dashboard (Light Mode)** |
| ![Dashboard Dark](screenshots/dashboard-darkmode.png) | ![Dashboard Light](screenshots/dashboard-lightmode.png) |
| **Logbook** | **Log a New Flight** |
| ![Logbook](screenshots/logbook-darkmode.png) | ![New Flight](screenshots/log-a-new-flight-darkmode.png) |
| **Time Category Toggles** | **Save Attachments** |
| ![Time Categories](screenshots/time-category-toggles-darkmode.png) | ![Attachments](screenshots/save-attachments-darkmode.png) |
| **Currency Tracker** | **FAA 8710 Summary** |
| ![Currency](screenshots/currency-darkmode.png) | ![FAA 8710](screenshots/FAA8710-darkmode.png) |
| **Settings** | **Login Screen** |
| ![Settings](screenshots/settings-darkmode.png) | ![Login](screenshots/login-screen-darkmode.png) |

## Tech Stack

| Layer      | Technology |
|-----------|------------|
| Backend   | Go / net/http |
| Database  | SQLite (WAL mode) |
| Frontend  | React 19 / TypeScript / Vite 8 / Tailwind CSS 4 |
| Desktop   | Native webview window (WebView2 / WKWebView / WebKitGTK) |
| Auth      | Bearer token sessions + SHA-256 salted passwords |
| Container | Docker / Compose |

## Quick Start

### Option 1: Desktop App (Windows, macOS, Linux)

Every [GitHub Release](https://github.com/rylins-builds/SkyLog/releases) includes a self-contained desktop app for each platform — no Docker, Node, Go, or separate server required. Download the archive for your platform, then launch it like any other app:

| Platform | Download | Run |
|----------|----------|-----|
| **Windows** | `skylog-<version>-windows-amd64.zip` | Extract, then double-click `SkyLog.exe` |
| **macOS** | `skylog-<version>-macos-universal.zip` | Extract, then double-click `SkyLog.app` (universal — Apple Silicon + Intel) |
| **Linux** | `skylog-<version>-linux-amd64.tar.gz` | Extract, then run `./install.sh` (installs to `~/.local`) or launch `bin/skylog` directly |

The app starts its own embedded server and opens a native window; closing the window quits the app. No terminal window is involved. A SQLite database is created on first run in the per-user data directory:

| Platform | Data directory |
|----------|---------------|
| Windows | `%AppData%\SkyLog` |
| macOS | `~/Library/Application Support/SkyLog` |
| Linux | `~/.config/skylog` |

Desktop builds listen on a private loopback port (not exposed to your network) and write logs to `skylog.log` in the data directory.

> **Windows note:** The app uses the Microsoft Edge WebView2 runtime, which is preinstalled on Windows 10/11. If it's missing, SkyLog falls back to opening your default browser.
>
> **macOS note:** The app is not notarized, so macOS may warn on first launch. Right-click `SkyLog.app` → **Open**, or run `xattr -dr com.apple.quarantine SkyLog.app`.
>
> **Linux note:** The app needs GTK 3 and WebKitGTK. Install the runtime package for your distribution: `libwebkit2gtk-4.1-0` on Ubuntu 22.04+ / Debian 12+, or `libwebkit2gtk-4.0-37` on older releases.

Environment variables:

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | *(random loopback port)* for desktop; `3000` for server | HTTP port to listen on |
| `SKYLOG_DATA_DIR` | *(OS data dir)* | Override where the database and attachments are stored |
| `SKYLOG_DESKTOP` | `true` for desktop builds | Set to `false` (or pass `--server`) to run headless instead |
| `SKYLOG_OPEN_BROWSER` | `true` for server mode | Set to `false` to not auto-open the browser in server mode |

### Option 2: Pre-Built Image (recommended for most users)

Create a `docker-compose.yml` file:

```yaml
services:
  skylog:
    image: ghcr.io/rylins-builds/skylog:latest
    restart: unless-stopped
    container_name: skylog
    ports:
      - "3000:3000"
    volumes:
      - database:/app/data

volumes:
  database:
```

Then start the container:

```bash
docker compose up -d
```

Then open **http://localhost:3000** (or the IP address of the machine you are running it on instead of localhost) in your browser.

### Option 2: Build From Source

If you'd rather build the image yourself — to customize the code, contribute changes, or just inspect how things work:

```bash
# Clone the repository
git clone https://github.com/rylins-builds/SkyLog.git
cd SkyLog

# Build the Docker image and start it
docker compose up -d --build
```

The included `docker-compose.yml` already uses `build: .` (pointing at the `Dockerfile` in the repo root) so no changes are needed. The Go backend and React frontend are compiled inside the image automatically.

> **Note:** The build takes longer than pulling the pre-built image because it compiles both the Go backend and the React frontend from scratch. Subsequent builds are faster due to Docker layer caching.

### Building Desktop Apps From Source

On Linux, install the WebKitGTK development package first (Ubuntu/Debian: `libgtk-3-dev libwebkit2gtk-4.1-dev`; older releases: `libwebkit2gtk-4.0-dev`). The packaging script uses WebKitGTK 4.1 when available.

From a checkout with Go, Node, and the platform's native webview build dependencies installed:

```bash
# Build the desktop app for the current OS (or pass windows/macos/linux)
./scripts/build-release.sh v0.1.0

# Or package just the current OS without rebuilding the frontend
./scripts/package-desktop.sh v0.1.0 native
```

The release workflow builds all three packages automatically on every push to `main`/`master`.

### What Happens On First Start

The app auto-creates an admin user and logs you in directly (**single-user mode**). To enable password-based login (with optional additional user accounts), visit **Settings → Multi-User Mode**.

### Manual Development Setup

**Backend:**
```bash
cd backend-go
go run .
```

**Frontend:**
```bash
cd frontend
npm install
npm run dev      # opens at http://localhost:5173
```

The Vite dev server proxies `/api` requests to `localhost:3000` (the Go backend).

## Project Structure

```
skylog/
├── backend-go/
│   ├── main.go              # Entry point: desktop vs. headless server mode
│   ├── server.go            # HTTP server lifecycle and mode detection
│   ├── desktop_*.go         # Native window shell per OS (desktop build tag)
│   ├── database.go           # SQLite connection & schema init
│   ├── models.go             # Go structs (Flight, User, etc.)
│   ├── flights.go            # Flight CRUD + dashboard stats
│   ├── attachments.go        # File attachment CRUD & storage
│   ├── faa8710.go            # FAA 8710 aircraft type mappings
│   ├── settings.go           # Auth, settings, currency, visibility
│   ├── go.mod
│   └── go.sum
│
├── frontend/
│   ├── src/
│   │   ├── App.tsx               # Root layout, routing, auth state machine
│   │   ├── main.tsx              # React entry point
│   │   ├── index.css             # Tailwind imports, animations, skeleton styles
│   │   ├── api/
│   │   │   ├── client.ts         # Fetch-based API client
│   │   │   ├── types.ts          # TypeScript interfaces (Flight, DashboardStats)
│   │   │   ├── settings.ts       # localStorage + API persistence helpers
│   │   │   └── theme.ts          # Theme mode (light/dark/system) persistence
│   │   ├── dashboard/
│   │   │   ├── types.ts           # TileType union, DashboardTileConfig interface
│   │   │   ├── tileRegistry.ts    # Central registry of all 34 tile types
│   │   │   ├── DashboardCustomizer.tsx # Slide-over panel for show/hide tiles
│   │   │   └── tiles/
│   │   │       ├── StatTile.tsx            # Single stat card component
│   │   │       ├── RecentFlightsTile.tsx   # Recent flights compact table
│   │   │       └── AircraftTypeStatsTile.tsx # Per-type aggregated stats table
│   │   ├── components/
│   │   │   └── AttachmentsSection.tsx # File attachment list + upload UI
│   │   └── pages/
│   │       ├── Dashboard.tsx      # Customizable tile grid with drag-and-drop reordering
│   │       ├── Logbook.tsx        # Searchable, sortable flight table
│   │       ├── EntryForm.tsx      # Create / edit flight form
│   │       ├── Currency.tsx       # Currency tracker with progress bars
│   │       ├── FAA8710.tsx        # FAA 8710 experience grid, class totals, mappings
│   │       ├── Settings.tsx       # Page/column visibility, CSV import/export
│   │       └── LoginPage.tsx      # Login / registration UI
│   ├── package.json
│   └── vite.config.ts
│
├── assets/icons/            # App icons (ICO, ICNS, PNG)
├── scripts/
│   ├── build-release.sh     # Build + package the desktop app
│   ├── package-desktop.sh   # Platform-specific packaging
│   ├── build-icons.sh       # Regenerate platform icons from the favicon
│   └── build-windows-syso.sh # Generate the Windows icon resource
│
├── docker-compose.yml
├── Dockerfile

```

## Pages

| Page | Route | Description |
|------|-------|-------------|
| **Dashboard** | default | Customizable tile grid (34 stat types), drag-and-drop reordering, show/hide tiles, aircraft type stats table (respects column visibility), recent flights table |
| **Logbook** | click | Full flight table with search, sort, pagination |
| **New Flight** | click | Add a flight with all FAR Part 61 time categories, file attachments |
| **Currency** | click | Track currency across 6 categories with configurable thresholds |
| **FAA 8710** | click | Aeronautical experience grid in Form 8710 format with class totals and aircraft type mapping |
| **Settings** | click | Theme, page/column visibility, user settings, multi-user mode, CSV import/export, wipe database, reset settings |

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/health` | Health check |
| GET | `/api/flights` | List all flights |
| POST | `/api/flights` | Create a flight (supports multipart with attachments) |
| GET | `/api/flights/{id}` | Get a flight |
| PUT | `/api/flights/{id}` | Update a flight (supports multipart with attachments) |
| DELETE | `/api/flights/{id}` | Delete a flight |
| DELETE | `/api/flights` | Wipe all flights for the current user |
| GET | `/api/dashboard/stats` | Aggregated flight stats |
| GET | `/api/dashboard/aircraft-type-stats` | Per-aircraft-type aggregated statistics |
| GET | `/api/flights/{id}/attachments` | List attachments for a flight |
| POST | `/api/flights/{id}/attachments` | Upload an attachment to a flight |
| GET | `/api/attachments/{id}/download` | Download an attachment |
| DELETE | `/api/attachments/{id}` | Delete an attachment |
| POST | `/api/auth/login` | Login |
| POST | `/api/auth/create-user` | Register |
| GET | `/api/auth/auto-login` | Auto-login (single-user mode) |
| GET | `/api/auth/has-user` | Check if any user exists |
| GET | `/api/auth/is-admin` | Check if current user is admin |
| GET | `/api/auth/show-welcome` | Check if login page should be shown |
| GET/PUT | `/api/auth/multi-user-mode` | Toggle multi-user mode |
| GET | `/api/settings/user` | Get current username |
| PUT | `/api/settings/username` | Update username |
| PUT | `/api/settings/password` | Change password |
| GET/PUT | `/api/settings/visibility` | Page/column visibility |
| GET/PUT | `/api/settings/dashboard-layout` | Dashboard tile layout |
| GET | `/api/settings/has-glider-launch-type` | Check if user has glider/LTA flights |
| DELETE | `/api/settings/reset` | Reset all user settings to defaults |
| GET/PUT | `/api/currency/thresholds` | Currency thresholds |
| GET/PUT | `/api/faa8710/mappings` | FAA 8710 aircraft type mappings |

## License

MIT
