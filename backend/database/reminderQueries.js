const { getDb } = require('../config/database');

const REMINDER_SELECT = `
  SELECT
    r.id,
    r.user_id,
    r.plant_id,
    r.activity,
    r.due_date,
    r.due_time,
    r.notes,
    r.repeat_frequency,
    r.completed,
    r.completed_at,
    r.alerted,
    r.created_at,
    r.updated_at,
    p.plant_name,
    p.plant_type,
    p.category AS plant_category,
    p.image AS plant_image
  FROM reminders r
  INNER JOIN plants p ON p.id = r.plant_id
`;

function listRemindersByUser(userId) {
  const db = getDb();
  return db.prepare(`
    ${REMINDER_SELECT}
    WHERE r.user_id = ?
    ORDER BY r.completed ASC, r.due_date ASC, r.due_time ASC, r.id ASC
  `).all(userId);
}

function findReminderByIdForUser(reminderId, userId) {
  const db = getDb();
  return db.prepare(`
    ${REMINDER_SELECT}
    WHERE r.id = ? AND r.user_id = ?
  `).get(reminderId, userId);
}

function createReminder({
  userId,
  plantId,
  activity,
  dueDate,
  dueTime,
  notes,
  repeatFrequency = 'none'
}) {
  const db = getDb();
  const result = db.prepare(`
    INSERT INTO reminders (
      user_id, plant_id, activity, due_date, due_time, notes, repeat_frequency, completed, alerted
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0)
  `).run(userId, plantId, activity, dueDate, dueTime, notes || '', repeatFrequency);

  return findReminderByIdForUser(Number(result.lastInsertRowid), userId);
}

function updateReminderForUser(
  reminderId,
  userId,
  { plantId, activity, dueDate, dueTime, notes, repeatFrequency }
) {
  const db = getDb();
  const existing = findReminderByIdForUser(reminderId, userId);
  if (!existing) {
    return null;
  }

  const nextDueDate = dueDate !== undefined ? dueDate : existing.due_date;
  const nextDueTime = dueTime !== undefined ? dueTime : existing.due_time;
  const scheduleChanged = nextDueDate !== existing.due_date || nextDueTime !== existing.due_time;

  db.prepare(`
    UPDATE reminders
    SET
      plant_id = ?,
      activity = ?,
      due_date = ?,
      due_time = ?,
      notes = ?,
      repeat_frequency = ?,
      alerted = ?,
      updated_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `).run(
    plantId !== undefined ? plantId : existing.plant_id,
    activity !== undefined ? activity : existing.activity,
    nextDueDate,
    nextDueTime,
    notes !== undefined ? notes : existing.notes,
    repeatFrequency !== undefined ? repeatFrequency : existing.repeat_frequency,
    scheduleChanged && existing.completed === 0 ? 0 : existing.alerted,
    reminderId,
    userId
  );

  return findReminderByIdForUser(reminderId, userId);
}

function markReminderCompleted(reminderId, userId) {
  const db = getDb();
  db.prepare(`
    UPDATE reminders
    SET
      completed = 1,
      completed_at = datetime('now'),
      updated_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `).run(reminderId, userId);

  return findReminderByIdForUser(reminderId, userId);
}

function findMatchingUncompletedRecurring(userId, plantId, activity, dueDate, dueTime) {
  const db = getDb();
  return db.prepare(`
    SELECT id
    FROM reminders
    WHERE user_id = ?
      AND plant_id = ?
      AND LOWER(activity) = LOWER(?)
      AND due_date = ?
      AND due_time = ?
      AND completed = 0
    LIMIT 1
  `).get(userId, plantId, activity, dueDate, dueTime);
}

function deleteReminderForUser(reminderId, userId) {
  const db = getDb();
  db.exec('BEGIN');
  try {
    db.prepare(`
      DELETE FROM notifications WHERE reminder_id = ? AND user_id = ?
    `).run(reminderId, userId);

    const res = db.prepare(`
      DELETE FROM reminders WHERE id = ? AND user_id = ?
    `).run(reminderId, userId);

    db.exec('COMMIT');
    return res.changes > 0;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function listUnalertedIncompleteReminders() {
  const db = getDb();
  return db.prepare(`
    SELECT
      r.id,
      r.user_id,
      r.plant_id,
      r.activity,
      r.due_date,
      r.due_time,
      r.notes,
      r.repeat_frequency,
      r.completed,
      r.alerted,
      p.plant_name,
      u.timezone,
      u.email
    FROM reminders r
    INNER JOIN plants p ON p.id = r.plant_id
    INNER JOIN users u ON u.id = r.user_id
    WHERE r.completed = 0 AND r.alerted = 0
    ORDER BY r.due_date ASC, r.due_time ASC
  `).all();
}

function markReminderAlerted(reminderId) {
  const db = getDb();
  const res = db.prepare(`
    UPDATE reminders
    SET alerted = 1, updated_at = datetime('now')
    WHERE id = ? AND alerted = 0 AND completed = 0
  `).run(reminderId);
  return res.changes > 0;
}

module.exports = {
  listRemindersByUser,
  findReminderByIdForUser,
  createReminder,
  updateReminderForUser,
  markReminderCompleted,
  findMatchingUncompletedRecurring,
  deleteReminderForUser,
  listUnalertedIncompleteReminders,
  markReminderAlerted
};
