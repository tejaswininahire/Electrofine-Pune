export const ROLES = Object.freeze({
  INDIVIDUAL: 'individual',
  BUSINESS: 'business',
  COLLECTOR: 'collector',
  MANAGER: 'manager',
  ADMIN: 'admin',
  SUPERADMIN: 'superadmin',
});

export const ROLE_GROUPS = Object.freeze({
  CUSTOMER: [ROLES.INDIVIDUAL, ROLES.BUSINESS],
  STAFF: [ROLES.COLLECTOR, ROLES.MANAGER, ROLES.ADMIN, ROLES.SUPERADMIN],
  MANAGEMENT: [ROLES.MANAGER, ROLES.ADMIN, ROLES.SUPERADMIN],
  ADMIN: [ROLES.ADMIN, ROLES.SUPERADMIN],
  SUPERADMIN: [ROLES.SUPERADMIN],
});

export function getDefaultRouteForRole(role) {
  switch (String(role || '').toLowerCase()) {
    case ROLES.SUPERADMIN:
      return '/superadmin/dashboard';
    case ROLES.ADMIN:
      return '/admin/dashboard';
    case ROLES.MANAGER:
      return '/manager/dashboard';
    case ROLES.COLLECTOR:
      return '/collector/dashboard';
    case ROLES.BUSINESS:
    case ROLES.INDIVIDUAL:
    default:
      return '/';
  }
}

export function getDashboardRouteForRole(role) {
  switch (String(role || '').toLowerCase()) {
    case ROLES.SUPERADMIN:
      return '/superadmin/dashboard';
    case ROLES.ADMIN:
      return '/admin/dashboard';
    case ROLES.MANAGER:
      return '/manager/dashboard';
    case ROLES.COLLECTOR:
      return '/collector/dashboard';
    case ROLES.BUSINESS:
    case ROLES.INDIVIDUAL:
    default:
      return '/dashboard';
  }
}
