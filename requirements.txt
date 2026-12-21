# FoundersIntel — Project Requirements
# NOTE: FoundersIntel is a Node.js / TypeScript full-stack app (not Python).
# This file lists system runtimes, Docker services, optional local AI models,
# and pinned frontend/backend dependencies for reproducible local setup.

# ---------------------------------------------------------------------------
# 1. System Prerequisites
# ---------------------------------------------------------------------------
node>=20.0.0                 # 22 LTS recommended
npm>=10.0.0
docker-desktop>=4.0.0        # Required for PostgreSQL (pgvector), Redis, Mailpit
git>=2.40.0
modern-browser>=chrome-111   # Required for View Transitions API & Web Speech API

# ---------------------------------------------------------------------------
# 2. Docker Services (docker-compose.yml, project name: foundersintel)
# ---------------------------------------------------------------------------
pgvector/pgvector:pg16       # Port 5433 -> 5432 (DB/User: foundersintel)
redis:7-alpine               # Port 6379 -> 6379
axllent/mailpit:latest       # Ports 1025 (SMTP), 8025 (Web UI)

# ---------------------------------------------------------------------------
# 3. Optional Local AI Models (Ollama — RTX 3050 6GB target, Rs 0 cost)
#    Alternatively set AI_PROVIDER=gemini or groq in server/.env
# ---------------------------------------------------------------------------
ollama>=0.3.0
ollama-model:llama3.2:3b           # Conversational chat (~2.0 GB VRAM)
ollama-model:qwen2.5:3b            # Structured JSON & reasoning (~1.9 GB VRAM)
ollama-model:nomic-embed-text      # 768-dim RAG embeddings (~274 MB VRAM)

# ---------------------------------------------------------------------------
# 4. Frontend Dependencies (root package.json -> npm install)
# ---------------------------------------------------------------------------
react@^18.3.1
react-dom@^18.3.1
react-router-dom@^6.30.6
@tanstack/react-query@^5.108.7
tailwindcss@^4.3.5
@tailwindcss/vite@^4.3.5
recharts@^2.15.2
lucide-react@^0.487.0
next-themes@^0.4.6
socket.io-client@^4.8.4
sonner@^2.0.3
react-hook-form@^7.55.0
zod@^3.25.76
cmdk@^1.1.1
class-variance-authority@^0.7.1
clsx@*
tailwind-merge@*
motion@*
vaul@^1.1.2
embla-carousel-react@^8.6.0
react-day-picker@^8.10.1
react-resizable-panels@^2.1.7
input-otp@^1.4.2
@radix-ui/react-accordion@^1.2.3
@radix-ui/react-alert-dialog@^1.1.6
@radix-ui/react-aspect-ratio@^1.1.2
@radix-ui/react-avatar@^1.1.3
@radix-ui/react-checkbox@^1.1.4
@radix-ui/react-collapsible@^1.1.3
@radix-ui/react-context-menu@^2.2.6
@radix-ui/react-dialog@^1.1.6
@radix-ui/react-dropdown-menu@^2.1.6
@radix-ui/react-hover-card@^1.1.6
@radix-ui/react-label@^2.1.2
@radix-ui/react-menubar@^1.1.6
@radix-ui/react-navigation-menu@^1.2.5
@radix-ui/react-popover@^1.1.6
@radix-ui/react-progress@^1.1.2
@radix-ui/react-radio-group@^1.2.3
@radix-ui/react-scroll-area@^1.2.3
@radix-ui/react-select@^2.1.6
@radix-ui/react-separator@^1.1.2
@radix-ui/react-slider@^1.2.3
@radix-ui/react-slot@^1.1.2
@radix-ui/react-switch@^1.1.3
@radix-ui/react-tabs@^1.1.3
@radix-ui/react-toggle@^1.1.2
@radix-ui/react-toggle-group@^1.1.2
@radix-ui/react-tooltip@^1.1.8

# Frontend Dev / Test Dependencies
vite@6.3.5
@vitejs/plugin-react-swc@^3.10.2
typescript@^5.9.3
eslint@^10.17.0
eslint-plugin-react-hooks@^7.1.1
eslint-plugin-react-refresh@^0.5.8
typescript-eslint@^8.76.0
prettier@^3.10.3
vitest@^3.2.7
jsdom@^29.1.1
@testing-library/react@^16.3.3
@testing-library/jest-dom@^6.9.1
@playwright/test@^1.66.0

# ---------------------------------------------------------------------------
# 5. Backend Dependencies (server/package.json -> npm --prefix server install)
# ---------------------------------------------------------------------------
fastify@^5.2.1
@fastify/cookie@^11.0.2
@fastify/cors@^10.0.2
@fastify/helmet@^13.0.1
@fastify/multipart@^9.0.3
@fastify/rate-limit@^10.2.2
@fastify/swagger@^9.4.2
@fastify/swagger-ui@^5.2.2
@prisma/client@^6.4.1
@node-rs/argon2@^2.0.2
jsonwebtoken@^9.0.2
ioredis@^5.5.0
nodemailer@^6.10.0
socket.io@^4.8.1
dotenv@^16.4.7
zod@^3.24.2

# Backend Dev / Test Dependencies
prisma@^6.4.1
tsx@^4.19.3
typescript@^5.9.3
vitest@^3.2.0
@types/jsonwebtoken@^9.0.9
@types/node@^22.13.10
@types/nodemailer@^6.4.17

# ---------------------------------------------------------------------------
# 6. Quick Bootstrap Commands
# ---------------------------------------------------------------------------
# docker compose up -d --wait
# npm install
# npm --prefix server install
# npm --prefix server run prisma:generate
# npm --prefix server run prisma:push
# npm --prefix server run prisma:seed
# npm --prefix server run prisma:seed-datasets
# npm --prefix server run dev   # http://localhost:4000
# npm run dev                   # http://localhost:3000
