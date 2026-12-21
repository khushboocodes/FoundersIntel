# FoundersIntel — Founder & Investor Intelligence Platform

A full-stack, zero-cost (`₹0` / `$0` stack) SaaS operating workspace for early-stage startups to manage execution, forecast runway, model equity dilution, rehearse stage-calibrated VC pitches, and share live investor updates.

## Key Features

### Public Landing Page & Auth
- **Animated Storytelling Landing Page (`/`):** Permanently framed in **Ember Graphite Dark** with an architectural smoked-glass backdrop, auto-cycling 60fps orbital brain canvas (`IntelligenceOrbit`), interactive signal cascade (`SignalCascade`), full services catalog, draggable workflow stage (`WorkspacePlayground`), and count-up reference dataset metrics (`260+` investors, `500` funding rounds, `21` SaaS benchmarks).
- **Auth & Onboarding (`/login`, `/signup`):** Self-hosted Argon2id + JWT + rotating `httpOnly` refresh cookies, email verification, password reset codes, one-click **Demo Access (`Use`)** autofill button, and a **directional vertical shutter-wipe** dark/light theme toggle (View Transitions API).

### Core Workspace (12 Consolidated Navigation Items)
- **Dashboard (`/dashboard`):** Live KPIs, burn & revenue charts, stage-calibrated comparison badges (`vs {stage} benchmarks`), and real-time updates over Socket.IO.
- **Command Center (`/command-center`):** Portfolio health switcher, 5 health pillars, company OKRs / Key Results / check-ins, board meetings with auto-generated board packs, and strategic decision logs.
- **Tasks (`/tasks`) & Teams (`/teams`):** Kanban execution board with role-based permissions, team directory, and audit-logged mutations.
- **Finance Hub (`/cfo`):** Tabs for **AI CFO** (Base/Upside/Downside forecasts, what-if scenarios, automated P&L / Cash Flow / Balance Sheet, benchmark-aware risk alerts), **Analytics & records**, and **Budget allocation**.
- **Fundraising Hub (`/funding`):** Tabs for **Rounds & directory** (with round filter + curated 260+ Global/India VC directory & 500 historical benchmark rounds) and **Cap table & data rooms** (dynamic cap table, SAFEs/convertibles, dilution simulator, expiring watermarked data rooms, due diligence checklist).
- **Pitch Desk (`/pitch-desk`):** Investor-ready pitch narrative, slide versioning, and valuation growth view.
- **Pitch Practice (`/pitch-simulator`):** Viewport-fitted multi-turn VC partner interview with stage-specific question banks (`pre-seed`, `seed`, `series-a`, `growth`), last-4-turn memory, weak-point rubric (`Strong points`, `Missed points`, `Verdict`), targeted non-repeating follow-ups, voice input/TTS, and saved history.
- **Investor View (`/investor-view` & public `/investor/:shareToken`):** Live read-only investor transparency portal with tracked public share links.
- **Company DNA Hub (`/startup-dna`):** Business model & unit economics paired with benchmark-backed readiness scoring.
- **AI Lab Hub (`/ai-assistant`):** Viewport-fitted **AI Co-Founder** with real-time word-by-word **SSE streaming** (`POST /api/v1/ai/conversations/:id/stream`) and **Intel Lab** (Ask Anything with citations, Scenario Lab, Predictive Startup Radar, Decision Memos, Feedback loop).
- **Settings Hub (`/settings`):** Profile/organization management, security audit logs, and built-in sandbox **Billing & plans** (HMAC-signed webhook flow).
- **Global Support Widget:** Floating help chat available on every authenticated route.

