const plantQueries = require('../database/plantQueries');
const reminderQueries = require('../database/reminderQueries');
const reminderService = require('../services/reminderService');
const notificationService = require('../services/notificationService');
const { AppError } = require('../middleware/errorMiddleware');

const VALID_FREQUENCIES = new Set(['none', 'daily', 'weekly', 'monthly']);

function parsePositiveId(rawId) {
  const num = Number(rawId);
  return Number.isInteger(num) && num > 0 ? num : null;
}

function isValidDateString(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }
  const d = new Date(`${dateStr}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === dateStr;
}

function isValidTimeString(timeStr) {
  return typeof timeStr === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(timeStr);
}

function listReminders(req, res, next) {
  try {
    notificationService.processDueReminders();

    const rows = reminderQueries.listRemindersByUser(req.user.id);
    let enriched = reminderService.enrichReminders(rows, req.user.timezone);

    // Ensure consistent chronological sort by due_date and due_time
    enriched.sort((a, b) => {
      const cmpDate = a.due_date.localeCompare(b.due_date);
      if (cmpDate !== 0) return cmpDate;
      const cmpTime = a.due_time.localeCompare(b.due_time);
      if (cmpTime !== 0) return cmpTime;
      return a.id - b.id;
    });

    const filter = typeof req.query.filter === 'string' ? req.query.filter.trim().toLowerCase() : 'all';
    const plantId = req.query.plant_id ? parsePositiveId(req.query.plant_id) : null;
    const month = typeof req.query.month === 'string' ? req.query.month.trim() : '';

    if (plantId) {
      enriched = enriched.filter((r) => r.plant_id === plantId);
    }

    if (month && /^\d{4}-\d{2}$/.test(month)) {
      enriched = enriched.filter((r) => r.due_date.startsWith(`${month}-`));
    }

    if (filter === 'upcoming') {
      enriched = enriched.filter((r) => r.status === 'upcoming' || r.status === 'due');
    } else if (filter === 'due') {
      enriched = enriched.filter((r) => r.status === 'due');
    } else if (filter === 'due_today') {
      enriched = enriched.filter((r) => r.is_due_today && !r.completed);
    } else if (filter === 'overdue') {
      enriched = enriched.filter((r) => r.status === 'overdue');
    } else if (filter === 'completed') {
      enriched = enriched.filter((r) => r.completed);
    }

    return res.status(200).json({
      success: true,
      reminders: enriched
    });
  } catch (err) {
    return next(err);
  }
}

function getReminder(req, res, next) {
  try {
    const reminderId = parsePositiveId(req.params.id);
    if (!reminderId) {
      return next(new AppError('Invalid reminder ID.', 400));
    }

    const row = reminderQueries.findReminderByIdForUser(reminderId, req.user.id);
    if (!row) {
      return next(new AppError('Reminder not found.', 404));
    }

    return res.status(200).json({
      success: true,
      reminder: reminderService.enrichReminder(row, req.user.timezone)
    });
  } catch (err) {
    return next(err);
  }
}

function createReminder(req, res, next) {
  try {
    const plantId = parsePositiveId(req.body.plant_id);
    const activity = typeof req.body.activity === 'string' ? req.body.activity.trim() : '';
    const dueDate = typeof req.body.due_date === 'string' ? req.body.due_date.trim() : '';
    const dueTime = typeof req.body.due_time === 'string' ? req.body.due_time.trim() : '';
    const notes = typeof req.body.notes === 'string' ? req.body.notes.trim() : '';
    const repeatFrequency =
      typeof req.body.repeat_frequency === 'string'
        ? req.body.repeat_frequency.trim().toLowerCase()
        : 'none';

    if (!plantId) {
      return next(new AppError('Please select a valid plant.', 400));
    }

    const plant = plantQueries.findPlantByIdForUser(plantId, req.user.id);
    if (!plant) {
      return next(new AppError('Selected plant was not found.', 404));
    }

    if (activity.length < 2 || activity.length > 100) {
      return next(new AppError('Care activity must be between 2 and 100 characters.', 400));
    }

    if (!isValidDateString(dueDate)) {
      return next(new AppError('Valid due date (YYYY-MM-DD) is required.', 400));
    }

    if (!isValidTimeString(dueTime)) {
      return next(new AppError('Valid due time (HH:MM in 24-hour format) is required.', 400));
    }

    if (!VALID_FREQUENCIES.has(repeatFrequency)) {
      return next(new AppError('Repeat frequency must be none, daily, weekly, or monthly.', 400));
    }

    const created = reminderQueries.createReminder({
      userId: req.user.id,
      plantId,
      activity,
      dueDate,
      dueTime,
      notes,
      repeatFrequency
    });

    // If reminder is already due/overdue at creation time, let scheduler generate notification immediately
    notificationService.processDueReminders();
    const fresh = reminderQueries.findReminderByIdForUser(created.id, req.user.id);

    return res.status(201).json({
      success: true,
      message: 'Reminder created successfully.',
      reminder: reminderService.enrichReminder(fresh, req.user.timezone)
    });
  } catch (err) {
    return next(err);
  }
}

function updateReminder(req, res, next) {
  try {
    const reminderId = parsePositiveId(req.params.id);
    if (!reminderId) {
      return next(new AppError('Invalid reminder ID.', 400));
    }

    const existing = reminderQueries.findReminderByIdForUser(reminderId, req.user.id);
    if (!existing) {
      return next(new AppError('Reminder not found.', 404));
    }

    let plantId;
    if (req.body.plant_id !== undefined) {
      plantId = parsePositiveId(req.body.plant_id);
      if (!plantId) {
        return next(new AppError('Invalid plant ID.', 400));
      }
      const plant = plantQueries.findPlantByIdForUser(plantId, req.user.id);
      if (!plant) {
        return next(new AppError('Selected plant was not found.', 404));
      }
    }

    const activity =
      req.body.activity !== undefined ? String(req.body.activity).trim() : undefined;
    const dueDate =
      req.body.due_date !== undefined ? String(req.body.due_date).trim() : undefined;
    const dueTime =
      req.body.due_time !== undefined ? String(req.body.due_time).trim() : undefined;
    const notes = req.body.notes !== undefined ? String(req.body.notes).trim() : undefined;
    const repeatFrequency =
      req.body.repeat_frequency !== undefined
        ? String(req.body.repeat_frequency).trim().toLowerCase()
        : undefined;

    if (activity !== undefined && (activity.length < 2 || activity.length > 100)) {
      return next(new AppError('Care activity must be between 2 and 100 characters.', 400));
    }
    if (dueDate !== undefined && !isValidDateString(dueDate)) {
      return next(new AppError('Valid due date (YYYY-MM-DD) is required.', 400));
    }
    if (dueTime !== undefined && !isValidTimeString(dueTime)) {
      return next(new AppError('Valid due time (HH:MM in 24-hour format) is required.', 400));
    }
    if (repeatFrequency !== undefined && !VALID_FREQUENCIES.has(repeatFrequency)) {
      return next(new AppError('Repeat frequency must be none, daily, weekly, or monthly.', 400));
    }

    reminderQueries.updateReminderForUser(reminderId, req.user.id, {
      plantId,
      activity,
      dueDate,
      dueTime,
      notes,
      repeatFrequency
    });

    notificationService.processDueReminders();
    const fresh = reminderQueries.findReminderByIdForUser(reminderId, req.user.id);

    return res.status(200).json({
      success: true,
      message: 'Reminder updated successfully.',
      reminder: reminderService.enrichReminder(fresh, req.user.timezone)
    });
  } catch (err) {
    return next(err);
  }
}

function completeReminder(req, res, next) {
  try {
    const reminderId = parsePositiveId(req.params.id);
    if (!reminderId) {
      return next(new AppError('Invalid reminder ID.', 400));
    }

    const result = reminderService.completeReminderWithRecurrence(
      reminderId,
      req.user.id,
      req.user.timezone
    );

    if (!result) {
      return next(new AppError('Reminder not found.', 404));
    }

    return res.status(200).json({
      success: true,
      message: result.alreadyCompleted
        ? 'Reminder was already marked completed.'
        : result.nextReminder
          ? 'Reminder completed and next recurring reminder scheduled.'
          : 'Reminder marked as completed.',
      reminder: result.reminder,
      next_reminder: result.nextReminder
    });
  } catch (err) {
    return next(err);
  }
}

function deleteReminder(req, res, next) {
  try {
    const reminderId = parsePositiveId(req.params.id);
    if (!reminderId) {
      return next(new AppError('Invalid reminder ID.', 400));
    }

    const deleted = reminderQueries.deleteReminderForUser(reminderId, req.user.id);
    if (!deleted) {
      return next(new AppError('Reminder not found.', 404));
    }

    return res.status(200).json({
      success: true,
      message: 'Reminder deleted successfully.'
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listReminders,
  getReminder,
  createReminder,
  updateReminder,
  completeReminder,
  deleteReminder
};
