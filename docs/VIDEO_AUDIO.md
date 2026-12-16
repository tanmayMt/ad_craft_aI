# Video with Audio Integration

Studio keeps the existing Seedance / multi-scene FFmpeg paths.

Unified chat can request:

- Text-to-video
- Image-to-video
- Video with native audio

Routing is Admin-controlled. If the selected model does not support native audio, the job uses that model's real capability and does not silently switch providers.

Gemini Omni defaults are not assumed available. The recovered registry listed `gemini-omni-1.2-flash` as not currently available in API and `gemini-omni-flash-preview` as available. Admin discovery must re-check before enabling Gemini video.

If native audio is unsupported, the UI and job error should say so. No mock video is returned.
