const ROLES = Object.freeze({
  INDIVIDUAL: 'individual',
  BUSINESS: 'business',
  COLLECTOR: 'collector',
  MANAGER: 'manager',
  ADMIN: 'admin',
  SUPERADMIN: 'superadmin',
});

const ROLE_GROUPS = Object.freeze({
  ALL_AUTHENTICATED: [
    ROLES.INDIVIDUAL,
    ROLES.BUSINESS,
    ROLES.COLLECTOR,
    ROLES.MANAGER,
    ROLES.ADMIN,
    ROLES.SUPERADMIN,
  ],
  CUSTOMER: [ROLES.INDIVIDUAL, ROLES.BUSINESS],
  CUSTOMER_AND_COLLECTOR: [ROLES.INDIVIDUAL, ROLES.BUSINESS, ROLES.COLLECTOR],
  CUSTOMER_COLLECTOR_MANAGER: [ROLES.INDIVIDUAL, ROLES.BUSINESS, ROLES.COLLECTOR, ROLES.MANAGER],
  STAFF: [ROLES.COLLECTOR, ROLES.MANAGER, ROLES.ADMIN, ROLES.SUPERADMIN],
  MANAGEMENT: [ROLES.MANAGER, ROLES.ADMIN, ROLES.SUPERADMIN],
  ADMIN: [ROLES.ADMIN, ROLES.SUPERADMIN],
  SUPERADMIN: [ROLES.SUPERADMIN],
});

/**
 * Enforces backend role-based access control using req.user.user_type loaded from DB.
 */
function requireRole(allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        status: 'error',
        message: 'Authentication required. Please login.',
      });
    }

    const role = String(req.user.user_type || '').toLowerCase();
    if (!allowedRoles.includes(role)) {
      return res.status(403).json({
        status: 'error',
        message: 'Access denied. Insufficient permissions.',
      });
    }

    return next();
  };
}

module.exports = {
  ROLES,
  ROLE_GROUPS,
  requireRole,
};
