const express = require('express');
const plantController = require('../controllers/plantController');
const { authenticate } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(authenticate);

router.post('/seed', plantController.seedPlants);
router.get('/', plantController.listPlants);
router.post('/', plantController.createPlant);
router.get('/:id', plantController.getPlant);
router.put('/:id', plantController.updatePlant);
router.delete('/:id', plantController.deletePlant);

module.exports = router;
