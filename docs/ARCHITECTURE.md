# AdCraft AI — Provider-Agnostic Architecture

## Goals

- Swap AI vendors with an environment variable (`AI_PROVIDER`).
- Keep frontend, HTTP routes, and PostgreSQL schema free of vendor-specific branching.
- Keep in-flight / historical jobs on the provider that created them (stickiness).
- Persist durable media in Cloudinary.
- Protect spend with generation limits and explicit paid-provider authorization.

## Layers

```
Frontend (React)
    │  /api/generations  (provider-agnostic)
    ▼
Express controllers / services
    │  getDefaultProvider() for NEW jobs
    │  getProvider(job.provider) for EXISTING jobs
    ▼
AiProviderAdapter interface
    ├── ReplicateProvider  (FLUX Kontext Pro, Seedance 2.5; Admin or env token)
    ├── FalProvider        (Nano Banana Edit, Kling 2.5 Turbo Pro; Admin or env key)
    ├── GeminiProvider     (chat, image, video, TTS via official GenAI SDK)
    └── RunwareProvider    (REST image/video when configured)
    ▼
PostgreSQL GenerationJob (Prisma/Neon) + Cloudinary assets
```

## Common adapter contract

Each provider implements:

| Method | Purpose |
|--------|---------|
| `generateImage(input)` | Submit async image job → `{ externalRequestId, model, status }` |
| `generateVideo(input)` | Submit async video job → same shape |
| `getJobStatus(id, ctx)` | Normalized status |
| `getJobResult(id, ctx)` | Normalized output URLs |

Statuses are normalized to: `queued | processing | succeeded | failed | canceled`.

## Job stickiness

`GenerationJob.provider` and `GenerationJob.model` are written at submit time.
Polling always loads `getProvider(job.provider)`, never the current `AI_PROVIDER`.

## Cost controls

- Daily / monthly image & video limits (`UsageCounter`)
- Max concurrent jobs per user
- Rate limits on `/api/generations`
- Idempotent `clientRequestId` to prevent duplicate submits
- Single Admin toggle `paidGenerationAuthorized`; selected provider + active API key only (no auto fallback)
- When paid is off, only free/trial paths that cannot charge; balances never invented
- Insufficient credits pause new jobs and notify Admin — **manual** provider switch only; successful scenes stay preserved for retry

## Provider & model configuration

Admins use the **AI Management** dashboard (Overview, Providers, Models, API Keys, Usage & Limits, Activity Logs). See [PROVIDER_CONFIGURATION.md](./PROVIDER_CONFIGURATION.md).

- Image and video providers can differ; per-provider model prefs prevent cross-vendor ID reuse
- Catalog capabilities drive Studio options
- Usage dashboard exposes separate active image/video routing (not a single env provider label)
- Final videos and provider scene/API request counts are tracked separately
- Existing jobs remain sticky on stored `provider` + `model`

## Secrets & configuration resolver

All vendor keys stay on the backend only. **`config/configResolver.js`** is the single priority path:

1. Admin Configuration (`AppSettings`, AES-256-GCM when stored)  
2. Environment Default (`.env`) only when no Admin override exists  

Factory adapters, TTS/music, polling, and Admin APIs all use this resolver. Admin Dashboard is the source of truth for providers, models, and paid generation; `.env` is infrastructure + bootstrap defaults only. Billing gates live in `usageAuthorization.service.js`. Credit failure never silently swaps keys or providers. See [CREDENTIALS.md](./CREDENTIALS.md) and [PROVIDER_CONFIGURATION.md](./PROVIDER_CONFIGURATION.md).
