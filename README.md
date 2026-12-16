# AdCraft AI

Multi-user AI creation platform with unified chat, studio generation, credits, and a provider-agnostic backend.

Switch AI vendors by changing `AI_PROVIDER` — no application code changes, and no frontend or schema changes.

## Providers

| | Replicate (default) | fal.ai |
|---|---|---|
| **Image** | FLUX Kontext Pro | Nano Banana Edit |
| **Video** | ByteDance Seedance 2.5 | Kling 2.5 Turbo Pro |
| **Env** | `AI_PROVIDER=replicate` | `AI_PROVIDER=fal` |
| **Key** | `REPLICATE_API_TOKEN` (shared for image + video) | `FAL_KEY` |
| **Model env** | `REPLICATE_IMAGE_MODEL` / `REPLICATE_VIDEO_MODEL` | `FAL_IMAGE_MODEL` / `FAL_VIDEO_MODEL` |
| **Paid auth** | Admin Dashboard (not `.env`) | Admin Dashboard (not `.env`) |

Default Replicate models (bootstrap via env; override anytime in Admin):

```env
REPLICATE_API_TOKEN=r8_...
REPLICATE_IMAGE_MODEL=black-forest-labs/flux-kontext-pro
REPLICATE_VIDEO_MODEL=bytedance/seedance-2.5
```

Both image and video use the **same** Replicate token. Official model input schemas are validated before submit. Insufficient credits and API errors are surfaced to the client — never replaced with mock media, and never auto-switched to fal.ai. **Allow Paid Generation** is a single Admin toggle (confirmed once when enabling).

### Seedance 2.5 video (4–30s, single request)

Studio video generation uses **ByteDance Seedance 2.5** by default: one Replicate prediction for the full clip (including **29s**), image-to-video or text-to-video, resolution (`480p` / `720p` / `4k`), aspect ratio (official enums; `adaptive` for image-to-video), and an **Enable Audio** toggle mapped to `generate_audio` (native dialogue via quoted speech in the prompt, SFX, and background music). Estimated $/sec cost is shown before submit. Async polling, preview, download, history, and daily/global limits are unchanged. Set `REPLICATE_VIDEO_MODEL` to switch models without code changes.

### Legacy multi-scene promo (non-Seedance)

When the active video model is not Seedance (e.g. MiniMax or fal Kling), Studio uses the multi-scene FFmpeg path (durations 5/10/15/20/29, optional TTS/music). Successful scenes are preserved on credit failures with **Retry Failed Scenes Only**.

Initial configuration uses **Replicate**. fal.ai can be activated without modifying code (see below).

## Architecture highlights

- Separate adapters: `backend/src/providers/replicate.provider.js` and `fal.provider.js`
- Shared interface: image / video submit, status, result
- Normalized statuses & output URLs for the API and UI
- PostgreSQL (Prisma / Neon) stores `provider`, `model`, `externalRequestId`, `status`, `outputUrls`, `cloudinaryUrls`
- Existing jobs keep their **original** provider after switching (`job.provider` stickiness)
- Cloudinary for durable media storage
- Async generation + background/status polling, error handling, retry / idempotency protection
- API keys only on the backend
- Generation limits to control spend
- **Never** auto-switches providers or enables paid usage
- **Never** runs chargeable jobs unless Admin has enabled Allow Paid Generation
- When paid is off, only free/trial paths that cannot charge (never invents balances)
- **Never** returns hardcoded or fake AI results
- Admin **AI Management** dashboard is the source of truth for providers, models, paid generation, credentials, and limits (applies immediately, no restart); see [docs/PROVIDER_CONFIGURATION.md](docs/PROVIDER_CONFIGURATION.md)

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for diagrams and contracts.

Platform docs:

- [Feature status](docs/FEATURE_STATUS.md)
- [Gemini](docs/GEMINI_INTEGRATION.md)
- [Credits and subscriptions](docs/CREDITS_AND_SUBSCRIPTIONS.md)
- [Admin console](docs/ADMIN_CONSOLE.md)
- [Environment setup](docs/ENVIRONMENT_SETUP.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Git recovery](docs/GIT_RECOVERY_REPORT.md)
- [Testing results](docs/TESTING_RESULTS.md)

## Quick start

### Prerequisites

- Node.js 20+
- PostgreSQL database (Neon recommended; same style as StockPulse)
- Replicate API token (for default provider)
- Cloudinary account (for uploads / durable outputs)

