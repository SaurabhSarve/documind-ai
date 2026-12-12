# DocuMind AI — Automated Demo Recording Guide

## 1. Required Services & Prerequisites

- **Node.js** `>= 20.0.0` and **npm** `>= 10`
- **MongoDB** running on `127.0.0.1:27017` (or `mongo` service via Docker Compose)
- **Qdrant** running on `127.0.0.1:6333` (`docker compose up -d qdrant` or `npm run docker:infra`)
- **Google Gemini API Key** configured in root `.env` (`GEMINI_API_KEY`)
- **Browser & Media Dependencies** (root `devDependencies`): `playwright`, `ffmpeg-static`, `ffprobe-static`, `tsx`, plus Chrome/Edge installed on the host

## 2. Startup Commands

1. Start infrastructure (Docker Desktop must be running):
   ```powershell
   npm run docker:infra
   ```
   *(If a local MongoDB service already occupies port `27017`, run `docker compose up -d qdrant`.)*

2. Build production bundles or start dev servers:
   ```powershell
   npm run build
   npm run dev
   ```

3. Verify services are healthy:
   - Backend Health: `http://localhost:4000/api/health` (`mongodb: connected`, `qdrant: connected`, `geminiConfigured: true`)
   - Frontend: `http://localhost:3000/`

## 3. Demo Account & Sample PDFs

- **Demo Account**: `scripts/record-demo.ts` automatically registers an isolated, timestamped demo user (`demo.atlas.<timestamp>@example.com`) via `/signup` so real user accounts are never touched. Optional overrides: `DEMO_USER_EMAIL` and `DEMO_USER_PASSWORD`.
- **Sample PDFs**: Generate synthetic Project Atlas fixtures into `./demo-pdfs/` (gitignored):
  ```powershell
  npm run demo:pdfs
  ```
  - **Document A (`demo-pdfs/project-atlas-prs-v1.pdf`)**: 3-page Product Requirements Specification (`Project Atlas`, Launch Date `15 March 2027`, Budget `$120,000`, Duration `12 weeks`, Tech Requirements, Milestone Table on Page 2, Risk Management on Page 3).
  - **Document B (`demo-pdfs/project-atlas-prs-v2.pdf`)**: 2-page Updated Product Requirements Specification (Revised Launch Date `30 March 2027`, Revised Budget `$135,000`, Duration `14 weeks`, change explanation, Updated Milestones Table on Page 2).

## 4. Browser Automation & Recording Command

With the frontend (`http://localhost:3000`) and backend (`http://localhost:4000`) running:

```powershell
npm run demo:record
```

What `scripts/record-demo.ts` executes:
1. Verifies `/api/health` and frontend `/` readiness.
2. Launches headless Chrome/Edge (`PLAYWRIGHT_CHANNEL` override supported) at `1920x1080` with Playwright video recording enabled.
3. Walks through all 9 scenes: Landing intro -> Signup & Dashboard -> Upload Document A -> Inline PDF Preview -> Grounded Q&A (`$120,000`, `15 March 2027`, Page 2 Beta Release milestone table) & clickable `[1]`/`[2]` citations -> Insufficient-evidence refusal (`CEO's home address`) -> Upload Document B (`v2`) & verify `v1` `superseded` -> Revised Q&A (`$135,000`, `30 March 2027`) -> Permanent document deletion -> Closing Dashboard & Settings diagnostics.
4. Transcodes raw WebM to `1920x1080` 30 FPS H.264 MP4 via `ffmpeg-static` and validates stream metadata via `ffprobe-static`.

## 5. Output Artifacts

- **Demo Video**: `artifacts/demo/DocuMind_AI_Demo.mp4` (kept local; `artifacts/` is excluded in `.gitignore`)
- **Scene Screenshots**: `artifacts/demo/screenshots/01-landing.png` through `10-closing-settings.png`

## 6. Troubleshooting & Known Limitations

- **Bundled `chrome-headless-shell.exe` `spawn UNKNOWN` on Windows**: `launchDemoBrowser()` automatically falls back to system `chrome` or `msedge` channels (`PLAYWRIGHT_CHANNEL=msedge` can force Edge).
- **Audio**: The automated recording is a clean silent UI demonstration (`audio: none`)—no synthetic voiceover is added.
- **Gemini Free Tier Quotas**: Default `gemini-3.5-flash-lite` keeps latency under ~1.5s per turn with higher Free Tier allowance than `gemini-4-hydrogen` (20 RPD). If rate-limited (`429`), wait briefly before re-running.
