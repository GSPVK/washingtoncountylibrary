# LEAVE ME HERE — Interactive Browser ARG

**LEAVE ME HERE** is a browser-based interactive ARG inspired by *Mr. Robot* (`eps1.0_hellofriend.mov`). Players start on the legacy municipal web portal of the **Washington County Public Library** — a small, old-fashioned site running on an unpatched 2009-era stack — find their way into the staff administration portal, open a virtual VNC console to the library server (`LIB-WEB-01`), follow an E-CORP maintenance tunnel to the modern `CS30` node (`BKUW300PS345672`), and decide what to do with what Elliot left behind in `/root/fsociety/`.

Everything is simulated purely in the browser: virtual filesystems, Linux permissions, processes, systemd services, network diagnostics, servers and endings all run client-side, with progress persisted in `localStorage`.

---

## Features

- **Retro Municipal Library Portal (legacy 2009 stack)**
  - Blue Web 2.0-era layout, holiday garland, interactive snow and snowdrifts, news bulletins, OPAC catalog with search/filter, Staff Picks, Top 10 Literary Quotes slideshow, guestbook, contact page and IT department page.
  - Lots of site secrets: hidden HTML comments, unusual catalog search queries, a 404 anomaly page, an unlinked `/fsociety` page, Konami code, visitor counter and weather widget that react to progress, and more.
  - Booking catalog and admin **Book Database** share the same `books.json` source.

- **Staff Administration Portal (`/admin/`)**
  - Credential-protected login (hints are hidden in the page markup).
  - Seven administration modules: *Library Management*, *Book Database*, *User Management*, *Website Configuration*, *Backup Management*, *Server Status*, *Remote Maintenance*.
  - **Achievements** archive tab appears after the first completed ending, shows unlocked/locked slots, and survives **Reset Progress**.

- **Virtual Linux Console (`LIB-WEB-01` → `CS30`)**
  - VFS with owners/groups, UNIX modes (`chmod`, permission checks), real file editing in a built-in **GNU nano** clone (Ctrl+O / Ctrl+X / search / cut & uncut), and `more` / `less` / `cat` / `head` / `tail` pagers.
  - Shell conveniences: history, Tab completion, simple pipelines (`|`) with `grep`/`cpuset` filtering, and bash history expansion (`!!`, `sudo !!`).
  - Linux tooling: `ps`, `top`, `htop` (interactive), `systemctl` / `journalctl`, `dmesg`, `netstat`, `lsof`, `pstree`, `ping`, `traceroute`, `iftop`, `nload`, `watch`, `vmstat`, `iostat`, `neofetch`, `whois`, `df` / `free` / `du`, `find` / `grep` / `stat` and more.
  - Fictional E-CORP utility `astsu` / `astu` (CS30 only) with series-inspired server status and archived directory listing.
  - Hidden commands, terminal Easter eggs, a passwordless secret user with a private home directory, and UI preview cheats for checking achievement/ending screens (`IWANTACHIEVEMENT`, `IWANTENDING` — case-sensitive, do not alter progress).
  - `apt-get install feelings` joke with a staged installation sequence and a `dpkg` failure.

- **CS30 — E-CORP node (2015)**
  - Top-tier 2015 hardware profile (`Dell PowerEdge R730xd`, dual Xeon E5-2699 v3, 512 GB RAM, NVMe storage), Debian 8.2 (jessie), kernel 4.1, 14 systemd services including PostgreSQL, Redis, ledger engine, nginx gateway, Docker, rsyslog, chrony, fail2ban and the suspicious watchdog service.
  - `neofetch` output with a custom slanted **E-CORP** ASCII logo, aligned columns and red accent palette.

- **Gameplay & endings**
  - Four endings and five achievements (one per ending plus one secret speedrun achievement), unlocked through exploration, reading files and making a final choice.
  - Achievement unlocks are queued and shown one after another; the archive is stored separately from the resettable run state.
  - Endings and achievements use retro AMIGA/Turbo Vision styling; keyboard shortcuts (`R`, `E`) work in the ending dialog.
  - Optional stealth bonus tied to the filesystem watchdog service.

- **Retro UI, audio & effects**
  - **Guru Meditation (Amiga)**-style achievement toasts, **Borland Turbo Vision**-style ending dialog, MS-DOS-styled Elliot thought modal.
  - Compact centered **XMMS**-style player for `robottheme.mp3` on CS30: looping playback, play/pause, volume slider and LED meter; smooth fade-out before endings and automatic resume when returning to the terminal.
  - **MrRobot** heading font (`MR ROBOT.ttf`) used only for achievement and ending titles.
  - Reload-safe state: F5 keeps the current screen (ending dialog / free-roam terminal), restores the player and migrates older saves.

---

## Tech Stack

- **React 19** + **TypeScript**
- **Vite 8** (multi-page build: `/` and `/admin/`, relative base `./`)
- **Tailwind CSS v4** (`@tailwindcss/vite`) + custom CSS for retro themes
- **lucide-react** icons
- No backend, no external API calls — fully static and works offline

---

## Project Structure

