const { getUserDashboardData } = require('../services/dashboard.service');

async function getUserDashboard(req, res, next) {
  try {
    const data = await getUserDashboardData(req.user.user_id);
    return res.status(200).json({
      status: 'success',
      user: req.user,
      stats: data.stats,
      requests: data.requests,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getUserDashboard,
};
