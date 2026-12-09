# AI Provider & Model Configuration

Admin Dashboard is the **single source of truth** for AI providers, models, paid generation, API credentials, and generation limits. Changes persist in PostgreSQL and apply **immediately** to new jobs — no server restart and no `.env` edits.

## Admin UI — AI Management Dashboard

| Tab | Purpose |
|-----|---------|
| **Overview** | Usage snapshot, estimated costs, active stacks, connection & credit status |
| **AI Providers** | Image/Video provider + model; **Allow Paid Generation** |
| **AI Models** | Searchable catalog; add custom models |
| **API Keys** | Multiple named keys; set active key per provider |
| **Usage & Limits** | Daily/monthly caps, overrides, emergency pause |
| **Activity Logs** | Configuration audit |

### Provider switching

1. Image and video providers are configured independently (Replicate or fal.ai).
2. Model dropdowns only list models for the selected provider.
3. Switching providers restores that provider’s last saved models.
4. No automatic provider fallback — Admin switches manually.

## Paid generation (one toggle)

| Rule | Behavior |
|------|----------|
| Setting | `AppSettings.paidGenerationAuthorized` |
| When **on** | Use available paid/prepaid balance on the selected provider’s **active** API key |
| When **off** | Only free/trial paths that cannot charge; block if a request could charge |
| Confirmation | Asked once when enabling in Admin — not on every generation |
| Insufficient credits | Pause new generations and notify Admin |
| Never | Auto-recharge accounts, rotate API keys, invent balances, or switch providers |

Official billing: Replicate Account API does **not** expose balances; fal billing may expose prepaid USD. UI shows API data only (or “Unavailable via API”).

## Goals

- Configure image and video providers independently.
- Select verified models; add custom models with validation.
- Persist everything in PostgreSQL; apply immediately to **new** jobs.
- Preserve existing jobs and successful scenes.

## API (admin auth required)

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/api/admin/providers` | Routing, models, paid flag, credits, audit |
| `PATCH` | `/api/admin/providers/routing` | Update providers, models, `paidGenerationAuthorized` |
| `GET` / `POST` / … | `/api/admin/api-keys…` | Multi-key vault |

## Runtime

1. `ensureProviderConfig()` loads Admin routing into `runtime`.
2. New jobs use the selected provider + active key; billing gated by `usageAuthorization.service`.
3. Job create stores `provider` + `model`; pollers stay sticky.
4. App daily/monthly limits still apply separately from provider billing.

See [CREDENTIALS.md](./CREDENTIALS.md).
