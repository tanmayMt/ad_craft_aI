# Environment Setup

Copy `backend/.env.example` to `backend/.env`. Do not commit `.env`.

Required:

- `DATABASE_URL` / `DIRECT_URL`
- `JWT_SECRET`
- Cloudinary keys for durable media
- Studio provider key for the active image/video vendor

Platform additions:

```env
GEMINI_API_KEY=
GEMINI_CHAT_MODEL=gemini-3.5-flash-lite
GEMINI_IMAGE_MODEL=gemini-3.1-flash-lite-image
GEMINI_VIDEO_MODEL=gemini-omni-1.2-flash
GEMINI_TTS_MODEL=gemini-3.8-flash-tts
RUNWARE_API_KEY=
RUNWARE_IMAGE_MODEL=bfl:flux@3-image-klein
REDIS_URL=
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
FRONTEND_URL=http://localhost:5173
```

`REDIS_URL` is optional. Without Redis, jobs stay in PostgreSQL and the in-process poller.

Apply schema:

```bash
npm run prisma:deploy -w backend
```
