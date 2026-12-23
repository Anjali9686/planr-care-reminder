const bcrypt = require('bcrypt');
const userQueries = require('./userQueries');
const plantQueries = require('./plantQueries');
const reminderQueries = require('./reminderQueries');

const SAMPLE_PLANTS = [
  {
    plant_name: 'Money Plant',
    plant_type: 'Epipremnum aureum',
    category: 'Indoor',
    image: '/assets/images/money-plant.svg',
    notes: 'Thrives in bright, indirect sunlight. Allow top inch of soil to dry between waterings.'
  },
  {
    plant_name: 'Tulsi',
    plant_type: 'Ocimum tenuiflorum',
    category: 'Herb',
    image: '/assets/images/tulsi.svg',
    notes: 'Sacred Holy Basil. Needs 4-6 hours of morning sunlight and regular light pruning to stay bushy.'
  },
  {
    plant_name: 'Aloe Vera',
    plant_type: 'Aloe barbadensis miller',
    category: 'Succulent',
    image: '/assets/images/aloe-vera.svg',
    notes: 'Drought-tolerant medicinal succulent. Water deeply only when soil is completely dry.'
  },
  {
    plant_name: 'Snake Plant',
    plant_type: 'Dracaena trifasciata',
    category: 'Indoor',
    image: '/assets/images/snake-plant.svg',
    notes: 'Resilient air-purifying plant. Tolerates low light; avoid overwatering in winter.'
  },
  {
    plant_name: 'Peace Lily',
    plant_type: 'Spathiphyllum wallisii',
    category: 'Flowering',
    image: '/assets/images/peace-lily.svg',
    notes: 'Keep soil lightly moist and wipe broad leaves monthly to help photosynthesis.'
  },
  {
    plant_name: 'Rose',
    plant_type: 'Rosa chinensis',
    category: 'Outdoor',
    image: '/assets/images/rose.svg',
    notes: 'Loves full sun and rich compost. Deadhead spent blooms weekly for continuous flowering.'
  },
  {
    plant_name: 'Spider Plant',
    plant_type: 'Chlorophytum comosum',
    category: 'Indoor',
    image: '/assets/images/spider-plant.svg',
    notes: 'Fast-growing hanging foliage plant. Prefers filtered water and medium indirect light.'
  }
];

function seedSamplePlantsForUser(userId) {
  const existing = plantQueries.listPlantsByUser(userId);
  const existingNames = new Set(existing.map((p) => p.plant_name.toLowerCase()));
  const inserted = [];

  for (const sample of SAMPLE_PLANTS) {
    if (!existingNames.has(sample.plant_name.toLowerCase())) {
      const created = plantQueries.createPlant({
        userId,
        plantName: sample.plant_name,
        plantType: sample.plant_type,
        category: sample.category,
        image: sample.image,
        notes: sample.notes
      });
      inserted.push(created);
    }
  }

  return inserted;
}

function getDateOffsetStr(daysOffset) {
  const d = new Date(Date.now() + daysOffset * 86400000);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

async function ensureDemoAccount() {
  const demoEmail = 'plantcare.reminder22@gmail.com';
  const existing = userQueries.findUserByEmail(demoEmail);
  if (existing) {
    return existing;
  }

  const passwordHash = await bcrypt.hash('PlantCare123!', 10);
  const user = userQueries.createUser({
    name: 'Aarav Sharma',
    email: demoEmail,
    passwordHash,
    timezone: process.env.APP_TIMEZONE || 'Asia/Kolkata'
  });

  const seededPlants = seedSamplePlantsForUser(user.id);
  if (seededPlants.length >= 4) {
    reminderQueries.createReminder({
      userId: user.id,
      plantId: seededPlants[0].id,
      activity: 'Watering',
      dueDate: getDateOffsetStr(0),
      dueTime: '23:30',
      notes: 'Check topsoil moisture before watering',
      repeatFrequency: 'weekly'
    });
    reminderQueries.createReminder({
      userId: user.id,
      plantId: seededPlants[1].id,
      activity: 'Pruning',
      dueDate: getDateOffsetStr(1),
      dueTime: '09:00',
      notes: 'Pinch off flower buds to encourage fresh leaves',
      repeatFrequency: 'weekly'
    });
    reminderQueries.createReminder({
      userId: user.id,
      plantId: seededPlants[4] ? seededPlants[4].id : seededPlants[2].id,
      activity: 'Leaf Cleaning',
      dueDate: getDateOffsetStr(-1),
      dueTime: '10:00',
      notes: 'Wipe dust gently with a damp microfiber cloth',
      repeatFrequency: 'monthly'
    });
  }

  return user;
}

module.exports = {
  SAMPLE_PLANTS,
  seedSamplePlantsForUser,
  ensureDemoAccount
};
