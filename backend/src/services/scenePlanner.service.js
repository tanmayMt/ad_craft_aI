'use strict';

/** MiniMax Video-01 produces ~6s clips; we stitch + trim to target duration. */
const CLIP_SECONDS = 6;
const ALLOWED_DURATIONS = [5, 10, 15, 20, 29];

function sceneCountForDuration(durationSec) {
  const d = Number(durationSec);
  if (!ALLOWED_DURATIONS.includes(d)) {
    throw new Error(`durationSec must be one of: ${ALLOWED_DURATIONS.join(', ')}`);
  }
  return Math.max(1, Math.ceil(d / CLIP_SECONDS));
}

/**
 * Split a promotional brief into consistent scene prompts.
 * Preserves product/branding cues across scenes via a shared lock prefix.
 */
function planScenes({
  prompt,
  durationSec,
  videoSource = 'image_to_video',
  hasProductImage = true,
}) {
  const count = sceneCountForDuration(durationSec);
  const base = String(prompt || '').trim();
  if (!base) throw new Error('prompt is required');

  const consistencyLock = hasProductImage
    ? 'Keep the exact same product appearance, branding, colors, and logo readable. Continuity with previous shot. '
    : 'Keep consistent product styling, branding colors, and promotional look across scenes. ';

  const cameraBeats = [
    'slow cinematic push-in, stable framing',
    'gentle lateral tracking shot, soft parallax',
    'orbiting hero angle, subtle rotation',
    'pull-back reveal of the product in context',
    'dynamic close-up on details then ease out',
  ];

  const lightingBeats = [
    'soft magazine lighting, clean highlights',
    'warm golden-hour glow, gentle shadows',
    'bright studio softbox look, crisp edges',
    'moody rim light with controlled contrast',
    'natural daylight, airy commercial feel',
  ];

  // Prefer explicit scene breaks if the user provided them
  const explicit = base
    .split(/\n+|;\s+|Scene\s*\d+\s*[:.-]\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);

  const scenes = [];
  for (let i = 0; i < count; i += 1) {
    const beat =
      explicit[i] ||
      explicit[0] ||
      base;
    const camera = cameraBeats[i % cameraBeats.length];
    const lighting = lightingBeats[i % lightingBeats.length];
    const scenePrompt = [
      `Promotional video scene ${i + 1} of ${count}.`,
      consistencyLock.trim(),
      beat,
      `Camera: ${camera}.`,
      `Lighting: ${lighting}.`,
      videoSource === 'text_to_video'
        ? 'Cinematic product commercial, high detail.'
        : 'Animate from the product reference image; do not change the product identity.',
    ].join(' ');

    scenes.push({
      index: i,
      prompt: scenePrompt,
      targetClipSec: CLIP_SECONDS,
    });
  }

  return {
    durationSec: Number(durationSec),
    clipSeconds: CLIP_SECONDS,
    sceneCount: count,
    scenes,
  };
}

/**
 * Estimate provider usage before generation (no API calls).
 */
function estimatePromoUsage({
  durationSec,
  enableVoiceover = false,
  enableMusic = false,
  unitVideoCost = 0.5,
  unitTtsCost = 0.02,
  unitMusicCost = 0.05,
}) {
  const sceneCount = sceneCountForDuration(durationSec);
  let providerRequests = sceneCount;
  if (enableVoiceover) providerRequests += 1;
  if (enableMusic) providerRequests += 1;

  const estimatedCostUsd = Number(
    (
      sceneCount * unitVideoCost +
      (enableVoiceover ? unitTtsCost : 0) +
      (enableMusic ? unitMusicCost : 0)
    ).toFixed(4)
  );

  return {
    durationSec: Number(durationSec),
    sceneCount,
    clipSeconds: CLIP_SECONDS,
    providerRequests,
    completedUserVideos: 1,
    note: 'providerRequests count individual AI calls; completedUserVideos counts one finished promo toward daily video limits.',
    estimatedCostUsd,
    breakdown: {
      videoClips: sceneCount,
      voiceover: enableVoiceover ? 1 : 0,
      music: enableMusic ? 1 : 0,
    },
  };
}

module.exports = {
  CLIP_SECONDS,
  ALLOWED_DURATIONS,
  sceneCountForDuration,
  planScenes,
  estimatePromoUsage,
};
