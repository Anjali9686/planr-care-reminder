const { getDb } = require('../config/database');

function listNotificationsByUser(userId) {
  const db = getDb();
  return db.prepare(`
    SELECT
      n.id,
      n.user_id,
      n.reminder_id,
      n.title,
      n.message,
      n.type,
      n.is_read,
      n.created_at,
      r.activity,
      r.due_date,
      r.due_time,
      r.completed,
      p.plant_name
    FROM notifications n
    LEFT JOIN reminders r ON r.id = n.reminder_id
    LEFT JOIN plants p ON p.id = r.plant_id
    WHERE n.user_id = ?
    ORDER BY n.created_at DESC, n.id DESC
  `).all(userId);
}

function findNotificationByIdForUser(notificationId, userId) {
  const db = getDb();
  return db.prepare(`
    SELECT id, user_id, reminder_id, title, message, type, is_read, created_at
    FROM notifications
    WHERE id = ? AND user_id = ?
  `).get(notificationId, userId);
}

function findNotificationForReminderAndType(reminderId, type) {
  const db = getDb();
  return db.prepare(`
    SELECT id
    FROM notifications
    WHERE reminder_id = ? AND type = ?
    LIMIT 1
  `).get(reminderId, type);
}

function createNotification({ userId, reminderId = null, title, message, type = 'due' }) {
  const db = getDb();
  const result = db.prepare(`
    INSERT INTO notifications (user_id, reminder_id, title, message, type, is_read)
    VALUES (?, ?, ?, ?, ?, 0)
  `).run(userId, reminderId, title, message, type);

  return findNotificationByIdForUser(Number(result.lastInsertRowid), userId);
}

function markNotificationRead(notificationId, userId) {
  const db = getDb();
  const res = db.prepare(`
    UPDATE notifications
    SET is_read = 1
    WHERE id = ? AND user_id = ?
  `).run(notificationId, userId);

  if (res.changes === 0) {
    return null;
  }
  return findNotificationByIdForUser(notificationId, userId);
}

function markAllNotificationsRead(userId) {
  const db = getDb();
  const res = db.prepare(`
    UPDATE notifications
    SET is_read = 1
    WHERE user_id = ? AND is_read = 0
  `).run(userId);
  return res.changes;
}

function upsertPushSubscription(userId, endpoint, subscriptionObj) {
  const db = getDb();
  const json = JSON.stringify(subscriptionObj);
  db.prepare(`
    INSERT INTO push_subscriptions (user_id, endpoint, subscription_json)
    VALUES (?, ?, ?)
    ON CONFLICT(user_id, endpoint) DO UPDATE SET
      subscription_json = excluded.subscription_json,
      created_at = datetime('now')
  `).run(userId, endpoint, json);

  return db.prepare(`
    SELECT id, user_id, endpoint, created_at
    FROM push_subscriptions
    WHERE user_id = ? AND endpoint = ?
  `).get(userId, endpoint);
}

module.exports = {
  listNotificationsByUser,
  findNotificationByIdForUser,
  findNotificationForReminderAndType,
  createNotification,
  markNotificationRead,
  markAllNotificationsRead,
  upsertPushSubscription
};
