const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { body, validationResult } = require('express-validator');
const { pool } = require('../config/db');
const { authenticate } = require('../middleware/authMiddleware');
const { logActivity } = require('../utils/activityLogger');
const { sendEmail } = require('../utils/emailService');

const router = express.Router();

const passwordRule = body('password')
  .isLength({ min: 8 }).withMessage('Password must be at least 8 characters.')
  .matches(/[A-Z]/).withMessage('Password must include at least one uppercase letter.')
  .matches(/[a-z]/).withMessage('Password must include at least one lowercase letter.')
  .matches(/[0-9]/).withMessage('Password must include at least one number.');

router.post(
  '/register',
  [
    body('name').trim().isLength({ min: 2, max: 120 }).withMessage('Name is required (2-120 chars).'),
    body('email').trim().isEmail().normalizeEmail().withMessage('Valid email is required.'),
    passwordRule
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ success: false, errors: errors.array() });
      }

      const { name, email, password } = req.body;
      const [existing] = await pool.execute('SELECT id FROM users WHERE email = ? LIMIT 1', [email]);
      if (existing.length) {
        return res.status(409).json({ success: false, message: 'Email is already registered.' });
      }

      const passwordHash = await bcrypt.hash(password, 10);
      const [result] = await pool.execute(
        'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
        [name, email, passwordHash, 'customer']
      );

      await logActivity({
        userId: result.insertId,
        actorName: name,
        action: 'REGISTER',
        entityType: 'USER',
        entityId: result.insertId,
        details: `New customer registered (${email}).`
      });

      await sendEmail({
        to: email,
        subject: 'Welcome to BistroPulse RMS',
        text: `Hi ${name}, your account has been created.`
      });

      res.status(201).json({
        success: true,
        message: 'Registration successful.',
        user: { id: result.insertId, name, email, role: 'customer' }
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/login',
  [
    body('email').trim().isEmail().normalizeEmail().withMessage('Valid email is required.'),
    body('password').notEmpty().withMessage('Password is required.')
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ success: false, errors: errors.array() });
      }

      const { email, password } = req.body;
      const [rows] = await pool.execute(
        'SELECT id, name, email, password_hash, role, is_active FROM users WHERE email = ? LIMIT 1',
        [email]
      );

      if (!rows.length) {
        return res.status(401).json({ success: false, message: 'Invalid email or password.' });
      }

      const user = rows[0];
      if (!user.is_active) {
        return res.status(403).json({ success: false, message: 'Account is disabled. Contact admin.' });
      }

      const valid = await bcrypt.compare(password, user.password_hash);
      if (!valid) {
        return res.status(401).json({ success: false, message: 'Invalid email or password.' });
      }

      const token = jwt.sign(
        { id: user.id, role: user.role },
        process.env.JWT_SECRET || 'dev_secret_change_me',
        { expiresIn: process.env.JWT_EXPIRES_IN || '24h' }
      );

      await logActivity({
        userId: user.id,
        actorName: user.name,
        action: 'LOGIN',
        entityType: 'AUTH',
        entityId: user.id,
        details: `${user.role.toUpperCase()} logged in.`
      });

      res.json({
        success: true,
        token,
        user: { id: user.id, name: user.name, email: user.email, role: user.role }
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post('/logout', authenticate, async (req, res, next) => {
  try {
    await logActivity({
      userId: req.user.id,
      actorName: req.user.name,
      action: 'LOGOUT',
      entityType: 'AUTH',
      entityId: req.user.id,
      details: 'User logged out.'
    });
    res.json({ success: true, message: 'Logged out successfully.' });
  } catch (err) {
    next(err);
  }
});

router.get('/me', authenticate, (req, res) => {
  res.json({ success: true, user: req.user });
});

module.exports = router;
