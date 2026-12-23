const { getDb } = require('../config/database');
const reminderQueries = require('../database/reminderQueries');
const notificationQueries = require('../database/notificationQueries');
const { getNowInTimezone } = require('./reminderService');
const transporter = {
  sendMail: async ({ to, subject, text }) => {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': process.env.BREVO_API_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
      sender: { name: 'PlantCare', email: process.env.BREVO_SENDER_EMAIL },
        
        to: [{ email: to }],
        subject,
        textContent: text
      })
    });
    if (!res.ok) throw new Error('Brevo: ' + (await res.text()));
  }
};

let schedulerTimer = null;
let isProcessing = false;

/**
 * Scan incomplete & unalerted reminders and emit one notification when scheduled time arrives.
 * Completed reminders are excluded at the SQL level and never generate due notifications.
 * Uses the alerted flag atomically to prevent duplicate notifications.
 */
function processDueReminders(referenceDate = new Date()) {
  if (isProcessing) {
    return [];
  }

  isProcessing = true;
  const createdNotifications = [];

  try {
    const db = getDb();
    const candidates = reminderQueries.listUnalertedIncompleteReminders();

    for (const r of candidates) {
      const now = getNowInTimezone(r.timezone, referenceDate);
      const scheduledKey = `${r.due_date} ${r.due_time}`;
      const nowKey = `${now.date} ${now.time}`;

      if (scheduledKey <= nowKey) {
        const isExactMinute = scheduledKey === nowKey;
        const type = isExactMinute ? 'due' : 'overdue';

        db.exec('BEGIN');
        try {
          const marked = reminderQueries.markReminderAlerted(r.id);
          if (marked) {
            const alreadyDue = notificationQueries.findNotificationForReminderAndType(r.id, 'due');
            const alreadyOverdue = notificationQueries.findNotificationForReminderAndType(
              r.id,
              'overdue'
            );

            if (!alreadyDue && !alreadyOverdue) {
              const title = isExactMinute
                ? `Care Due Now: ${r.activity} (${r.plant_name})`
                : `Care Overdue: ${r.activity} (${r.plant_name})`;
              const message = isExactMinute
                ? `It is time to ${r.activity.toLowerCase()} your ${r.plant_name} (${r.due_date} at ${r.due_time}).`
                : `${r.activity} for ${r.plant_name} was scheduled for ${r.due_date} at ${r.due_time}.`;

              const created = notificationQueries.createNotification({
                userId: r.user_id,
                reminderId: r.id,
                title,
                message,
                type
              });
              createdNotifications.push(created);
              if (r.email) {
  transporter.sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to: r.email,
    subject: title,
    text: message
  }).then(() => console.log('Email sent to', r.email))
    .catch(e => console.error('Email error', e.message));
}
            }
          }
          db.exec('COMMIT');
        } catch (err) {
          db.exec('ROLLBACK');
          console.error('Error processing due reminder', r.id, err);
        }
      }
    }
  } finally {
    isProcessing = false;
  }

  return createdNotifications;
}

function startScheduler(intervalMs) {
  if (schedulerTimer) {
    return schedulerTimer;
  }

  const parsed = Number(intervalMs || process.env.SCHEDULER_INTERVAL_MS || 30000);
  const safeInterval = Number.isFinite(parsed) && parsed >= 1000 ? parsed : 30000;

  // Immediate check on startup
  processDueReminders();

  schedulerTimer = setInterval(() => {
    try {
      processDueReminders();
    } catch (err) {
      console.error('Scheduler cycle failed:', err);
    }
  }, safeInterval);

  return schedulerTimer;
}

function stopScheduler() {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}

module.exports = {
  processDueReminders,
  startScheduler,
  stopScheduler
};
