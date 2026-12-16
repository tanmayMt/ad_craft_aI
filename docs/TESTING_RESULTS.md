# Testing Results

Paid image/video provider calls were not made during this implementation pass. Chat, wallet, plans, templates, admin tabs, and mobile navigation were checked in the running app.

Automated tests cover:

- Intent heuristics and Gemini token parsing
- Lowest-plan margin math
- Razorpay checkout and webhook HMAC verification
- Existing studio tests (secrets, catalog, usage authorization, promo credit failure)

Run:

```bash
npm test
npm run build
```

Verified in the running app:

- Existing admin session
- Gemini chat reply in the unified interface
- Recovered wallet, plans, templates, conversation history
- Admin overview, business analytics, users, plans, packages, routing, models, API keys, profit analytics
- Studio page still renders the preserved creative pipeline
- Mobile drawer opens and navigates

Still requires keys or explicit paid authorization:

- Image/video generation through live providers
- Razorpay test checkout
- Runware execution until an Admin key is added

Live generation, payment capture, and model availability must be re-verified against official APIs before production enablement.