## Themes & Design System
- **Ember Graphite Dark (Default & Landing Page):** `#0f0f10` sidebar, `#141415` page, `#19191b` card, `#232325` raised surfaces, hairline borders, `IBM Plex Sans` + `IBM Plex Mono` (`tabular-nums`), and content-only chart hues.
- **Warm Sunlit Paper Light (Auth & App):** `#fcfbf8` background, `#f5f2eb` sidebar/alternating bands, `#ffffff` crisp cards, warm hairline borders, and saturated semantic/chart hues.
- **Theme Switch Animation:** Directional vertical shutter wipe (`theme-shutter-down` for light, `theme-shutter-up` for dark) with `prefers-reduced-motion` support and CSS fallback.
- **Branding:** Custom flat single-color geometric **`F.`** SVG mark (`src/components/Logo.tsx`) and matching favicon (`public/favicon.svg`).

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, TypeScript, Vite 6, Tailwind CSS v4, Radix UI, Recharts, React Router v6, TanStack Query v5, Socket.IO Client, `next-themes`, Lucide Icons |
| **Backend** | Node.js (20+/22 LTS), Fastify 5 (TypeScript modular monolith), Zod, Swagger/OpenAPI, Socket.IO, SSE streaming, Argon2id, JWT, Nodemailer |
| **Database & Infra** | PostgreSQL 16 (`pgvector/pgvector:pg16`), Prisma ORM 6, Redis 7, Mailpit (local SMTP testing), Docker Compose (`name: foundersintel`) |
| **Hybrid Zero-Cost AI** | Local **Ollama** (`llama3.2:3b` chat, `qwen2.5:3b` JSON reasoning, `nomic-embed-text` 768-dim embeddings) or deployed free-tier **Gemini** (`gemini-2.5-flash` / `text-embedding-004`) / **Groq** via `AI_PROVIDER` in `server/.env` |
| **Testing & Tooling** | Vitest, Testing Library, Playwright E2E, ESLint, Prettier, GitHub Actions CI |

## Architecture & Diagrams

### 1. System Architecture
```mermaid
flowchart TB
  subgraph Client["Frontend (React 18 + Vite 6 + Tailwind v4)"]
    LP["Animated Landing Page (/)"]
    AUTH["Auth & Onboarding (/login, /signup)"]
    APP["Workspace Shell (12 Consolidated Modules)"]
    PUB["Public Share Views (/investor/:token)"]
  end

  subgraph API["Backend (Fastify 5 Modular Monolith — :4000)"]
    MW["Auth (Argon2id + JWT) & Tenant RBAC Middleware"]
    V1["Core API (/api/v1/*)"]
    V2["Intelligence API (/api/v2/*)"]
    RT["Socket.IO (Real-Time Sync) & SSE (AI Streaming)"]
    GW["Hybrid Zero-Cost AIGateway"]
  end

  subgraph Infra["Docker Infrastructure (project: foundersintel)"]
    PG[("PostgreSQL 16 + pgvector (:5433)")]
    RD[("Redis 7 (:6379)")]
    MP["Mailpit SMTP (:1025 / :8025)"]
    FS["Local File Storage (./uploads)"]
  end

  subgraph AI["AI Providers (Switched via AI_PROVIDER)"]
    OL["Ollama Local (llama3.2:3b, qwen2.5:3b, nomic-embed-text)"]
    GM["Gemini Free Tier (gemini-2.5-flash, text-embedding-004)"]
    GQ["Groq Free Tier Fallback"]
  end

  Client -->|REST / Cookies| MW
  APP <-->|WebSocket & SSE| RT
  MW --> V1
  MW --> V2
  V1 --> PG
  V2 --> PG
  V1 --> RD
  V1 --> MP
  V1 --> FS
  V1 --> GW
  V2 --> GW
  GW --> OL
  GW --> GM
  GW --> GQ
```

### 2. Auth & Multi-Tenant Request Flow
```mermaid
sequenceDiagram
  actor U as User (Browser)
  participant W as React App (:3000)
  participant A as Fastify API (:4000)
  participant D as PostgreSQL (pgvector)

  U->>W: Sign in (email + password)
  W->>A: POST /api/v1/auth/login
  A->>D: Verify Argon2id hash & load memberships
  A-->>W: JWT Access Token + httpOnly Refresh Cookie
  W->>A: API request (Bearer JWT + X-Organization-Id)
  A->>A: Validate JWT, organization membership & RBAC permission
  A->>D: Execute tenant-scoped query & record audit event
  D-->>A: Scoped data
  A-->>W: JSON response (+ Socket.IO refresh event on mutations)
```

### 3. Hybrid AI & Real-Time SSE Streaming Flow
```mermaid
flowchart LR
  IN["Founder Prompt / Pitch Answer"] --> CTX["Tenant-Scoped Context Retrieval"]
  CTX --> PGV[("PostgreSQL Metrics + pgvector (768-dim)")]
  PGV --> PR["Prompt Builder (v2 Rubric / Co-Founder)"]
  PR --> GW["AIGateway (generateCompletionStream)"]
  GW -->|"AI_PROVIDER=ollama"| OL["Ollama NDJSON Stream"]
  GW -->|"AI_PROVIDER=gemini"| GM["Gemini SSE Stream"]
  GW -->|"AI_PROVIDER=groq"| GQ["Groq SSE Stream"]
  GW -->|"Offline / Error"| FB["Deterministic Signal-Aware Fallback"]
  OL --> SSE["SSE Tokens (event: token -> event: done)"]
  GM --> SSE
  GQ --> SSE
  FB --> SSE
  SSE --> UI["Live UI + Persisted ai_messages / ai_evaluations"]
```

