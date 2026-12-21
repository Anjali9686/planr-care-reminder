const plantQueries = require('../database/plantQueries');
const reminderQueries = require('../database/reminderQueries');
const notificationQueries = require('../database/notificationQueries');
const reminderService = require('../services/reminderService');
const notificationService = require('../services/notificationService');

function getStats(req, res, next) {
  try {
    notificationService.processDueReminders();

    const totalPlants = plantQueries.countPlantsByUser(req.user.id);
    const recentPlants = plantQueries.getRecentPlantsByUser(req.user.id, 5);
    const rawReminders = reminderQueries.listRemindersByUser(req.user.id);
    const reminders = reminderService.enrichReminders(rawReminders, req.user.timezone);

    let dueToday = 0;
    let dueNow = 0;
    let overdueCount = 0;
    let upcomingCount = 0;
    let completedTasks = 0;

    for (const r of reminders) {
      if (r.completed) {
        completedTasks += 1;
      } else {
        if (r.is_due_today) dueToday += 1;
        if (r.status === 'due') dueNow += 1;
        else if (r.status === 'overdue') overdueCount += 1;
        else if (r.status === 'upcoming') upcomingCount += 1;
      }
    }

    const notifications = notificationQueries.listNotificationsByUser(req.user.id);
    const unreadNotifications = notifications.filter((n) => n.is_read === 0).length;
    const nowInTz = reminderService.getNowInTimezone(req.user.timezone);

    return res.status(200).json({
      success: true,
      stats: {
        total_plants: totalPlants,
        total_reminders: reminders.length,
        due_today: dueToday,
        due_now: dueNow,
        overdue_count: overdueCount,
        upcoming_count: upcomingCount,
        completed_tasks: completedTasks,
        unread_notifications: unreadNotifications,
        timezone: nowInTz.timeZone,
        current_date: nowInTz.date,
        current_time: nowInTz.time
      },
      recent_plants: recentPlants
    });
  } catch (err) {
    return next(err);
  }
}

function getUpcoming(req, res, next) {
  try {
    notificationService.processDueReminders();

    const rawReminders = reminderQueries.listRemindersByUser(req.user.id);
    const reminders = reminderService
      .enrichReminders(rawReminders, req.user.timezone)
      .filter((r) => !r.completed && (r.status === 'upcoming' || r.status === 'due'))
      .sort((a, b) => {
        const cmpDate = a.due_date.localeCompare(b.due_date);
        if (cmpDate !== 0) return cmpDate;
        return a.due_time.localeCompare(b.due_time);
      });

    return res.status(200).json({
      success: true,
      reminders
    });
  } catch (err) {
    return next(err);
  }
}

function getOverdue(req, res, next) {
  try {
    notificationService.processDueReminders();

    const rawReminders = reminderQueries.listRemindersByUser(req.user.id);
    const reminders = reminderService
      .enrichReminders(rawReminders, req.user.timezone)
      .filter((r) => !r.completed && r.status === 'overdue')
      .sort((a, b) => {
        const cmpDate = a.due_date.localeCompare(b.due_date);
        if (cmpDate !== 0) return cmpDate;
        return a.due_time.localeCompare(b.due_time);
      });

    return res.status(200).json({
      success: true,
      reminders
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getStats,
  getUpcoming,
  getOverdue
};
