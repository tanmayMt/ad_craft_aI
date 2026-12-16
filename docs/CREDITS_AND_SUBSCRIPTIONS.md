# Subscription and Credit System

Each user has a `CreditWallet`.

- Free trial credits come from `BusinessSettings.freeTrialImageAllowance` (currently 10).
- Credits are reserved before generation, captured after success, and released on failure.
- Idempotency keys prevent duplicate grants and duplicate captures.
- Existing recovered plans are preserved:
  - Mini Pack ₹49 / 50 credits
  - Starter ₹199 / 220 credits
  - Creator ₹499 / 600
  - Business ₹999 / 1300
  - Agency ₹2499 / 3500
  - Enterprise custom

These recovered prices are business settings, not a claim that margins were re-approved in this pass. Admin must review provider cost, gateway fees, tax, and margin before enabling additional paid plans.

Razorpay:

1. Backend creates an order.
2. Checkout runs in the browser.
3. Backend verifies HMAC signature or webhook signature.
4. Credits are granted only after verification.
5. Duplicate webhook event IDs are ignored after the first successful process.

Configure test-mode keys:

```env
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
```

Webhook URL: `POST /api/billing/webhook`
