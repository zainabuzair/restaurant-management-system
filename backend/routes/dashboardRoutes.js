const express = require('express');
const { pool } = require('../config/db');
const { authenticate, authorize } = require('../middleware/authMiddleware');

const router = express.Router();

router.get('/summary', authenticate, async (req, res, next) => {
  try {
    const [[menuStats]] = await pool.execute(
      `SELECT COUNT(*) AS total_dishes, SUM(is_available) AS available_dishes FROM menu_items`
    );
    const [[orderStats]] = await pool.execute(
      `SELECT
         COUNT(*) AS total_orders,
         COALESCE(SUM(CASE WHEN status != 'cancelled' THEN total_amount ELSE 0 END), 0) AS total_revenue,
         SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_orders
       FROM orders`
    );
    const [[userStats]] = await pool.execute(`SELECT COUNT(*) AS total_users FROM users`);

    const [activities] = await pool.execute(
      `SELECT id, actor_name, action, entity_type, entity_id, details, created_at
       FROM activity_logs
       ORDER BY created_at DESC
       LIMIT 12`
    );

    res.json({
      success: true,
      stats: {
        totalDishes: Number(menuStats.total_dishes || 0),
        availableDishes: Number(menuStats.available_dishes || 0),
        totalOrders: Number(orderStats.total_orders || 0),
        pendingOrders: Number(orderStats.pending_orders || 0),
        totalRevenue: Number(orderStats.total_revenue || 0),
        totalUsers: Number(userStats.total_users || 0)
      },
      activities
    });
  } catch (err) {
    next(err);
  }
});

router.get('/users', authenticate, authorize('admin'), async (req, res, next) => {
  try {
    const [users] = await pool.execute(
      `SELECT id, name, email, role, is_active, created_at FROM users ORDER BY created_at DESC`
    );
    res.json({ success: true, users });
  } catch (err) {
    next(err);
  }
});

router.patch('/users/:id/role', authenticate, authorize('admin'), async (req, res, next) => {
  try {
    const userId = Number(req.params.id);
    const { role, is_active } = req.body;
    if (!['admin', 'staff', 'customer'].includes(role)) {
      return res.status(400).json({ success: false, message: 'Invalid role.' });
    }
    const activeFlag = is_active === undefined ? 1 : is_active ? 1 : 0;
    await pool.execute('UPDATE users SET role = ?, is_active = ? WHERE id = ?', [role, activeFlag, userId]);
    res.json({ success: true, message: 'User role updated.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