### 4. Product Module Map
```mermaid
flowchart LR
  FI["FoundersIntel"]

  FI --> PUB["Public"]
  PUB --> P1["Landing Page (/)"]
  PUB --> P2["Auth (/login, /signup)"]
  PUB --> P3["Investor Share (/investor/:token)"]

  FI --> CORE["Core"]
  CORE --> C1["Dashboard"]
  CORE --> C2["Command Center (OKRs, Board)"]
  CORE --> C3["Tasks (Kanban)"]
  CORE --> C4["Teams"]

  FI --> CAP["Capital & Strategy"]
  CAP --> S1["Finance Hub (AI CFO, Analytics, Budget)"]
  CAP --> S2["Fundraising Hub (Rounds, Directory, Cap Table, Data Rooms)"]
  CAP --> S3["Pitch Desk"]
  CAP --> S4["Pitch Practice (Multi-Turn VC Q&A)"]
  CAP --> S5["Investor View"]
  CAP --> S6["Company DNA Hub (Unit Economics, Readiness)"]

  FI --> WS["Workspace"]
  WS --> W1["AI Lab Hub (Co-Founder SSE, Intel Lab)"]
  WS --> W2["Settings Hub (Profile, Audit, Billing)"]
```

## Prerequisites
See [`requirements.txt`](./requirements.txt) for the complete system, container, AI model, and package requirements list.

Quick minimums:
- Node.js `>=20.x` (`22 LTS` recommended) & npm `>=10.x`
- Docker Desktop (for PostgreSQL + `pgvector`, Redis, Mailpit)
- Optional: Ollama (for local zero-cost AI on RTX 3050 6GB or similar)

## Local Setup & Run

### 1. Start Infrastructure (Docker)
```bash
docker compose up -d --wait
```
Starts Compose project **`foundersintel`** with healthy containers:
- `foundersintel-postgres` (`localhost:5433`, DB/user: `foundersintel`)
- `foundersintel-redis` (`localhost:6379`)
- `foundersintel-mailpit` (`localhost:1025` SMTP / `http://localhost:8025` Web UI)

### 2. Install Dependencies
```bash
npm install
npm --prefix server install
```

### 3. Configure Environment
Copy `server/.env.example` to `server/.env` (already preconfigured for local Docker defaults):
```bash
cp server/.env.example server/.env
```
Key variables in `server/.env`:
- `DATABASE_URL=postgresql://foundersintel:foundersintel_dev_password@localhost:5433/foundersintel?schema=public`
- `AI_PROVIDER=ollama` *(or `gemini` / `groq` for deployed free-tier keys)*
- `OLLAMA_CHAT_MODEL=llama3.2:3b`, `OLLAMA_REASONING_MODEL=qwen2.5:3b`, `OLLAMA_EMBEDDING_MODEL=nomic-embed-text`
- `BILLING_PROVIDER=sandbox`

### 4. Push Schema & Seed Data
```bash
npm --prefix server run prisma:generate
npm --prefix server run prisma:push
npm --prefix server run prisma:seed
npm --prefix server run prisma:seed-datasets
```

### 5. Run Backend & Frontend
Terminal 1 (API server — `http://localhost:4000`, OpenAPI docs at `/docs`):
```bash
npm --prefix server run dev
```

Terminal 2 (Web app — `http://localhost:3000`):
```bash
npm run dev
```

### Demo Credentials
Use the one-click **`Use`** button on `/login`, or enter manually:
- **Founder Demo:** `demo@foundersintel.com` / `demo123`
- **Investor Demo (read-only):** `investor@sequoiacap.example` / `demo123`

## Verification & Quality Commands
```bash
# Backend
npm --prefix server run typecheck
npm --prefix server run build
npm --prefix server test

# Frontend
npm run typecheck
npm run lint
npm test
npm run build
```

## Database Backup & Restore (Windows PowerShell)
```powershell
.\scripts\backup-db.ps1
.\scripts\restore-db.ps1 -BackupFile .\backups\foundersintel-<timestamp>.sql
```

## Requirements
- [`requirements.txt`](./requirements.txt) — Complete runtime, Docker, AI model, and package requirements

## Author
**Khushboo Khator** (`khushboocodes`)

## License
Released under the [MIT License](./LICENSE) — Copyright (c) 2026 Khushboo Khator (`khushboocodes`).
