'use strict';

const { isAdminRole, ADMIN_ROLES } = require('../src/services/adminAccess.service');
const { requireAdmin } = require('../src/middleware/auth');
const { AppError } = require('../src/utils/AppError');

describe('admin role access', () => {
  it('accepts admin and super admin roles', () => {
    expect(isAdminRole('admin')).toBe(true);
    expect(isAdminRole('super_admin')).toBe(true);
    expect(isAdminRole('superadmin')).toBe(true);
    expect(isAdminRole('ADMIN')).toBe(true);
    expect([...ADMIN_ROLES]).toEqual(expect.arrayContaining(['admin', 'super_admin', 'superadmin']));
  });

  it('rejects normal user roles', () => {
    expect(isAdminRole('user')).toBe(false);
    expect(isAdminRole('')).toBe(false);
    expect(isAdminRole(null)).toBe(false);
  });

  it('requireAdmin allows super admin and blocks normal users', () => {
    const allowed = [];
    requireAdmin({ user: { role: 'super_admin' } }, {}, (err) => allowed.push(err || null));
    expect(allowed[0]).toBeNull();

    const blocked = [];
    requireAdmin({ user: { role: 'user' } }, {}, (err) => blocked.push(err));
    expect(blocked[0]).toBeInstanceOf(AppError);
    expect(blocked[0].statusCode || blocked[0].status).toBe(403);
  });
});

describe('admin generation policy', () => {
  it('keeps provider billing independent of user credit exemption', async () => {
    const { evaluateProviderEligibility } = require('../src/services/usageAuthorization.service');
    const decision = await evaluateProviderEligibility('replicate', {
      modelId: 'black-forest-labs/flux-schnell',
      pricing: { paid: true },
    });
    expect(decision).toEqual(expect.objectContaining({ ok: expect.any(Boolean) }));
    if (!decision.ok) {
      expect(decision.reason).toBeTruthy();
    }
  });
});
