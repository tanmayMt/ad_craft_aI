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
    ├── ReplicateProvider  (FLUX Kontext Pro, Seedance 2.5)
    └── FalProvider        (Nano Banana Edit, Kling 2.5 Turbo Pro)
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
- Paid usage requires Admin toggle and/or `REPLICATE_PAID_AUTHORIZED` / `FAL_PAID_AUTHORIZED`
- Insufficient credits pause new jobs and notify Admin — **manual** provider switch only

## Provider & model configuration

Admins manage routing in the dashboard (DB-backed). See [PROVIDER_CONFIGURATION.md](./PROVIDER_CONFIGURATION.md).

- Image and video providers can differ
- Catalog capabilities drive Studio options
- Existing jobs remain sticky on stored `provider` + `model`

## Secrets

All vendor keys (`REPLICATE_API_TOKEN`, `FAL_KEY`, Cloudinary) stay on the backend only. Admin responses mask secrets.
