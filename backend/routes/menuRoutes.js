const express = require('express');
const fs = require('fs');
const path = require('path');
const { body, validationResult } = require('express-validator');
const { pool } = require('../config/db');
const { authenticate, authorize } = require('../middleware/authMiddleware');
const { uploadMenuImage, uploadDir } = require('../middleware/uploadMiddleware');
const { logActivity } = require('../utils/activityLogger');

const router = express.Router();

const CATEGORIES = ['Appetizers', 'Mains', 'Desserts', 'Beverages', 'Specials'];

router.get('/', async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 8));
    const offset = (page - 1) * limit;
    const search = (req.query.search || '').trim();
    const category = (req.query.category || '').trim();
    const availability = req.query.availability;

    const where = [];
    const params = [];

    if (search) {
      where.push('(name LIKE ? OR description LIKE ?)');
      params.push(`%${search}%`, `%${search}%`);
    }
    if (category && CATEGORIES.includes(category)) {
      where.push('category = ?');
      params.push(category);
    }
    if (availability === '1' || availability === '0') {
      where.push('is_available = ?');
      params.push(Number(availability));
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const [[{ total }]] = await pool.execute(
      `SELECT COUNT(*) AS total FROM menu_items ${whereSql}`,
      params
    );

    const [items] = await pool.execute(
      `SELECT id, name, category, description, price, image_url, is_available, created_at, updated_at
       FROM menu_items ${whereSql}
       ORDER BY created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    res.json({
      success: true,
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit))
      }
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  authenticate,
  authorize('admin', 'staff'),
  uploadMenuImage.single('image'),
  [
    body('name').trim().isLength({ min: 2, max: 160 }).withMessage('Dish name is required.'),
    body('category').isIn(CATEGORIES).withMessage('Invalid category.'),
    body('price').isFloat({ min: 0.01 }).withMessage('Price must be greater than 0.'),
    body('description').optional().trim().isLength({ max: 1000 })
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ success: false, errors: errors.array() });
      }

      const { name, category, description = '', price, is_available = '1' } = req.body;
      const imageUrl = req.file ? `/uploads/${req.file.filename}` : null;
      const availableFlag = is_available === '0' || is_available === false ? 0 : 1;

      const [result] = await pool.execute(
        `INSERT INTO menu_items (name, category, description, price, image_url, is_available, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [name, category, description, Number(price), imageUrl, availableFlag, req.user.id]
      );

      await logActivity({
        userId: req.user.id,
        actorName: req.user.name,
        action: 'CREATE',
        entityType: 'MENU_ITEM',
        entityId: result.insertId,
        details: `Added dish "${name}" ($${Number(price).toFixed(2)}).`
      });

      res.status(201).json({ success: true, id: result.insertId, message: 'Menu item created.' });
    } catch (err) {
      next(err);
    }
  }
);

router.put(
  '/:id',
  authenticate,
  authorize('admin', 'staff'),
  uploadMenuImage.single('image'),
  [
    body('name').trim().isLength({ min: 2, max: 160 }),
    body('category').isIn(CATEGORIES),
    body('price').isFloat({ min: 0.01 })
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ success: false, errors: errors.array() });
      }

      const itemId = Number(req.params.id);
      const [existingRows] = await pool.execute('SELECT * FROM menu_items WHERE id = ? LIMIT 1', [itemId]);
      if (!existingRows.length) {
        return res.status(404).json({ success: false, message: 'Menu item not found.' });
      }
      const existing = existingRows[0];

      let imageUrl = existing.image_url;
      if (req.file) {
        imageUrl = `/uploads/${req.file.filename}`;
        if (existing.image_url && existing.image_url.startsWith('/uploads/')) {
          const oldPath = path.join(uploadDir, path.basename(existing.image_url));
          fs.unlink(oldPath, () => {});
        }
      }

      const { name, category, description = '', price, is_available = '1' } = req.body;
      const availableFlag = is_available === '0' || is_available === false ? 0 : 1;

      await pool.execute(
        `UPDATE menu_items
         SET name = ?, category = ?, description = ?, price = ?, image_url = ?, is_available = ?
         WHERE id = ?`,
        [name, category, description, Number(price), imageUrl, availableFlag, itemId]
      );

      await logActivity({
        userId: req.user.id,
        actorName: req.user.name,
        action: 'UPDATE',
        entityType: 'MENU_ITEM',
        entityId: itemId,
        details: `Updated dish "${name}".`
      });

      res.json({ success: true, message: 'Menu item updated.' });
    } catch (err) {
      next(err);
    }
  }
);

router.delete('/:id', authenticate, authorize('admin'), async (req, res, next) => {
  try {
    const itemId = Number(req.params.id);
    const [existingRows] = await pool.execute('SELECT * FROM menu_items WHERE id = ? LIMIT 1', [itemId]);
    if (!existingRows.length) {
      return res.status(404).json({ success: false, message: 'Menu item not found.' });
    }
    const existing = existingRows[0];

    await pool.execute('DELETE FROM menu_items WHERE id = ?', [itemId]);

    if (existing.image_url && existing.image_url.startsWith('/uploads/')) {
      const oldPath = path.join(uploadDir, path.basename(existing.image_url));
      fs.unlink(oldPath, () => {});
    }

    await logActivity({
      userId: req.user.id,
      actorName: req.user.name,
      action: 'DELETE',
      entityType: 'MENU_ITEM',
      entityId: itemId,
      details: `Deleted dish "${existing.name}".`
    });

    res.json({ success: true, message: 'Menu item deleted.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
