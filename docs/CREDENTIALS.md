# API Credential Management (Admin)

Admins manage **multiple named API keys** for Replicate and fal.ai from **Admin → API Keys**. Keys are encrypted in the database and applied immediately — no server restart.

## Features

| Feature | Behavior |
|---------|----------|
| Multiple keys | Add several keys per provider with a custom name |
| Active key | Manually choose which key new jobs use |
| Test connection | Live status + balance/usage when the provider API supports it |
| Show / Copy | Full key only after Admin password re-authentication |
| Edit / Delete / Enable / Disable | Per-key controls (disable active key requires selecting another active key first) |
| Dates | Created and last-used timestamps |
| Jobs | Changing the active key does **not** alter existing jobs |
| Auto-rotate | **Never** — credit failures never switch keys |

## Security

| Rule | Behavior |
|------|----------|
| Encryption at rest | AES-256-GCM (`CREDENTIALS_ENCRYPTION_KEY`) |
| Default UI | Masked (`••••` + last 4) |
| Reveal | Requires Admin password; plaintext is not written to logs |
| Regular users | No access to Admin key APIs |
| Paid usage | Saving or activating a key never enables Allow Paid Generation |

## Admin UI

1. **Add key** — name + secret (tested before save)
2. **Set active** — used for new generations only
3. **Test connection** — updates status and balance display when available
4. **Show** (eye) / **Copy** — unlock with Admin password
5. **Edit / Enable / Disable / Delete**

## API (admin auth)

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/api/admin/api-keys` | List keys (masked) + active summary |
| `POST` | `/api/admin/api-keys` | `{ provider, name, value }` — test then create |
| `PATCH` | `/api/admin/api-keys/:id` | Update name and/or secret |
| `POST` | `/api/admin/api-keys/:id/activate` | Set active for provider |
| `POST` | `/api/admin/api-keys/:id/enable` | Enable |
| `POST` | `/api/admin/api-keys/:id/disable` | Disable (not allowed while active) |
| `POST` | `/api/admin/api-keys/:id/test` | Test stored key |
| `POST` | `/api/admin/api-keys/:id/reveal` | `{ password }` — return plaintext once |
| `DELETE` | `/api/admin/api-keys/:id` | Delete |

Legacy single-credential endpoints under `/api/admin/credentials` remain for compatibility; prefer `/api/admin/api-keys`.

## Environment

```env
CREDENTIALS_ENCRYPTION_KEY=
REPLICATE_API_TOKEN=
FAL_KEY=
```

`.env` keys are used only when no active Admin key exists for that provider. Legacy single credentials in `AppSettings` are migrated into the key vault on startup.

## In-flight jobs

When the active key changes, the previous token is retained in memory so **in-progress** jobs can keep polling. New jobs use the newly active key. Sticky `job.provider` / `job.model` are unchanged. There is no silent fallback to another key on credit exhaustion.
