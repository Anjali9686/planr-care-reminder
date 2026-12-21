const express = require('express');
const reminderController = require('../controllers/reminderController');
const { authenticate } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(authenticate);

router.get('/', reminderController.listReminders);
router.post('/', reminderController.createReminder);
router.get('/:id', reminderController.getReminder);
router.put('/:id', reminderController.updateReminder);
router.patch('/:id/complete', reminderController.completeReminder);
router.delete('/:id', reminderController.deleteReminder);

module.exports = router;
