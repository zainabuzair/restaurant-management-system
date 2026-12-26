const express = require('express');
const crypto = require('crypto');
const { body, validationResult } = require('express-validator');
const { pool } = require('../config/db');
const { authenticate, authorize } = require('../middleware/authMiddleware');
const { logActivity } = require('../utils/activityLogger');
const { sendOrderConfirmationEmail } = require('../utils/emailService');

const router = express.Router();

router.get('/', authenticate, async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 8));
    const offset = (page - 1) * limit;
    const search = (req.query.search || '').trim();
    const status = (req.query.status || '').trim();

    const where = [];
    const params = [];

    if (req.user.role === 'customer') {
      where.push('o.user_id = ?');
      params.push(req.user.id);
    }
    if (search) {
      where.push('(o.order_number LIKE ? OR o.customer_name LIKE ? OR o.customer_email LIKE ?)');
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (status && ['pending', 'preparing', 'ready', 'completed', 'cancelled'].includes(status)) {
      where.push('o.status = ?');
      params.push(status);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const [[{ total }]] = await pool.execute(
      `SELECT COUNT(*) AS total FROM orders o ${whereSql}`,
      params
    );

    const [orders] = await pool.execute(
      `SELECT o.*, p.status AS payment_status, p.transaction_ref, p.method AS payment_method
       FROM orders o
       LEFT JOIN payments p ON p.order_id = o.id
       ${whereSql}
       ORDER BY o.created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    res.json({
      success: true,
      orders,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) }
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  authenticate,
  [
    body('order_type').isIn(['dine_in', 'takeout', 'delivery']),
    body('items').isArray({ min: 1 }).withMessage('At least one item is required.'),
    body('items.*.menu_item_id').isInt({ min: 1 }),
    body('items.*.quantity').isInt({ min: 1, max: 50 })
  ],
  async (req, res, next) => {
    const conn = await pool.getConnection();
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ success: false, errors: errors.array() });
      }

      const { order_type, table_number = null, notes = '', items } = req.body;
      const ids = items.map((i) => Number(i.menu_item_id));
      const placeholders = ids.map(() => '?').join(',');
      const [menuRows] = await conn.execute(
        `SELECT id, name, price, is_available FROM menu_items WHERE id IN (${placeholders})`,
        ids
      );
      const menuMap = new Map(menuRows.map((m) => [m.id, m]));

      let subtotal = 0;
      const resolvedItems = [];
      for (const reqItem of items) {
        const dish = menuMap.get(Number(reqItem.menu_item_id));
        if (!dish || !dish.is_available) {
          return res.status(400).json({
            success: false,
            message: `Dish ID ${reqItem.menu_item_id} is unavailable.`
          });
        }
        const qty = Number(reqItem.quantity);
        subtotal += Number(dish.price) * qty;
        resolvedItems.push({ dish, qty });
      }

      const tax = Number((subtotal * 0.08).toFixed(2));
      const totalAmount = Number((subtotal + tax).toFixed(2));
      const orderNumber = `ORD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

      await conn.beginTransaction();

      const [orderRes] = await conn.execute(
        `INSERT INTO orders (order_number, user_id, customer_name, customer_email, order_type, table_number, subtotal, tax, total_amount, status, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
        [
          orderNumber,
          req.user.id,
          req.user.name,
          req.user.email,
          order_type,
          table_number,
          subtotal,
          tax,
          totalAmount,
          notes
        ]
      );

      const orderId = orderRes.insertId;
      for (const { dish, qty } of resolvedItems) {
        await conn.execute(
          `INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity)
           VALUES (?, ?, ?, ?, ?)`,
          [orderId, dish.id, dish.name, dish.price, qty]
        );
      }

      await conn.execute(
        `INSERT INTO payments (order_id, transaction_ref, method, amount, status)
         VALUES (?, ?, 'mock_card', ?, 'pending')`,
        [orderId, `TXN-${crypto.randomBytes(4).toString('hex').toUpperCase()}`, totalAmount]
      );

      await conn.commit();

      await logActivity({
        userId: req.user.id,
        actorName: req.user.name,
        action: 'CREATE',
        entityType: 'ORDER',
        entityId: orderNumber,
        details: `Placed order ${orderNumber} for $${totalAmount.toFixed(2)}.`
      });

      await sendOrderConfirmationEmail({
        to: req.user.email,
        customerName: req.user.name,
        orderNumber,
        totalAmount,
        status: 'pending'
      });

      res.status(201).json({
        success: true,
        order: { id: orderId, order_number: orderNumber, total_amount: totalAmount, status: 'pending' }
      });
    } catch (err) {
      await conn.rollback();
      next(err);
    } finally {
      conn.release();
    }
  }
);

router.patch(
  '/:id/status',
  authenticate,
  authorize('admin', 'staff'),
  [body('status').isIn(['pending', 'preparing', 'ready', 'completed', 'cancelled'])],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ success: false, errors: errors.array() });
      }

      const orderId = Number(req.params.id);
      const { status } = req.body;
      const [rows] = await pool.execute('SELECT * FROM orders WHERE id = ? LIMIT 1', [orderId]);
      if (!rows.length) {
        return res.status(404).json({ success: false, message: 'Order not found.' });
      }

      await pool.execute('UPDATE orders SET status = ? WHERE id = ?', [status, orderId]);

      await logActivity({
        userId: req.user.id,
        actorName: req.user.name,
        action: 'UPDATE',
        entityType: 'ORDER',
        entityId: rows[0].order_number,
        details: `Order ${rows[0].order_number} status changed to ${status}.`
      });

      res.json({ success: true, message: 'Order status updated.' });
    } catch (err) {
      next(err);
    }
  }
);

router.delete('/:id', authenticate, authorize('admin'), async (req, res, next) => {
  try {
    const orderId = Number(req.params.id);
    const [rows] = await pool.execute('SELECT order_number FROM orders WHERE id = ? LIMIT 1', [orderId]);
    if (!rows.length) {
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }

    await pool.execute('DELETE FROM orders WHERE id = ?', [orderId]);

    await logActivity({
      userId: req.user.id,
      actorName: req.user.name,
      action: 'DELETE',
      entityType: 'ORDER',
      entityId: rows[0].order_number,
      details: `Deleted order ${rows[0].order_number}.`
    });

    res.json({ success: true, message: 'Order deleted.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
