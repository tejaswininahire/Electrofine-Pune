const { pool } = require('../config/db');

async function getUserDashboardData(userId) {
  const [[statsRow]] = await pool.query(
    `SELECT
       COUNT(*) AS total_pickups,
       COALESCE(SUM(CASE WHEN LOWER(status) = 'pending' THEN 1 ELSE 0 END), 0) AS pending_pickups,
       COALESCE(SUM(CASE WHEN LOWER(status) = 'completed' THEN 1 ELSE 0 END), 0) AS completed_pickups,
       COALESCE(SUM(CASE WHEN LOWER(status) NOT IN ('rejected', 'cancelled') THEN quantity ELSE 0 END), 0) AS total_waste
     FROM pickup_requests
     WHERE user_id = ?`,
    [userId]
  );

  const totalWaste = Number(statsRow.total_waste || 0);
  const co2Saved = Number((totalWaste * 0.41).toFixed(2));

  const [recentRequests] = await pool.query(
    `SELECT request_id, name, email, phone, waste_type, quantity, address, status,
            scheduled_date, completed_date, assigned_to, driver_name, vehicle_number,
            admin_notes, created_at, updated_at
     FROM pickup_requests
     WHERE user_id = ?
     ORDER BY created_at DESC, request_id DESC
     LIMIT 5`,
    [userId]
  );

  return {
    stats: {
      total_pickups: Number(statsRow.total_pickups || 0),
      pending_pickups: Number(statsRow.pending_pickups || 0),
      completed_pickups: Number(statsRow.completed_pickups || 0),
      total_waste: totalWaste,
      co2_saved: co2Saved,
    },
    requests: recentRequests,
  };
}

module.exports = {
  getUserDashboardData,
};
