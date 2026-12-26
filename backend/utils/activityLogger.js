const { pool } = require('../config/db');

async function logActivity({ userId = null, actorName = 'System', action, entityType, entityId = null, details }) {
  try {
    await pool.execute(
      `INSERT INTO activity_logs (user_id, actor_name, action, entity_type, entity_id, details)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [userId, actorName, action, entityType, entityId ? String(entityId) : null, details]
    );
  } catch (err) {
    console.error('Activity log failed:', err.message);
  }
}

module.exports = { logActivity };
