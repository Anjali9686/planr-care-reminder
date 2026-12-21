const { getDb } = require('../config/database');

function findUserByEmail(email) {
  const db = getDb();
  return db.prepare(`
    SELECT id, name, email, password_hash, timezone, created_at
    FROM users
    WHERE LOWER(email) = LOWER(?)
  `).get(email);
}

function findUserById(id) {
  const db = getDb();
  return db.prepare(`
    SELECT id, name, email, timezone, created_at
    FROM users
    WHERE id = ?
  `).get(id);
}

function createUser({ name, email, passwordHash, timezone }) {
  const db = getDb();
  const tz = timezone || process.env.APP_TIMEZONE || 'Asia/Kolkata';
  const result = db.prepare(`
    INSERT INTO users (name, email, password_hash, timezone)
    VALUES (?, LOWER(?), ?, ?)
  `).run(name, email, passwordHash, tz);

  return findUserById(Number(result.lastInsertRowid));
}

function updateUserTimezone(userId, timezone) {
  const db = getDb();
  db.prepare(`
    UPDATE users
    SET timezone = ?
    WHERE id = ?
  `).run(timezone, userId);

  return findUserById(userId);
}

module.exports = {
  findUserByEmail,
  findUserById,
  createUser,
  updateUserTimezone
};
