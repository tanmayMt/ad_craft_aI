# Feature Implementation Status

Status is based on code present in this workspace and tests that can run without paid provider calls. Live Gemini/fal/Replicate/Runware generations were not executed during this pass.

| Area | Status | Notes |
|---|---|---|
| Studio image/video, history, admin providers/keys/limits | Completed previously | Preserved |
| Unified chat + intent routing | Implemented | Gemini classify used only when a key exists and paid generation is authorized; otherwise heuristic routing. Chat jobs use capability routing and optional same-provider model selection. |
| Gemini chat/image/video/TTS adapters | Implemented | Model IDs are defaults; Admin discovery uses `models.list`. Recovered registry shows `gemini-3.5-flash-lite` and `gemini-3.1-flash-lite-image` previously verified |
| Runware adapter | Implemented | Requires Admin/env key; video model is empty until Admin sets a verified ID |
| Credit wallet | Implemented | Uses recovered `CreditWallet` / reservation tables |
| Plans and Razorpay | Implemented | Existing recovered plans kept. Checkout requires test keys. Frontend success is not treated as paid |
| Queues | Partial | PostgreSQL jobs + in-process poller always. BullMQ starts only when `REDIS_URL` is set |
| SSE progress | Implemented | Authenticated fetch stream for generation jobs. Users can cancel queued or processing jobs. |
| Templates | Implemented | Seeded prompts route through chat capabilities |
| Admin console expansion | Implemented | Business, users, plans, packages, credits, payments, routing, wallets, pricing, profit, templates |
| Promotions / referrals | Partial | Signup promo credits exist. Referral codes are not enabled |
| Credit expiry | Implemented | Unused promotional grants older than 365 days can expire down to remaining wallet balance |
| Docs | Updated | See sibling docs |

Do not treat estimated provider costs as invoices, and do not treat estimated contribution as net profit.
