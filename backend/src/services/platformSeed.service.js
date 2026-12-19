'use strict';

const { prisma } = require('../config/db');

const TEMPLATES = [
  { slug: 'product-ad', title: 'Product Advertisement', capability: 'image_generation', prompt: 'Create a premium product advertisement image with studio lighting, clean background, and space for a short tagline.' },
  { slug: 'instagram-reels', title: 'Instagram Reels', capability: 'video_audio', prompt: 'Create a vertical cinematic Instagram Reel with native audio, product hero shot, and a strong opening hook.' },
  { slug: 'youtube-thumbnail', title: 'YouTube Thumbnail', capability: 'image_generation', prompt: 'Create a high-contrast YouTube thumbnail with bold composition and readable title space.' },
  { slug: 'ecommerce-photo', title: 'E-commerce Product Photography', capability: 'image_edit', prompt: 'Edit the uploaded product photo into clean e-commerce catalog photography on a seamless background.' },
  { slug: 'restaurant-promo', title: 'Restaurant Promotion', capability: 'image_generation', prompt: 'Create a mouth-watering restaurant promotion image with appetizing food styling and warm lighting.' },
  { slug: 'fashion-photo', title: 'Fashion Photography', capability: 'image_generation', prompt: 'Create an editorial fashion photograph with confident pose, refined lighting, and magazine styling.' },
  { slug: 'real-estate', title: 'Real Estate Promotion', capability: 'image_generation', prompt: 'Create a bright real-estate promotion image of a modern home exterior at golden hour.' },
  { slug: 'wedding-video', title: 'Wedding Video', capability: 'video_audio', prompt: 'Create a cinematic wedding highlight clip with native ambient audio and elegant camera movement.' },
  { slug: 'festival-greeting', title: 'Festival Greeting', capability: 'image_generation', prompt: 'Create a festive greeting image with elegant typography space and celebratory lighting.' },
  { slug: 'cinematic-video', title: 'Cinematic Video', capability: 'text_to_video', prompt: 'Generate a cinematic video with deliberate camera movement, filmic lighting, and a clear story beat.' },
  { slug: 'portrait', title: 'Professional Portrait', capability: 'image_generation', prompt: 'Create a professional portrait with natural skin texture, soft key light, and a clean backdrop.' },
  { slug: 'social-marketing', title: 'Social Media Marketing', capability: 'image_generation', prompt: 'Create a social media marketing image optimized for feed ads, with a clear product focus and CTA space.' },
];

const FREE_PLAN = {
  code: 'free',
  name: 'Free',
  kind: 'subscription',
  priceMinor: 0,
  credits: 10,
  billingCycle: 'monthly',
  active: true,
  sortOrder: 0,
  description: '10 basic image-equivalent credits. No unlimited free video.',
  features: { basicImages: 10, video: false },
};

async function ensurePlatformDefaults() {
  const biz = await prisma.businessSettings.findUnique({ where: { id: 'default' } });
  if (!biz) {
    await prisma.businessSettings.create({ data: { id: 'default' } });
  }

  const planCount = await prisma.plan.count();
  if (planCount === 0) {
    await prisma.plan.create({ data: FREE_PLAN });
  } else {
    const free = await prisma.plan.findUnique({ where: { code: 'free' } });
    if (!free) await prisma.plan.create({ data: FREE_PLAN });
  }

  const existingPackages = await prisma.creditPackage.count();
  if (!existingPackages) {
    const packs = await prisma.plan.findMany({ where: { kind: 'pack' } });
    if (packs.length) {
      await prisma.creditPackage.createMany({
        data: packs.map((p) => ({
          name: p.name,
          credits: p.credits,
          priceInr: Math.round(p.priceMinor / 100),
          enabled: p.active,
          proposed: false,
        })),
      });
    }
  }

  const hasQualitySpread = await prisma.aiModelConfig.findFirst({
    where: { qualityTier: { in: ['economy', 'premium'] } },
    select: { id: true },
  });
  if (!hasQualitySpread) {
    const qualityDefaults = [
      ['replicate', 'black-forest-labs/flux-schnell', 'economy', 1],
      ['gemini', 'gemini-3.1-flash-lite-image', 'economy', 1],
      ['runware', 'bfl:flux@3-image-klein', 'economy', 1],
      ['gemini', 'gemini-nano-banana-3', 'premium', null],
      ['fal', 'fal-ai/nano-banana/edit', 'premium', null],
      ['replicate', 'minimax/video-01', 'economy', null],
      ['gemini', 'gemini-omni-1.2-flash', 'economy', null],
      ['replicate', 'bytedance/seedance-2.5', 'premium', null],
      ['fal', 'fal-ai/kling-video/v2.5-turbo/pro/image-to-video', 'premium', null],
    ];
    for (const [provider, modelId, qualityTier, creditCost] of qualityDefaults) {
      await prisma.aiModelConfig.updateMany({
        where: { provider, modelId },
        data: creditCost == null ? { qualityTier } : { qualityTier, creditCost },
      });
    }
  }

  await prisma.aiModelConfig.updateMany({
    where: { kind: 'image', qualityTier: 'economy' },
    data: { creditCost: 1 },
  });

  for (const [index, tpl] of TEMPLATES.entries()) {
    await prisma.aiTemplate.upsert({
      where: { slug: tpl.slug },
      create: { ...tpl, sortOrder: index, enabled: true },
      update: { title: tpl.title, prompt: tpl.prompt, capability: tpl.capability },
    });
  }

  const settings = await prisma.appSettings.findUnique({ where: { id: 'default' } });
  if (settings && !settings.capabilityRouting) {
    const task = biz?.geminiTaskModels || {};
    const chatModel = task.chat || biz?.geminiChatModel || 'gemini-3.5-flash-lite';
    const imageModel = task.image || 'gemini-3.1-flash-lite-image';
    await prisma.appSettings.update({
      where: { id: 'default' },
      data: {
        capabilityRouting: {
          chat: { provider: 'gemini', modelId: chatModel },
          reasoning: { provider: 'gemini', modelId: task.reasoning || chatModel },
          code: { provider: 'gemini', modelId: task.code || chatModel },
          document: { provider: 'gemini', modelId: task.document || chatModel },
          image_understanding: { provider: 'gemini', modelId: task.vision || chatModel },
          image_generation: { provider: 'gemini', modelId: imageModel },
          image_edit: { provider: 'gemini', modelId: task.image_edit || imageModel },
          text_to_video: {
            provider: settings.videoProvider || 'replicate',
            modelId: settings.activeVideoModelId || 'minimax/video-01',
          },
          image_to_video: {
            provider: settings.videoProvider || 'replicate',
            modelId: settings.activeVideoModelId || 'minimax/video-01',
          },
          video_audio: {
            provider: settings.videoProvider || 'replicate',
            modelId: settings.activeVideoModelId || 'minimax/video-01',
          },
          voice: { provider: 'gemini', modelId: 'gemini-3.8-flash-tts' },
          music: { provider: 'replicate', modelId: 'meta/musicgen' },
          background_removal: { provider: 'gemini', modelId: imageModel },
          upscale: { provider: 'gemini', modelId: imageModel },
        },
      },
    });
  }
}

module.exports = { ensurePlatformDefaults, TEMPLATES };
