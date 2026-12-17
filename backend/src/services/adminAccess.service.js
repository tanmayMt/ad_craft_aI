'use strict';

const { prisma } = require('../config/db');

const ADMIN_ROLES = new Set(['admin', 'super_admin', 'superadmin']);

function isAdminRole(role) {
  return ADMIN_ROLES.has(String(role || '').trim().toLowerCase());
}

async function isAdminUserId(userId) {
  if (!userId) return false;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });
  return isAdminRole(user?.role);
}

/**
 * Admins are exempt from user wallet, plan, and trial credit limits.
 * Provider billing, paid-generation authorization, and spending controls stay enforced elsewhere.
 */
async function adminExemptFromUserLimits(userId) {
  return isAdminUserId(userId);
}

async function logAdminGeneration({ userId, capability, provider, model, jobId, estimatedCostUsd, outcome }) {
  if (!(await isAdminUserId(userId))) return;
  await prisma.providerConfigAudit.create({
    data: {
      adminUserId: userId,
      action: 'admin.generation',
      details: {
        capability: capability || null,
        provider: provider || null,
        model: model || null,
        jobId: jobId || null,
        estimatedCostUsd: estimatedCostUsd ?? null,
        outcome: outcome || 'started',
        userCreditExempt: true,
      },
    },
  });
}

module.exports = {
  ADMIN_ROLES,
  isAdminRole,
  isAdminUserId,
  adminExemptFromUserLimits,
  logAdminGeneration,
};
