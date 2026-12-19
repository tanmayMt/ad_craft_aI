export function costFor(models, tier, fallback) {
  const match = (models || []).find((model) => model.qualityTier === tier);
  return Number(match?.creditCost ?? models?.[0]?.creditCost ?? fallback) || fallback;
}

export function generationRates(imageModels, videoModels) {
  return {
    economy: costFor(imageModels, 'economy', 1),
    professional: costFor(imageModels, 'professional', 1),
    premium: costFor(imageModels, 'premium', costFor(imageModels, 'professional', 1)),
    video: costFor(videoModels, 'premium', costFor(videoModels, 'economy', videoModels?.[0]?.creditCost ?? 1)),
  };
}

export function allowancesFor(credits, rates) {
  const amount = Math.max(0, Number(credits) || 0);
  const count = (cost) => (cost > 0 ? Math.floor(amount / cost) : 0);
  return {
    economyImages: count(rates.economy),
    professionalImages: count(rates.professional),
    premiumImages: count(rates.premium),
    videos: count(rates.video),
  };
}

export function creditWord(value) {
  return Number(value) === 1 ? 'credit' : 'credits';
}

export function purchaseSummary(credits, rates) {
  const allowance = allowancesFor(credits, rates);
  return `${credits} ${creditWord(credits)} can make ${allowance.economyImages} basic images, or ${allowance.videos} videos, or a mix. These are one shared balance, not extra allowances.`;
}

export function rupeesPerCredit(priceInr, credits) {
  if (!credits || Number(priceInr) <= 0) return null;
  return Number(priceInr) / Number(credits);
}
