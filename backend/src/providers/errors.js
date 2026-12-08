'use strict';

const { AppError } = require('../utils/AppError');

/**
 * Map provider SDK / HTTP failures into stable AppErrors.
 * Never fabricates results — only classifies real API failures.
 */
function mapProviderError(err, providerName = 'provider') {
  if (err instanceof AppError) return err;

  const status =
    err.status ||
    err.statusCode ||
    err.response?.status ||
    err.response?.statusCode ||
    null;

  const rawMessage = String(
    err.message ||
      err.response?.data?.detail ||
      err.response?.data?.error ||
      err.detail ||
      'Provider request failed'
  );

  const lower = rawMessage.toLowerCase();

  const insufficientCredit =
    status === 402 ||
    /insufficient.*(credit|fund|balance)/i.test(rawMessage) ||
    /payment required/i.test(rawMessage) ||
    /out of credits/i.test(rawMessage) ||
    /billing/i.test(lower) && /required|limit|exceed/i.test(lower);

  if (insufficientCredit) {
    return new AppError(
      `Insufficient ${providerName} API credits. Top up billing on the provider account and retry. ` +
        `This is not an application daily-limit error. No mock output was generated, and free accounts are never auto-rotated.`,
      402,
      'INSUFFICIENT_CREDITS'
    );
  }

  if (status === 401 || status === 403 || /unauthorized|invalid.*(token|api key)/i.test(rawMessage)) {
    return new AppError(
      `${providerName} authentication failed. An admin can replace the API token via backend settings. Tokens stay on the server only.`,
      401,
      'PROVIDER_AUTH'
    );
  }

  if (status === 429 || /rate limit/i.test(rawMessage)) {
    return new AppError(
      `${providerName} rate limit reached (provider-side). Wait and retry. ` +
        `This is separate from application daily image/video limits.`,
      429,
      'PROVIDER_RATE_LIMIT'
    );
  }

  if (err.code === 'MODEL_SCHEMA_INVALID' || err.statusCode === 400) {
    return new AppError(rawMessage, 400, err.code || 'VALIDATION_ERROR');
  }

  if (status && status >= 400 && status < 500) {
    return new AppError(rawMessage, status, 'PROVIDER_CLIENT_ERROR');
  }

  return new AppError(
    rawMessage || `${providerName} request failed`,
    status && status >= 500 ? 502 : 502,
    'PROVIDER_ERROR'
  );
}

module.exports = { mapProviderError };
