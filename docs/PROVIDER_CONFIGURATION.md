# AI Provider & Model Configuration

Admin Dashboard is the **single source of truth** for AI providers, models, paid authorization, Free Only Mode, API credentials, and generation limits. Changes persist in PostgreSQL and apply **immediately** to new jobs — no server restart and no `.env` edits.

## Admin UI — AI Management Dashboard

Open **Admin**. The page is organized into six tabs:

| Tab | Purpose |
|-----|---------|
| **Overview** | Usage snapshot, estimated costs (not invoices), active image/video stacks, connection & credit status, quick actions |
| **AI Providers** | Separate Image and Video cards; paid toggles; Free Only Mode; free/prepaid credit status |
| **AI Models** | Searchable catalog; **+ Add New Model** wizard |
| **API Keys** | Multiple named keys per provider — active selection, test, show/copy after re-auth, enable/disable |
| **Usage & Limits** | Default user limits, global caps, overrides, emergency pause |
| **Activity Logs** | Human-readable configuration audit (admin-only) |

### Provider switching rules

1. Image and video providers are configured independently.
2. Model dropdowns only list models for the selected provider.
3. Switching providers restores that provider’s last saved models (or verified defaults).
4. Replicate model IDs are never applied to fal.ai (and vice versa).
5. Enabling paid usage requires **explicit Admin confirmation**.
6. Paid usage never auto-enables; free accounts never rotate.

## Paid authorization (Admin only)

| Rule | Behavior |
|------|----------|
| Source of truth | Admin `AppSettings` (`replicatePaidAuthorized`, `falPaidAuthorized`, `freeOnlyMode`) |
| Effective paid | `!freeOnlyMode` **AND** Admin per-provider preference |
| Free Only Mode | See below — not a wholesale provider block |
| `.env` paid flags | **Not** used for runtime authorization (optional bootstrap seed on first settings create only) |
| Confirmation | UI confirms before enabling paid usage |
| Existing jobs | Sticky on `job.provider` + `job.model`; scenes preserved; failed scenes can be retried |

## Free Only Mode

When Free Only Mode is **on**:

| Rule | Behavior |
|------|----------|
| Goal | Use free credits, trial credits, or free generation allowances without enabling paid authorization |
| Provider selection | Admin may still switch Replicate ↔ fal.ai; normally-paid models stay selectable |
| Allow generation | Verified free/trial credits, unpaid catalog models (`pricing.paid === false`), or **safe Free Only attempts** when the official API cannot expose free balances |
| Replicate | Account API has **no** balance fields. Free Only **allows attempts**; if Replicate returns billing/insufficient-credit errors the job fails and paid usage is **not** enabled |
| fal.ai | Billing API exposes **prepaid USD** (not free trial). Prepaid **> 0** → blocked in Free Only so prepaid is never spent. Empty/unknown prepaid → attempt allowed until fal rejects for billing |
| Never charge intentionally | Free Only never flips paid flags or payment methods; prepaid on fal is blocked when detected |
| Display | Show only API-backed status (or “Unavailable via API”). **Never invent balances** |
| Scenes | Successful scenes stay preserved; failed scenes can be retried under the same Free Only rules |

Turn Free Only Mode **off** and enable per-provider paid authorization (with confirmation) to use prepaid/paid generation.

## Goals

- Configure image and video providers independently.
- Select verified models (FLUX Kontext Pro, MiniMax Video-01, Seedance 2.5, Nano Banana Edit, Kling 2.5 Turbo Pro, …).
- Add / enable / disable / remove custom model entries with validation.
- Test API connections before activation.
- Persist everything in PostgreSQL; apply immediately to **new** jobs.

## API (admin auth required)

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/api/admin/usage-dashboard` | Overview stats + routing |
| `GET` | `/api/admin/providers` | Routing, models, connections, credentials masks, paid status, free credit status, audit |
| `PATCH` | `/api/admin/providers/routing` | Update providers, models, paid flags, Free Only Mode |
| `POST` | `/api/admin/providers/:provider/test` | Connection test |
| `GET` / `POST` / `PATCH` / `DELETE` | `/api/admin/api-keys…` | Multi-key vault (preferred) |
| `GET` / `PUT` / `DELETE` | `/api/admin/credentials…` | Legacy single-credential endpoints |
| `GET` / `PUT` / `PATCH` / `DELETE` | `/api/admin/models…` | Catalog management |

## Data model

- `AppSettings` — routing, paid flags, Free Only Mode, encrypted credentials
- `AppSettings.providerModelPrefs` — per-provider `{ imageModelId, videoModelId }`
- `AiModelConfig` — catalog with capabilities + estimate-only pricing
- `ProviderConfigAudit` — append-only history (no raw secrets)

## Runtime application

1. `ensureProviderConfig()` seeds catalog and loads Admin routing into `runtime` via `configResolver`.
2. `clearProviderCache()` after saves so new jobs use updated keys/models/paid flags.
3. Studio reads `/api/generations/provider` for active capabilities, Free Only Mode, and free credit status.
4. Job create stores `provider` + `model`; pollers always use sticky job fields.
5. `assertGenerationAllowed` gates every new job and scene retry (`freeCredits.service` when Free Only is on).

## What `.env` is for

Server infrastructure only: `PORT`, `DATABASE_URL`, `JWT_SECRET`, `CREDENTIALS_ENCRYPTION_KEY`, Cloudinary, optional bootstrap defaults (`AI_PROVIDER`, model IDs, API tokens when Admin has not saved overrides). **Not** for runtime paid authorization.

See [CREDENTIALS.md](./CREDENTIALS.md).
