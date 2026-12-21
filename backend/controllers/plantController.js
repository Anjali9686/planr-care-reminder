const plantQueries = require('../database/plantQueries');
const { seedSamplePlantsForUser } = require('../database/seedData');
const { AppError } = require('../middleware/errorMiddleware');

function parsePositiveId(rawId) {
  const num = Number(rawId);
  return Number.isInteger(num) && num > 0 ? num : null;
}

function validateImageValue(image) {
  if (!image) return '';
  if (typeof image !== 'string') return null;
  const trimmed = image.trim();
  if (!trimmed) return '';
  if (trimmed.length > 2000000) return null;

  const allowedRelative = trimmed.startsWith('/assets/');
  const allowedHttp = /^https?:\/\/.+/i.test(trimmed);
  const allowedData = /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/i.test(
    trimmed
  );

  if (allowedRelative || allowedHttp || allowedData) {
    return trimmed;
  }
  return null;
}

function parseCreatedAt(dateStr) {
  if (dateStr === undefined || dateStr === null || dateStr === '') {
    return undefined;
  }
  const trimmed = String(dateStr).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const d = new Date(`${trimmed}T00:00:00Z`);
    if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== trimmed) {
      return null;
    }
    return `${trimmed} 00:00:00`;
  }
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(trimmed)) {
    return trimmed.replace('T', ' ');
  }
  return null;
}

function listPlants(req, res, next) {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search : '';
    const category = typeof req.query.category === 'string' ? req.query.category : '';
    const plants = plantQueries.listPlantsByUser(req.user.id, { search, category });
    return res.status(200).json({
      success: true,
      plants
    });
  } catch (err) {
    return next(err);
  }
}

function getPlant(req, res, next) {
  try {
    const plantId = parsePositiveId(req.params.id);
    if (!plantId) {
      return next(new AppError('Invalid plant ID.', 400));
    }

    const plant = plantQueries.findPlantByIdForUser(plantId, req.user.id);
    if (!plant) {
      return next(new AppError('Plant not found.', 404));
    }

    return res.status(200).json({
      success: true,
      plant
    });
  } catch (err) {
    return next(err);
  }
}

function createPlant(req, res, next) {
  try {
    const plantName = typeof req.body.plant_name === 'string' ? req.body.plant_name.trim() : '';
    const rawType = req.body.plant_type !== undefined ? req.body.plant_type : req.body.species;
    const plantType = typeof rawType === 'string' ? rawType.trim() : '';
    const category = typeof req.body.category === 'string' ? req.body.category.trim() : '';
    const notes = typeof req.body.notes === 'string' ? req.body.notes.trim() : '';
    const image = validateImageValue(req.body.image);
    const createdAt = parseCreatedAt(req.body.created_at || req.body.date_added);

    if (plantName.length < 1 || plantName.length > 100) {
      return next(new AppError('Plant name is required and must be under 100 characters.', 400));
    }
    if (category.length < 2 || category.length > 50) {
      return next(new AppError('Category is required (2-50 characters).', 400));
    }
    if (image === null) {
      return next(new AppError('Invalid image URL or image format.', 400));
    }
    if (createdAt === null) {
      return next(new AppError('Invalid date added format. Expected YYYY-MM-DD.', 400));
    }

    const plant = plantQueries.createPlant({
      userId: req.user.id,
      plantName,
      plantType,
      category,
      image,
      notes,
      createdAt
    });

    return res.status(201).json({
      success: true,
      message: 'Plant added successfully.',
      plant
    });
  } catch (err) {
    return next(err);
  }
}

function updatePlant(req, res, next) {
  try {
    const plantId = parsePositiveId(req.params.id);
    if (!plantId) {
      return next(new AppError('Invalid plant ID.', 400));
    }

    const existing = plantQueries.findPlantByIdForUser(plantId, req.user.id);
    if (!existing) {
      return next(new AppError('Plant not found.', 404));
    }

    const plantName =
      req.body.plant_name !== undefined ? String(req.body.plant_name).trim() : undefined;
    const rawType = req.body.plant_type !== undefined ? req.body.plant_type : req.body.species;
    const plantType = rawType !== undefined ? String(rawType).trim() : undefined;
    const category = req.body.category !== undefined ? String(req.body.category).trim() : undefined;
    const notes = req.body.notes !== undefined ? String(req.body.notes).trim() : undefined;
    const image = req.body.image !== undefined ? validateImageValue(req.body.image) : undefined;
    const rawDate = req.body.created_at !== undefined ? req.body.created_at : req.body.date_added;
    const createdAt = rawDate !== undefined ? parseCreatedAt(rawDate) : undefined;

    if (plantName !== undefined && (plantName.length < 1 || plantName.length > 100)) {
      return next(new AppError('Plant name must be between 1 and 100 characters.', 400));
    }
    if (category !== undefined && (category.length < 2 || category.length > 50)) {
      return next(new AppError('Category must be between 2 and 50 characters.', 400));
    }
    if (image === null) {
      return next(new AppError('Invalid image URL or image format.', 400));
    }
    if (createdAt === null) {
      return next(new AppError('Invalid date added format. Expected YYYY-MM-DD.', 400));
    }

    const updated = plantQueries.updatePlantForUser(plantId, req.user.id, {
      plantName,
      plantType,
      category,
      image,
      notes,
      createdAt
    });

    return res.status(200).json({
      success: true,
      message: 'Plant updated successfully.',
      plant: updated
    });
  } catch (err) {
    return next(err);
  }
}

function deletePlant(req, res, next) {
  try {
    const plantId = parsePositiveId(req.params.id);
    if (!plantId) {
      return next(new AppError('Invalid plant ID.', 400));
    }

    const deleted = plantQueries.deletePlantForUser(plantId, req.user.id);
    if (!deleted) {
      return next(new AppError('Plant not found.', 404));
    }

    return res.status(200).json({
      success: true,
      message: 'Plant and its associated reminders were deleted.'
    });
  } catch (err) {
    return next(err);
  }
}

function seedPlants(req, res, next) {
  try {
    const inserted = seedSamplePlantsForUser(req.user.id);
    const plants = plantQueries.listPlantsByUser(req.user.id);
    return res.status(inserted.length > 0 ? 201 : 200).json({
      success: true,
      message:
        inserted.length > 0
          ? `Added ${inserted.length} sample plants to your collection.`
          : 'All sample plants are already in your collection.',
      inserted_count: inserted.length,
      plants
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listPlants,
  getPlant,
  createPlant,
  updatePlant,
  deletePlant,
  seedPlants
};
