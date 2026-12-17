export function isAdminRole(role) {
  const value = String(role || '').trim().toLowerCase();
  return value === 'admin' || value === 'super_admin' || value === 'superadmin';
}
