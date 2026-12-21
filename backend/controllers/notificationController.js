const notificationQueries = require('../database/notificationQueries');
const reminderQueries = require('../database/reminderQueries');
const reminderService = require('../services/reminderService');
const notificationService = require('../services/notificationService');
const { AppError } = require('../middleware/errorMiddleware');

function parsePositiveId(rawId) {
  const num = Number(rawId);
  return Number.isInteger(num) && num > 0 ? num : null;
}

function listNotifications(req, res, next) {
  try {
    notificationService.processDueReminders();

    const notifications = notificationQueries
      .listNotificationsByUser(req.user.id)
      .map((n) => ({
        ...n,
        is_read: Boolean(n.is_read)
      }));

    // Also provide upcoming incomplete reminders for the Upcoming tab in Notification Center
    const rawReminders = reminderQueries.listRemindersByUser(req.user.id);
    const upcoming = reminderService
      .enrichReminders(rawReminders, req.user.timezone)
      .filter((r) => !r.completed && r.status === 'upcoming')
      .sort((a, b) => {
        const cmp = a.due_date.localeCompare(b.due_date);
        return cmp !== 0 ? cmp : a.due_time.localeCompare(b.due_time);
      });

    const unreadCount = notifications.filter((n) => !n.is_read).length;

    return res.status(200).json({
      success: true,
      notifications,
      upcoming,
      unread_count: unreadCount
    });
  } catch (err) {
    return next(err);
  }
}

function markAsRead(req, res, next) {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) {
      return next(new AppError('Invalid notification ID.', 400));
    }

    const updated = notificationQueries.markNotificationRead(id, req.user.id);
    if (!updated) {
      return next(new AppError('Notification not found.', 404));
    }

    return res.status(200).json({
      success: true,
      notification: {
        ...updated,
        is_read: Boolean(updated.is_read)
      }
    });
  } catch (err) {
    return next(err);
  }
}

function markAllAsRead(req, res, next) {
  try {
    const changed = notificationQueries.markAllNotificationsRead(req.user.id);
    return res.status(200).json({
      success: true,
      message: `${changed} notification(s) marked as read.`,
      updated_count: changed
    });
  } catch (err) {
    return next(err);
  }
}

function subscribePush(req, res, next) {
  try {
    const endpoint =
      typeof req.body.endpoint === 'string' && req.body.endpoint.trim()
        ? req.body.endpoint.trim()
        : '';

    if (!endpoint) {
      return next(new AppError('Subscription endpoint is required.', 400));
    }

    const saved = notificationQueries.upsertPushSubscription(req.user.id, endpoint, req.body);
    return res.status(201).json({
      success: true,
      message: 'Notification subscription saved.',
      subscription: saved
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listNotifications,
  markAsRead,
  markAllAsRead,
  subscribePush
};
