# AI Provider & Model Configuration

Admin-only workflow for switching Replicate / fal.ai and models **without** editing `.env`, changing code, or restarting the server.

## Goals

- Configure image and video providers independently.
- Select verified models (FLUX Kontext Pro, MiniMax Video-01, Seedance 2.5, Nano Banana Edit, Kling 2.5 Turbo Pro, …).
- Add / edit / enable / disable / remove custom model entries (with validation).
- Test API connections before activation.
- View pricing estimates, duration, audio, input types, and resolution from the catalog.
- Enable or disable paid API usage explicitly.
- Persist everything in PostgreSQL; apply immediately to **new** jobs.
- Keep **existing** jobs sticky on `job.provider` + `job.model`.
- Never auto-switch to a paid provider or rotate free accounts on credit failure.

## Admin UI

Open **Admin → AI Provider & Model Configuration**:

1. Optionally **Test Replicate** / **Test fal.ai** (auth check only — no generation spend).
2. Choose **image provider** and **video provider**.
3. Choose **image model** and **video model** from enabled catalog rows.
4. Toggle **Enable paid Replicate usage** / **Enable paid fal.ai usage** as required.
5. Paste API secrets only when rotating keys (masked in responses; never sent to the frontend after save).
6. Click **Save provider routing**.

On insufficient credits, the credit alert remains. After topping up (or deciding to use another configured provider), the admin switches routing **manually**.

## API (admin auth required)

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/api/admin/providers` | Full dashboard: routing, models, connections, audit |
| `PATCH` | `/api/admin/providers/routing` | Update providers, models, paid flags, secrets |
| `POST` | `/api/admin/providers/:provider/test` | Connection test (`replicate` \| `fal`) |
| `GET` | `/api/admin/models` | List catalog |
| `PUT` | `/api/admin/models` | Upsert model |
| `PATCH` | `/api/admin/models/:id/enabled` | Enable / disable |
| `DELETE` | `/api/admin/models/:id` | Remove custom (not verified) models |

## Data model

- `AppSettings` — `imageProvider`, `videoProvider`, `activeImageModelId`, `activeVideoModelId`, `replicatePaidAuthorized`, `falPaidAuthorized`, `replicateApiToken`, `falApiKey`
- `AiModelConfig` — catalog row with `capabilities` + `pricing` JSON
- `ProviderConfigAudit` — append-only change history

Verified models are seeded from `backend/src/providers/modelCatalog.js` (official docs). Capabilities are **not assumed**: MiniMax does not claim native 29s or audio; Seedance does for 4–30s + `generate_audio`.

## Runtime application

1. `ensureProviderConfig()` on boot seeds the catalog and loads routing into `runtime`.
2. `clearProviderCache()` after routing updates so the next `getDefaultProviderForKind()` uses new keys/models.
3. Studio reads `/api/generations/provider` which exposes active model capabilities (durations, audio, resolutions, text-to-video, etc.).
4. Job create stores `provider` + `model`; pollers always call `getProvider(job.provider)` with `context.model = job.model`.

## Env fallback

`AI_PROVIDER`, `REPLICATE_*`, `FAL_*`, and `*_PAID_AUTHORIZED` remain valid bootstraps. Database values override them for new jobs after Admin save. Env is still used when DB fields are empty.
