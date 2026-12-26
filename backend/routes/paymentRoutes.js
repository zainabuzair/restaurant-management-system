const express = require('express');
const crypto = require('crypto');
const { body, validationResult } = require('express-validator');
const { pool } = require('../config/db');
const { authenticate } = require('../middleware/authMiddleware');
const { logActivity } = require('../utils/activityLogger');
const { sendPaymentReceiptEmail } = require('../utils/emailService');

const router = express.Router();

router.post(
  '/mock-checkout',
  authenticate,
  [
    body('order_id').isInt({ min: 1 }),
    body('method').isIn(['mock_card', 'mock_wallet', 'cash', 'upi_mock']),
    body('card_number').optional().trim(),
    body('simulate_failure').optional().isBoolean()
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ success: false, errors: errors.array() });
      }

      const { order_id, method, card_number = '', simulate_failure = false } = req.body;
      const [orders] = await pool.execute('SELECT * FROM orders WHERE id = ? LIMIT 1', [order_id]);
      if (!orders.length) {
        return res.status(404).json({ success: false, message: 'Order not found.' });
      }
      const order = orders[0];

      if (req.user.role === 'customer' && order.user_id !== req.user.id) {
        return res.status(403).json({ success: false, message: 'Not authorized to pay this order.' });
      }

      const digits = card_number.replace(/\D/g, '');
      const last4 = digits.length >= 4 ? digits.slice(-4) : '4242';
      const txnRef = `TXN-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const status = simulate_failure ? 'failed' : 'paid';

      const [existingPayment] = await pool.execute(
        'SELECT id FROM payments WHERE order_id = ? LIMIT 1',
        [order.id]
      );

      if (existingPayment.length) {
        await pool.execute(
          `UPDATE payments
           SET transaction_ref = ?, method = ?, card_last4 = ?, amount = ?, status = ?, paid_at = ?
           WHERE order_id = ?`,
          [txnRef, method, last4, order.total_amount, status, status === 'paid' ? new Date() : null, order.id]
        );
      } else {
        await pool.execute(
          `INSERT INTO payments (order_id, transaction_ref, method, card_last4, amount, status, paid_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [order.id, txnRef, method, last4, order.total_amount, status, status === 'paid' ? new Date() : null]
        );
      }

      if (status === 'paid' && order.status === 'pending') {
        await pool.execute("UPDATE orders SET status = 'preparing' WHERE id = ?", [order.id]);
      }

      await logActivity({
        userId: req.user.id,
        actorName: req.user.name,
        action: status === 'paid' ? 'PAYMENT_PAID' : 'PAYMENT_FAILED',
        entityType: 'PAYMENT',
        entityId: txnRef,
        details: `Mock payment ${status} for ${order.order_number} ($${Number(order.total_amount).toFixed(2)}).`
      });

      if (status === 'paid') {
        await sendPaymentReceiptEmail({
          to: order.customer_email,
          customerName: order.customer_name,
          orderNumber: order.order_number,
          transactionRef: txnRef,
          amount: order.total_amount,
          method
        });
      }

      res.json({
        success: status === 'paid',
        payment: {
          order_id: order.id,
          order_number: order.order_number,
          transaction_ref: txnRef,
          method,
          card_last4: last4,
          amount: order.total_amount,
          status
        },
        message: status === 'paid' ? 'Mock payment approved and receipt emailed.' : 'Simulated payment decline.'
      });
    } catch (err) {
      next(err);
    }
  }
);

module.exports = router;
