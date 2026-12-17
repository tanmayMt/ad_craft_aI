const IMAGE_CAPS = new Set(['image_generation', 'image_edit', 'background_removal', 'upscale']);
const VIDEO_CAPS = new Set(['text_to_video', 'image_to_video', 'video_audio']);

export function guessCapability({ capability, prompt, hasImage, hasDocument, routeCapability } = {}) {
  if (capability) return capability;
  if (routeCapability) return routeCapability;
  const text = String(prompt || '').trim();
  if (hasDocument) return 'document';
  if (hasImage && /\b(video|animate|clip)\b/i.test(text)) return 'image_to_video';
  if (hasImage && /\b(edit|change|remove|replace|background)\b/i.test(text)) return 'image_edit';
  if (/\b(pdf|document|docx?|explain this (file|pdf)|analyze (this )?(pdf|document|file))\b/i.test(text)) return 'document';
  if (/\b(write|generate|debug|refactor|explain)\b.*\b(code|javascript|python|typescript|java|sql|function|component)\b|\bjavascript code\b/i.test(text)) {
    return 'code';
  }
  if (/\b(reason|prove|step[- ]by[- ]step|why does|logic puzzle|analyze thoroughly)\b/i.test(text)) return 'reasoning';
  if (/\b(voiceover|voice over|tts|text[- ]to[- ]speech|bengali voice|hindi voice|narrat)/i.test(text)) return 'voice';
  if (/\b(music|soundtrack|beat|song|bgm|background music)\b/i.test(text)) return 'music';
  if (/\b(remove|cut out).{0,20}background\b|\bbackground removal\b/i.test(text)) return 'background_removal';
  if (/\b(upscale|super[- ]?resolut|enhance resolution|4k image)\b/i.test(text)) return 'upscale';
  if (/\b(video with (realistic )?sound|video with audio|native audio|talking video|lip[- ]?sync)\b/i.test(text)) {
    return 'video_audio';
  }
  if (/\b(convert|turn|animate).{0,40}(image|photo|picture).{0,20}(video|clip)|\bimage[- ]to[- ]video\b/i.test(text)) {
    return 'image_to_video';
  }
  if (/\b(generate|create|make).{0,40}(video|reel|clip|cinematic)|\btext[- ]to[- ]video\b|\bvideo of\b/i.test(text)) {
    return 'text_to_video';
  }
  if (/\b(edit|change|replace|remove|add).{0,40}(image|photo|picture|uploaded)|\bedit my uploaded image\b/i.test(text)) {
    return 'image_edit';
  }
  if (
    /\b(create|crete|generate|make|draw|render).{0,40}(image|picture|photo|illustration|thumbnail|poster|banner)\b|\bimage of\b|\bproduct advertisement\b|\bsocial media images?\b/i.test(
      text
    )
  ) {
    return 'image_generation';
  }
  if (/\b(what('?s| is) in (this|the) (image|photo|picture)|describe (this|the) (image|photo)|analyze (this|the) (image|photo))\b/i.test(text)) {
    return 'image_understanding';
  }
  if (hasImage && !text) return 'image_understanding';
  return 'chat';
}

export function loadingLabel(capability, jobType) {
  if (jobType === 'video' || VIDEO_CAPS.has(capability)) return 'Generating video...';
  if (capability === 'music') return 'Generating music...';
  if (capability === 'voice') return 'Generating voice...';
  if (jobType === 'audio') return 'Generating audio...';
  if (jobType === 'image' || IMAGE_CAPS.has(capability)) return 'Generating image...';
  if (capability === 'document') return 'Reading document...';
  if (capability === 'code') return 'Writing code...';
  if (capability === 'image_understanding') return 'Looking at the image...';
  return 'Thinking...';
}

export function mediaSkeletonKind(capability, jobType) {
  if (jobType === 'video' || VIDEO_CAPS.has(capability)) return 'video';
  if (jobType === 'audio' || capability === 'voice' || capability === 'music') return 'audio';
  if (jobType === 'image' || IMAGE_CAPS.has(capability)) return 'image';
  return '';
}

export function isJobRunning(job) {
  return Boolean(job && ['queued', 'processing'].includes(job.status));
}
