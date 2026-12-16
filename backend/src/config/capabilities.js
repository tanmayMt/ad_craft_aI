'use strict';

const CAPABILITIES = Object.freeze([
  'chat',
  'reasoning',
  'code',
  'document',
  'image_understanding',
  'image_generation',
  'image_edit',
  'text_to_video',
  'image_to_video',
  'video_audio',
  'voice',
  'music',
  'background_removal',
  'upscale',
]);

const CAPABILITY_LABELS = Object.freeze({
  chat: 'AI Chat',
  reasoning: 'Advanced Reasoning',
  code: 'Code Generation',
  document: 'Document Analysis',
  image_understanding: 'Image Understanding',
  image_generation: 'Text-to-Image',
  image_edit: 'Image Editing',
  text_to_video: 'Text-to-Video',
  image_to_video: 'Image-to-Video',
  video_audio: 'Video with Native Audio',
  voice: 'Voice Generation',
  music: 'Music Generation',
  background_removal: 'Background Removal',
  upscale: 'Image Upscaling',
});

const DEFAULT_CREDIT_COSTS = Object.freeze({
  chat: 1,
  reasoning: 2,
  code: 1,
  document: 2,
  image_understanding: 1,
  image_generation: 2,
  image_edit: 3,
  text_to_video: 12,
  image_to_video: 12,
  video_audio: 18,
  voice: 2,
  music: 4,
  background_removal: 2,
  upscale: 2,
});

const PROVIDERS = Object.freeze(['replicate', 'fal', 'gemini', 'runware']);

module.exports = {
  CAPABILITIES,
  CAPABILITY_LABELS,
  DEFAULT_CREDIT_COSTS,
  PROVIDERS,
};