### 1. Environment

```bash
cd C:\RoleAutomation\ad_craft_aI
copy backend\.env.example backend\.env
```

Edit `backend/.env` with your Neon URLs (use an `adcraft` database):

```env
DATABASE_URL=postgresql://neondb_owner:...@...-pooler.../adcraft?sslmode=require
DIRECT_URL=postgresql://neondb_owner:...@.../adcraft?sslmode=require
AI_PROVIDER=replicate
REPLICATE_API_TOKEN=r8_...
CLOUDINARY_CLOUD_NAME=...
CLOUDINARY_API_KEY=...
CLOUDINARY_API_SECRET=...
JWT_SECRET=replace-me
```

### 2. Install, migrate & run

```bash
npm install
npm run prisma:migrate -w backend
npm run dev
```

- Frontend: http://localhost:5173
- API health: http://localhost:4000/api/health

Register a user in the UI, upload a product image, and generate.

### 3. Tests

```bash
npm test
```

## Switching providers (no code changes)

### Stay on Replicate (default)

```env
AI_PROVIDER=replicate
REPLICATE_API_TOKEN=your_token
```

Restart the backend.

### Activate fal.ai (Admin authorization required)

fal.ai is treated as a **paid** provider. Prefer switching in **Admin → AI Providers** (no restart). Optionally bootstrap with:

```env
AI_PROVIDER=fal
FAL_KEY=your_fal_key
```

Then enable **Allow paid fal.ai usage** in Admin (explicit confirmation). Existing jobs keep their stored `provider` when polled.

### Switch back to Replicate

```env
AI_PROVIDER=replicate
# You may leave FAL_* set; they are unused while replicate is active
```

Restart the backend.

> There is no automatic fallback between providers. If the active provider fails, the job is marked `failed` — the system will not silently bill another vendor.

## Generation limits

Defaults (also seed `AppSettings`):

| Variable | Default |
|---|---|
| `DAILY_IMAGE_LIMIT` | 20 |
| `DAILY_VIDEO_LIMIT` | 5 |
| `MONTHLY_IMAGE_LIMIT` | 200 |
| `MONTHLY_VIDEO_LIMIT` | 40 |
| `MAX_CONCURRENT_JOBS_PER_USER` | 3 |
| `USAGE_TIMEZONE` | `Asia/Kolkata` (midnight daily reset) |
| `ADMIN_EMAILS` | comma-separated admins |

Admins can change **daily image/video limits**, timezone, and replace the **Replicate API token** at runtime via `/admin` (or `PATCH /api/admin/settings`). Token values stay on the backend (responses are masked). Changing tokens or providers **never** deletes generation history or usage rows. Daily counters reset at midnight in `USAGE_TIMEZONE` by rolling the period key — past rows are retained. Provider rate limits (`PROVIDER_RATE_LIMIT`) and insufficient credits (`INSUFFICIENT_CREDITS`) are distinct from application limits (`APP_DAILY_LIMIT`). Free accounts are never auto-rotated.

Clients may also send `clientRequestId` to make create requests idempotent (retry protection).

## API (provider-agnostic)

| Method | Path | Notes |
|---|---|---|
| `POST` | `/api/auth/register` | Create account |
| `POST` | `/api/auth/login` | JWT |
| `GET` | `/api/auth/me` | Current user |
| `GET` | `/api/generations/provider` | Active provider + model names (no secrets) |
| `GET` | `/api/generations/usage` | Limit counters |
| `POST` | `/api/generations` | multipart: `type`, `prompt`, `image` (or `inputImageUrl`) |
| `GET` | `/api/generations` | List jobs |
| `GET` | `/api/generations/:id?refresh=1` | Fetch / poll status |

Response jobs always include normalized `status`, `provider`, `model`, `externalRequestId`, and output URL fields regardless of vendor.

## Project layout

```
ad_craft_aI/
  backend/prisma/          # PostgreSQL schema (Neon)
  backend/src/providers/   # adapters + factory + normalization
  backend/src/services/    # generation, cloudinary, limits
  frontend/                # React studio UI (provider-agnostic)
  docs/ARCHITECTURE.md
```

## Security notes

- Never put `REPLICATE_API_TOKEN`, `FAL_KEY`, or Cloudinary secrets in the frontend or commit them to git.
- Set a strong `JWT_SECRET` outside local development.
- Enable Allow Paid Generation only via Admin after explicit confirmation; keys are never auto-rotated.
