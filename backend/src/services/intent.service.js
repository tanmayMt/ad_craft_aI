'use strict';

const { CAPABILITIES } = require('../config/capabilities');

const RULES = [
  { capability: 'document', re: /\b(pdf|document|docx?|explain this (file|pdf)|analyze (this )?(pdf|document|file))\b/i },
  { capability: 'code', re: /\b(write|generate|debug|refactor|explain)\b.*\b(code|javascript|python|typescript|java|sql|function|component)\b|\bjavascript code\b/i },
  { capability: 'reasoning', re: /\b(reason|prove|step[- ]by[- ]step|why does|logic puzzle|analyze thoroughly)\b/i },
  { capability: 'voice', re: /\b(voiceover|voice over|tts|text[- ]to[- ]speech|bengali voice|hindi voice|narrat)/i },
  { capability: 'music', re: /\b(music|soundtrack|beat|song|bgm|background music)\b/i },
  { capability: 'background_removal', re: /\b(remove|cut out).{0,20}background\b|\bbackground removal\b/i },
  { capability: 'upscale', re: /\b(upscale|super[- ]?resolut|enhance resolution|4k image)\b/i },
  { capability: 'video_audio', re: /\b(video with (realistic )?sound|video with audio|native audio|talking video|lip[- ]?sync)\b/i },
  { capability: 'image_to_video', re: /\b(convert|turn|animate).{0,40}(image|photo|picture).{0,20}(video|clip)|\bimage[- ]to[- ]video\b/i },
  { capability: 'text_to_video', re: /\b(generate|create|make).{0,40}(video|reel|clip|cinematic)|\btext[- ]to[- ]video\b|\bvideo of\b/i },
  { capability: 'image_edit', re: /\b(edit|change|replace|remove|add).{0,40}(image|photo|picture|uploaded)|\bedit my uploaded image\b/i },
  { capability: 'image_generation', re: /\b(create|generate|make|draw|render).{0,40}(image|picture|photo|illustration|thumbnail|poster|banner)|\bimage of\b|\bproduct advertisement\b|\bsocial media images?\b/i },
  { capability: 'image_understanding', re: /\b(what('?s| is) in (this|the) (image|photo|picture)|describe (this|the) (image|photo)|analyze (this|the) (image|photo))\b/i },
];

function detectIntentHeuristic({ prompt = '', hasImage = false, hasDocument = false } = {}) {
  const text = String(prompt || '').trim();
  if (hasDocument) {
    return { capability: 'document', source: 'heuristic', confidence: 'high' };
  }
  if (hasImage && /\b(video|animate|clip)\b/i.test(text)) {
    return { capability: 'image_to_video', source: 'heuristic', confidence: 'high' };
  }
  if (hasImage && /\b(edit|change|remove|replace|background)\b/i.test(text)) {
    return { capability: 'image_edit', source: 'heuristic', confidence: 'high' };
  }
  for (const rule of RULES) {
    if (rule.re.test(text)) {
      return { capability: rule.capability, source: 'heuristic', confidence: 'medium' };
    }
  }
  if (hasImage && !text) {
    return { capability: 'image_understanding', source: 'heuristic', confidence: 'medium' };
  }
  return { capability: 'chat', source: 'heuristic', confidence: text ? 'low' : 'low' };
}

function parseGeminiIntent(raw) {
  const text = String(raw || '').toUpperCase();
  const map = {
    AI_CHAT: 'chat',
    CHAT: 'chat',
    ADVANCED_REASONING: 'reasoning',
    REASONING: 'reasoning',
    CODE_GENERATION: 'code',
    CODE: 'code',
    DOCUMENT_ANALYSIS: 'document',
    DOCUMENT: 'document',
    IMAGE_UNDERSTANDING: 'image_understanding',
    TEXT_TO_IMAGE: 'image_generation',
    IMAGE_GENERATION: 'image_generation',
    IMAGE_TO_IMAGE: 'image_edit',
    IMAGE_EDITING: 'image_edit',
    TEXT_TO_VIDEO: 'text_to_video',
    IMAGE_TO_VIDEO: 'image_to_video',
    VIDEO_AUDIO: 'video_audio',
    VOICE: 'voice',
    MUSIC: 'music',
    BACKGROUND_REMOVAL: 'background_removal',
    UPSCALE: 'upscale',
  };
  for (const [key, value] of Object.entries(map)) {
    if (text.includes(key)) return value;
  }
  const lower = String(raw || '').toLowerCase();
  return CAPABILITIES.includes(lower) ? lower : null;
}

module.exports = { detectIntentHeuristic, parseGeminiIntent, RULES };
