'use strict';

const { runtime } = require('../config/runtime');
const { AppError } = require('../utils/AppError');

/**
 * Block paid provider usage unless explicitly authorized (env or Admin DB flag).
 * Never auto-enables paid services or switches providers.
 * @param {'replicate' | 'fal' | string} providerName
 */
function assertPaidAuthorized(providerName) {
  const name = String(providerName || '').toLowerCase();
  if (name === 'fal' && !runtime.falPaidAuthorized) {
    throw new AppError(
      'fal.ai generation is paid and blocked. Enable paid fal usage in Admin (or FAL_PAID_AUTHORIZED=true) after explicit authorization.',
      403,
      'PAID_NOT_AUTHORIZED'
    );
  }
  if (name === 'replicate' && !runtime.replicatePaidAuthorized) {
    throw new AppError(
      'Replicate generation is paid and blocked. Enable paid Replicate usage in Admin (or REPLICATE_PAID_AUTHORIZED=true) after explicit authorization. No mock output is returned.',
      403,
      'PAID_NOT_AUTHORIZED'
    );
  }
}

module.exports = { assertPaidAuthorized };
