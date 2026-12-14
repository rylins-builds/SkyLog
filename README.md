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
| Auth      | Bearer token sessions + SHA-256 salted passwords |
| Container | Docker / Compose |

## Quick Start

### Option 1: Standalone Executable (Windows, macOS, Linux)

Every [GitHub Release](https://github.com/rylins-builds/SkyLog/releases) includes a self-contained executable for each platform — no Docker, Node, or Go required. Download the archive for your platform, extract it, and run:

| Platform | Download | Run |
|----------|----------|-----|
| **Windows** | `skylog-<version>-windows-amd64.zip` | Double-click `SkyLog.exe` |
| **macOS** | `skylog-<version>-macos-universal.zip` | Double-click `SkyLog` (universal binary — Apple Silicon + Intel) |
| **Linux** | `skylog-<version>-linux-amd64.tar.gz` | Extract, then `./skylog-linux-amd64` |

The app starts a local server at **http://localhost:3000** and opens it in your browser automatically. A SQLite database is created on first run in the per-user data directory:

| Platform | Data directory |
|----------|---------------|
| Windows | `%AppData%\SkyLog` |
| macOS | `~/Library/Application Support/SkyLog` |
| Linux | `~/.config/skylog` |

Environment variables:

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3000` | HTTP port to listen on |
| `SKYLOG_DATA_DIR` | *(OS data dir)* | Override where the database and attachments are stored |
| `SKYLOG_OPEN_BROWSER` | `true` for executables | Set to `false` to not auto-open the browser |

> **macOS note:** The binary is not notarized, so macOS may warn on first launch. Right-click `SkyLog` → **Open**, or run `xattr -d com.apple.quarantine SkyLog`.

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
│   ├── main.go              # Entry point, HTTP router, CORS, static files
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