```text
├── admin/
│   └── index.html                  # Direct /admin/ entry point for GitHub Pages & Vite
├── index.html                      # Public library portal entry point
├── public/
│   ├── 404.html
│   └── robots.txt
├── vite.config.ts                  # Relative base ('./') + multi-page build inputs
├── package.json
├── tsconfig.json
├── MR ROBOT.ttf                    # Required heading font asset (imported by CSS)
├── robottheme.mp3                  # Required CS30 theme track (imported by App)
├── src/
│   ├── App.tsx                     # Routing, transitions, persistence, audio, achievements
│   ├── index.css                   # Retro library theme, Turbo Vision / Guru / XMMS styles
│   ├── main.tsx
│   ├── data/
│   │   ├── books.json              # Catalog, Staff Picks, literary quotes, news
│   │   ├── servers.json            # LIB-WEB-01 and CS30 hardware, network, users
│   │   ├── services.json           # systemd units and journal logs for both servers
│   │   ├── users.json              # Staff directory / portal account data
│   │   ├── filesystems.json        # Virtual filesystems, permissions, logs, clues
│   │   └── story.json              # Endings, achievements, transitions, hidden replies
│   ├── engine/
│   │   ├── types.ts                # Core TypeScript types
│   │   ├── vfs.ts                  # Virtual filesystem, permissions, copy/remove/backup checks
│   │   ├── network.ts              # Interfaces, routes, traceroute, SSH verification
│   │   ├── auth.ts                 # Admin portal login verification
│   │   ├── parser.ts               # Shell tokenizer and sudo parser
│   │   ├── terminalEngine.ts       # Command execution, prompts, clues, cheats, pipelines
│   │   ├── systemCommands.ts       # ps/top, file tools, neofetch, apt-get, help
│   │   ├── systemd.ts              # systemctl and journalctl simulation
│   │   ├── debianDiagnostics.ts    # dmesg, netstat, lsof, live monitors, vmstat/iostat
│   │   ├── ping.ts                 # ping parsing and simulated replies
│   │   ├── story.ts                # Ending/achievement evaluation, HACKERMAN timer
│   │   ├── elliotThoughts.ts       # Stage-aware thoughts for the iddqd command
│   │   ├── libraryEasterEggs.ts    # Catalog secrets, visitor counter, weather reactions
│   │   ├── routing.ts              # Base-path / admin / 404 routing helpers
│   │   ├── gameState.ts            # localStorage persistence, migrations, resets
│   │   └── engine.test.ts          # node:test suite for core game logic
│   └── components/
│       ├── LibrarySite.tsx         # Legacy public portal UI & easter eggs
│       ├── LibraryLogo.tsx         # Library SVG seal
│       ├── AdminPortal.tsx         # Admin login, modules & achievements archive
│       ├── TerminalWindow.tsx      # VNC/SSH terminal, links, selection, matrix canvas
│       ├── XmmsPlayer.tsx          # XMMS-style music player
│       ├── NanoEditor.tsx          # Interactive nano clone
│       ├── HtopView.tsx            # Interactive htop view
│       ├── LiveMonitorView.tsx     # top/watch/iftop/nload live monitors
│       ├── EndingModal.tsx         # Turbo Vision ending dialog
│       ├── AchievementToast.tsx    # Guru Meditation achievement toast
│       ├── DosThoughtModal.tsx     # Elliot's Thoughts modal
│       ├── FsocietyHiddenPage.tsx  # Hidden /fsociety page
│       ├── HolidayGarland.tsx      # Header garland animation
│       ├── SnowfallOverlay.tsx     # Snowfall and brushable snowdrifts
│       ├── VisualEffectsLayer.tsx  # E-CORP transition backdrop
│       └── achievementPalette.ts   # Achievement/ending heading colors
├── .gitignore
├── metadata.json
└── README.md
```

> Full walkthrough and hint files are intentionally kept **outside** this repository to avoid spoilers.

---

## Getting Started

```bash
npm install
npm run dev          # Vite dev server on http://localhost:3000
npm run lint         # TypeScript check (tsc --noEmit)
npm run build        # Production build into dist/
npm run preview      # Preview production build
npx --yes tsx --test src/engine/engine.test.ts   # Engine test suite
```

**Important:** `MR ROBOT.ttf` and `robottheme.mp3` must stay in the repository root — Vite imports both directly and the build fails without them. `package-lock.json` is committed for reproducible builds.

---

## Deploying to GitHub Pages

`vite.config.ts` uses `base: './'` and builds two HTML entry points (`index.html` and `admin/index.html`), so the app works from any repository subpath, e.g. `https://<username>.github.io/<repo>/` and `https://<username>.github.io/<repo>/admin/` and even offline.

1. Build the static bundle:
   ```bash
   npm run build
   ```
2. Publish `dist/` either via **GitHub Actions** (`actions/upload-pages-artifact` with `path: dist`, then `actions/deploy-pages`) or to a `gh-pages` branch (for example `npx gh-pages -d dist`).
3. Open `https://<username>.github.io/<repo>/`.

`dist/` is ignored in git; keep it out of the main branch when deploying through Actions or a separate `gh-pages` branch.

---

## Persistence & Save Data

- `leave_me_here_arg_state_v1` — current run state (terminal history, VFS, services, endings, timer, etc.).
- `leave_me_here_arg_achievements_v1` — achievement archive, preserved across **Reset Progress**.
- `wcpl_snow_enabled` — snowfall preference.

Older saves are migrated on load (new services, renamed `readme.txt`, hidden user files, credential updates, 2015 CS30 metadata, etc.). A hard refresh (`Ctrl+F5`) or **Reset Progress** can be used to start a clean run.

---

## Known Limitations

- **Pure frontend simulation**: networking, logs, shells, processes and services are deterministic virtual models; there is no real SSH, VNC, backend or database.
- **Command coverage**: common commands and flags used in gameplay are implemented rather than the full GNU coreutils surface.
- **Static literary quotes presentation**: the media block is an in-browser slideshow/player so the game works offline without external media links.
- **Legacy library vs modern CS30**: `LIB-WEB-01` intentionally stays on its old 2009 Debian lenny configuration; CS30 models a 2015 E-CORP machine.
