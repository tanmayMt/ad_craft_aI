'use strict';

const Replicate = require('replicate');
const { resolveActiveCredential } = require('../config/configResolver');
const { AppError } = require('../utils/AppError');
const { mapProviderError } = require('../providers/errors');
const { extractUrl } = require('../providers/normalize');

const TTS_MODEL = process.env.REPLICATE_TTS_MODEL || 'minimax/speech-02-hd';
const MUSIC_MODEL = process.env.REPLICATE_MUSIC_MODEL || 'meta/musicgen';

const LANG_BOOST = {
  en: 'English',
  bn: 'Automatic', // Bengali via auto-detect when script is Bengali
  hi: 'Hindi',
};

const VOICE_IDS = {
  en: 'English_Trustworth_Man',
  bn: 'English_Trustworth_Man',
  hi: 'English_Trustworth_Man',
};

function client() {
  // Centralized resolver — Admin credential wins; no silent alternate key.
  const { token } = resolveActiveCredential('replicate');
  if (!token) {
    throw new AppError('Replicate token required for TTS/music', 503, 'PROVIDER_AUTH');
  }
  return new Replicate({ auth: token });
}

/**
 * AI voiceover via official Replicate MiniMax Speech-02-HD.
 * Languages: en, bn (Bengali text + auto boost), hi (Hindi).
 */
async function generateVoiceover({ text, language = 'en' }) {
  if (!text?.trim()) {
    throw new AppError('voiceover text is required', 400, 'VALIDATION_ERROR');
  }
  const lang = ['en', 'bn', 'hi'].includes(language) ? language : 'en';
  try {
    const replicate = client();
    const prediction = await replicate.predictions.create({
      model: TTS_MODEL,
      input: {
        text: text.trim(),
        voice_id: VOICE_IDS[lang],
        language_boost: LANG_BOOST[lang],
        emotion: 'auto',
        audio_format: 'mp3',
        english_normalization: lang === 'en',
      },
    });
    return {
      externalRequestId: prediction.id,
      model: TTS_MODEL,
      status: prediction.status,
    };
  } catch (err) {
    throw mapProviderError(err, 'Replicate');
  }
}

async function pollPrediction(externalRequestId) {
  const replicate = client();
  const prediction = await replicate.predictions.get(externalRequestId);
  const url = extractUrl(prediction.output);
  return {
    status: prediction.status,
    url: url || null,
    error: prediction.error ? String(prediction.error) : null,
    raw: prediction,
  };
}

/**
 * Optional BGM via MusicGen on Replicate. Failures should not wipe successful clips.
 */
async function generateMusic({ prompt, durationSec = 10 }) {
  try {
    const replicate = client();
    const prediction = await replicate.predictions.create({
      model: MUSIC_MODEL,
      input: {
        prompt:
          prompt ||
          'upbeat clean corporate promotional background music, no vocals, soft percussion',
        duration: Math.min(30, Math.max(5, Number(durationSec) || 10)),
      },
    });
    return {
      externalRequestId: prediction.id,
      model: MUSIC_MODEL,
      status: prediction.status,
    };
  } catch (err) {
    throw mapProviderError(err, 'Replicate');
  }
}

module.exports = {
  TTS_MODEL,
  MUSIC_MODEL,
  generateVoiceover,
  generateMusic,
  pollPrediction,
};
