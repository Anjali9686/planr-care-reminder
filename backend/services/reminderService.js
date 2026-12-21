const { getDb } = require('../config/database');
const reminderQueries = require('../database/reminderQueries');
const notificationQueries = require('../database/notificationQueries');

function isValidTimeZone(tz) {
  if (!tz || typeof tz !== 'string') return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function resolveUserTimeZone(tz) {
  if (isValidTimeZone(tz)) return tz;
  const fallback = process.env.APP_TIMEZONE || 'Asia/Kolkata';
  return isValidTimeZone(fallback) ? fallback : 'UTC';
}

/**
 * Returns { date: 'YYYY-MM-DD', time: 'HH:MM', timeZone } in the user's configured timezone.
 */
function getNowInTimezone(timezone, referenceDate = new Date()) {
  const tz = resolveUserTimeZone(timezone);
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  });

  const parts = {};
  for (const part of formatter.formatToParts(referenceDate)) {
    if (part.type !== 'literal') {
      parts[part.type] = part.value;
    }
  }

  const hour = parts.hour === '24' ? '00' : parts.hour;
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${hour}:${parts.minute}`,
    timeZone: tz
  };
}

/**
 * Classify a reminder relative to current time in the user's configured timezone:
 * - completed: completed === 1
 * - due: scheduled YYYY-MM-DD HH:MM === current YYYY-MM-DD HH:MM
 * - overdue: scheduled < current
 * - upcoming: scheduled > current
 */
function classifyReminder(reminder, timezone, referenceDate = new Date()) {
  const now = getNowInTimezone(timezone, referenceDate);
  if (reminder.completed === 1) {
    return {
      status: 'completed',
      is_due_today: false,
      now_date: now.date,
      now_time: now.time
    };
  }

  const scheduledKey = `${reminder.due_date} ${reminder.due_time}`;
  const nowKey = `${now.date} ${now.time}`;

  let status = 'upcoming';
  if (scheduledKey === nowKey) {
    status = 'due';
  } else if (scheduledKey < nowKey) {
    status = 'overdue';
  }

  return {
    status,
    is_due_today: reminder.due_date === now.date,
    now_date: now.date,
    now_time: now.time
  };
}

function enrichReminder(reminder, timezone, referenceDate = new Date()) {
  const meta = classifyReminder(reminder, timezone, referenceDate);
  return {
    ...reminder,
    completed: Boolean(reminder.completed),
    alerted: Boolean(reminder.alerted),
    status: meta.status,
    is_due_today: meta.is_due_today
  };
}

function enrichReminders(reminders, timezone, referenceDate = new Date()) {
  return reminders.map((r) => enrichReminder(r, timezone, referenceDate));
}

/**
 * Compute next due_date & due_time for recurring reminders.
 * Uses calendar arithmetic in UTC to avoid DST shifts on date strings.
 */
function computeNextOccurrence(dueDate, dueTime, repeatFrequency) {
  if (!repeatFrequency || repeatFrequency === 'none') {
    return null;
  }

  const [year, month, day] = dueDate.split('-').map(Number);

  if (repeatFrequency === 'daily') {
    const dt = new Date(Date.UTC(year, month - 1, day + 1));
    return {
      dueDate: dt.toISOString().slice(0, 10),
      dueTime
    };
  }

  if (repeatFrequency === 'weekly') {
    const dt = new Date(Date.UTC(year, month - 1, day + 7));
    return {
      dueDate: dt.toISOString().slice(0, 10),
      dueTime
    };
  }

  if (repeatFrequency === 'monthly') {
    const targetMonthIndex = month; // month is 1-based, so next month index (0-based) is `month`
    const targetYear = year + Math.floor(targetMonthIndex / 12);
    const normalizedMonth = (targetMonthIndex % 12) + 1;
    const daysInTargetMonth = new Date(Date.UTC(targetYear, normalizedMonth, 0)).getUTCDate();
    const clampedDay = Math.min(day, daysInTargetMonth);
    const mm = String(normalizedMonth).padStart(2, '0');
    const dd = String(clampedDay).padStart(2, '0');
    return {
      dueDate: `${targetYear}-${mm}-${dd}`,
      dueTime
    };
  }

  return null;
}

/**
 * Mark a reminder completed inside a transaction, emit a completed-task notification once,
 * and generate exactly one next occurrence if recurring.
 */
function completeReminderWithRecurrence(reminderId, userId, timezone) {
  const db = getDb();
  db.exec('BEGIN');
  try {
    const existing = reminderQueries.findReminderByIdForUser(reminderId, userId);
    if (!existing) {
      db.exec('ROLLBACK');
      return null;
    }

    if (existing.completed === 1) {
      db.exec('COMMIT');
      return {
        reminder: enrichReminder(existing, timezone),
        nextReminder: null,
        alreadyCompleted: true
      };
    }

    const updated = reminderQueries.markReminderCompleted(reminderId, userId);

    // Log a completed-task notification once
    const existingCompletedNote = notificationQueries.findNotificationForReminderAndType(
      reminderId,
      'completed'
    );
    if (!existingCompletedNote) {
      notificationQueries.createNotification({
        userId,
        reminderId,
        title: `Completed: ${existing.activity} (${existing.plant_name})`,
        message: `You completed ${existing.activity.toLowerCase()} for ${existing.plant_name}.`,
        type: 'completed'
      });
    }

    let nextReminder = null;
    const nextSlot = computeNextOccurrence(
      existing.due_date,
      existing.due_time,
      existing.repeat_frequency
    );

    if (nextSlot) {
      const duplicate = reminderQueries.findMatchingUncompletedRecurring(
        userId,
        existing.plant_id,
        existing.activity,
        nextSlot.dueDate,
        nextSlot.dueTime
      );

      if (!duplicate) {
        const createdNext = reminderQueries.createReminder({
          userId,
          plantId: existing.plant_id,
          activity: existing.activity,
          dueDate: nextSlot.dueDate,
          dueTime: nextSlot.dueTime,
          notes: existing.notes,
          repeatFrequency: existing.repeat_frequency
        });
        nextReminder = enrichReminder(createdNext, timezone);
      }
    }

    db.exec('COMMIT');
    return {
      reminder: enrichReminder(updated, timezone),
      nextReminder,
      alreadyCompleted: false
    };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

module.exports = {
  isValidTimeZone,
  resolveUserTimeZone,
  getNowInTimezone,
  classifyReminder,
  enrichReminder,
  enrichReminders,
  computeNextOccurrence,
  completeReminderWithRecurrence
};
