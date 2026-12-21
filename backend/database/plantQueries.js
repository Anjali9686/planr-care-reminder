const { getDb } = require('../config/database');

function listPlantsByUser(userId, { search = '', category = '' } = {}) {
  const db = getDb();
  const conditions = ['p.user_id = ?'];
  const params = [userId];

  if (search && search.trim()) {
    const pattern = `%${search.trim()}%`;
    conditions.push('(p.plant_name LIKE ? OR p.plant_type LIKE ? OR p.notes LIKE ?)');
    params.push(pattern, pattern, pattern);
  }

  if (category && category.trim() && category.trim().toLowerCase() !== 'all') {
    conditions.push('LOWER(p.category) = LOWER(?)');
    params.push(category.trim());
  }

  const sql = `
    SELECT
      p.id,
      p.user_id,
      p.plant_name,
      p.plant_type,
      p.category,
      p.image,
      p.notes,
      p.created_at,
      p.updated_at,
      (SELECT COUNT(*) FROM reminders r WHERE r.plant_id = p.id AND r.completed = 0) AS pending_reminders_count
    FROM plants p
    WHERE ${conditions.join(' AND ')}
    ORDER BY p.created_at DESC, p.id DESC
  `;

  return db.prepare(sql).all(...params);
}

function findPlantByIdForUser(plantId, userId) {
  const db = getDb();
  return db.prepare(`
    SELECT
      p.id,
      p.user_id,
      p.plant_name,
      p.plant_type,
      p.category,
      p.image,
      p.notes,
      p.created_at,
      p.updated_at,
      (SELECT COUNT(*) FROM reminders r WHERE r.plant_id = p.id AND r.completed = 0) AS pending_reminders_count
    FROM plants p
    WHERE p.id = ? AND p.user_id = ?
  `).get(plantId, userId);
}

function createPlant({ userId, plantName, plantType, category, image, notes, createdAt }) {
  const db = getDb();
  let result;
  if (createdAt) {
    result = db.prepare(`
      INSERT INTO plants (user_id, plant_name, plant_type, category, image, notes, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
    `).run(userId, plantName, plantType || '', category, image || '', notes || '', createdAt);
  } else {
    result = db.prepare(`
      INSERT INTO plants (user_id, plant_name, plant_type, category, image, notes)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(userId, plantName, plantType || '', category, image || '', notes || '');
  }

  return findPlantByIdForUser(Number(result.lastInsertRowid), userId);
}

function updatePlantForUser(plantId, userId, { plantName, plantType, category, image, notes, createdAt }) {
  const db = getDb();
  const existing = findPlantByIdForUser(plantId, userId);
  if (!existing) {
    return null;
  }

  db.prepare(`
    UPDATE plants
    SET
      plant_name = ?,
      plant_type = ?,
      category = ?,
      image = ?,
      notes = ?,
      created_at = ?,
      updated_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `).run(
    plantName !== undefined ? plantName : existing.plant_name,
    plantType !== undefined ? plantType : existing.plant_type,
    category !== undefined ? category : existing.category,
    image !== undefined ? image : existing.image,
    notes !== undefined ? notes : existing.notes,
    createdAt !== undefined ? createdAt : existing.created_at,
    plantId,
    userId
  );

  return findPlantByIdForUser(plantId, userId);
}

function deletePlantForUser(plantId, userId) {
  const db = getDb();
  db.exec('BEGIN');
  try {
    const existing = findPlantByIdForUser(plantId, userId);
    if (!existing) {
      db.exec('ROLLBACK');
      return false;
    }

    // Explicitly remove notifications for this plant's reminders, then reminders, then plant
    // (also backed by ON DELETE CASCADE in schema)
    db.prepare(`
      DELETE FROM notifications
      WHERE user_id = ? AND reminder_id IN (
        SELECT id FROM reminders WHERE plant_id = ? AND user_id = ?
      )
    `).run(userId, plantId, userId);

    db.prepare(`
      DELETE FROM reminders WHERE plant_id = ? AND user_id = ?
    `).run(plantId, userId);

    const res = db.prepare(`
      DELETE FROM plants WHERE id = ? AND user_id = ?
    `).run(plantId, userId);

    db.exec('COMMIT');
    return res.changes > 0;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function countPlantsByUser(userId) {
  const db = getDb();
  const row = db.prepare('SELECT COUNT(*) AS count FROM plants WHERE user_id = ?').get(userId);
  return row ? row.count : 0;
}

function getRecentPlantsByUser(userId, limit = 5) {
  const db = getDb();
  return db.prepare(`
    SELECT id, user_id, plant_name, plant_type, category, image, notes, created_at, updated_at
    FROM plants
    WHERE user_id = ?
    ORDER BY created_at DESC, id DESC
    LIMIT ?
  `).all(userId, limit);
}

module.exports = {
  listPlantsByUser,
  findPlantByIdForUser,
  createPlant,
  updatePlantForUser,
  deletePlantForUser,
  countPlantsByUser,
  getRecentPlantsByUser
};
