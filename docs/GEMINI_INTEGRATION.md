# Gemini Integration

AdCraft uses the official `@google/genai` SDK.

- Chat, code, documents, and image understanding call the Interactions API.
- Image generation/editing request `response_format.type = image`.
- Video requests clamp duration to 3–15 seconds and store returned bytes in Cloudinary when configured.
- TTS uses the configured Gemini TTS model on `v1beta`.
- Admin discovery calls `models.list` and upserts `GeminiModel`. A model is not treated as available only because it appears in defaults.

Recovered database defaults:

- Chat: `gemini-3.5-flash-lite`
- Image: `gemini-3.1-flash-lite-image`

Unknown Gemini billing is not treated as free. Gemini media requires Admin **Allow Paid Generation**. Failures return the provider error. Mock images, videos, or audio are never substituted.

Set `GEMINI_API_KEY` or save an encrypted Gemini key in Admin → API Keys.
