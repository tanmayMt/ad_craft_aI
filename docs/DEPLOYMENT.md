# Deployment Guide

1. Set production secrets outside git.
2. Run `prisma migrate deploy` against the production database.
3. Start the API with `npm run start -w backend`.
4. Build the frontend with `npm run build`.
5. Point `FRONTEND_URL` at the deployed UI origin.
6. Configure the Razorpay webhook to `https://<api-host>/api/billing/webhook`.
7. Keep Allow Paid Generation off until provider billing is reviewed.
8. Redis is optional. Add `REDIS_URL` only when a BullMQ worker host is available.

Never put provider keys in the frontend bundle.
