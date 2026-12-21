const express = require('express');
const dashboardController = require('../controllers/dashboardController');
const { authenticate } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(authenticate);

router.get('/stats', dashboardController.getStats);
router.get('/upcoming', dashboardController.getUpcoming);
router.get('/overdue', dashboardController.getOverdue);

module.exports = router;
