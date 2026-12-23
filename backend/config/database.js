const fs = require('fs');
const path = require('path');
const Database = require('libsql');
let dbInstance = null;

/**
 * Resolve the SQLite file path from environment or default location.
 * Supports ':memory:' for isolated tests.
 */
function resolveDbPath() {
  const configured = process.env.DB_PATH || './database/plantcare.db';
  if (configured === ':memory:') {
    return ':memory:';
  }
  const backendRoot = path.resolve(__dirname, '..');
  return path.isAbsolute(configured) ? configured : path.resolve(backendRoot, configured);
}

/**
 * Initialize SQLite database, enforce foreign keys, create tables and indexes.
 */
function initDatabase() {
  if (dbInstance) {
    return dbInstance;
  }

  const dbPath = resolveDbPath();
  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = process.env.TURSO_DATABASE_URL?
  new Database(process.env.TURSO_DATABASE_URL, { authToken: process.env.TURSO_AUTH_TOKEN }) : new Database(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');

  const defaultTz = process.env.APP_TIMEZONE || 'Asia/Kolkata';

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      timezone TEXT NOT NULL DEFAULT '${defaultTz.replace(/'/g, "''")}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS plants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      plant_name TEXT NOT NULL,
      plant_type TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL,
      image TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reminders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      plant_id INTEGER NOT NULL,
      activity TEXT NOT NULL,
      due_date TEXT NOT NULL,
      due_time TEXT NOT NULL,
      notes TEXT DEFAULT '',
      repeat_frequency TEXT NOT NULL DEFAULT 'none' CHECK (repeat_frequency IN ('none', 'daily', 'weekly', 'monthly')),
      completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
      completed_at TEXT DEFAULT NULL,
      alerted INTEGER NOT NULL DEFAULT 0 CHECK (alerted IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (plant_id) REFERENCES plants(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      reminder_id INTEGER,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'due',
      is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (reminder_id) REFERENCES reminders(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      endpoint TEXT NOT NULL,
      subscription_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE(user_id, endpoint)
    );

    CREATE INDEX IF NOT EXISTS idx_plants_user_id ON plants(user_id);
    CREATE INDEX IF NOT EXISTS idx_plants_user_category ON plants(user_id, category);
    CREATE INDEX IF NOT EXISTS idx_reminders_user_id ON reminders(user_id);
    CREATE INDEX IF NOT EXISTS idx_reminders_plant_id ON reminders(plant_id);
    CREATE INDEX IF NOT EXISTS idx_reminders_due_lookup ON reminders(user_id, completed, due_date, due_time);
    CREATE INDEX IF NOT EXISTS idx_reminders_scheduler ON reminders(completed, alerted, due_date, due_time);
    CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, is_read, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_notifications_reminder_id ON notifications(reminder_id);
  `);

  dbInstance = db;
  return dbInstance;
}

/**
 * Get the initialized SQLite database instance.
 */
function getDb() {
  if (!dbInstance) {
    return initDatabase();
  }
  return dbInstance;
}

/**
 * Close the database connection (used in tests and graceful shutdown).
 */
function closeDatabase() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

module.exports = {
  initDatabase,
  getDb,
  closeDatabase,
  resolveDbPath
};
