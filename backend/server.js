const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');

// Load .env from project root or backend directory
const rootEnvPath = path.resolve(__dirname, '..', '.env');
const localEnvPath = path.resolve(__dirname, '.env');
if (fs.existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath });
} else if (fs.existsSync(localEnvPath)) {
  dotenv.config({ path: localEnvPath });
} else {
  dotenv.config();
}

const express = require('express');
const cors = require('cors');
const { initDatabase, closeDatabase } = require('./config/database');
const { ensureDemoAccount } = require('./database/seedData');
const notificationService = require('./services/notificationService');
const { notFoundHandler, errorHandler, AppError } = require('./middleware/errorMiddleware');

const authRoutes = require('./routes/authRoutes');
const plantRoutes = require('./routes/plantRoutes');
const reminderRoutes = require('./routes/reminderRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const notificationRoutes = require('./routes/notificationRoutes');

function buildCorsOptions() {
  const raw = process.env.CORS_ORIGIN || 'http://localhost:5000';
  if (raw.trim() === '*') {
    return { origin: true, credentials: true };
  }
  const allowed = raw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  return {
    origin(origin, callback) {
      // Allow same-origin requests, curl, and local tools with no Origin header
      if (!origin || allowed.includes(origin)) {
        return callback(null, true);
      }
      return callback(new AppError(`CORS policy blocked origin: ${origin}`, 403));
    },
    credentials: true
  };
}

function createApp() {
  initDatabase();

  const app = express();
  app.use(cors(buildCorsOptions()));
  app.use(express.json({ limit: '3mb' }));
  app.use(express.urlencoded({ extended: true, limit: '3mb' }));

  app.get('/api/health', (req, res) => {
    res.status(200).json({
      success: true,
      service: 'PlantCare API',
      status: 'healthy',
      timestamp: new Date().toISOString()
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/plants', plantRoutes);
  app.use('/api/reminders', reminderRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/notifications', notificationRoutes);

  // Serve static frontend files
  const frontendDir = path.resolve(__dirname, '..', 'frontend');
  app.use(express.static(frontendDir));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

async function startServer() {
  const app = createApp();
  await ensureDemoAccount();
  notificationService.startScheduler();

  const port = Number(process.env.PORT) || 5000;
  const server = app.listen(port, () => {
    console.log(`PlantCare server running at http://localhost:${port}`);
  });
  
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.log('Port already in use, already running');
    return;
  }
  console.error(err);
});

  const shutdown = () => {
    notificationService.stopScheduler();
    server.close(() => {
      closeDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  return server;
}

if (require.main === module) {
  startServer().catch((err) => {
    if (err.code === 'EADDRINUSE') {
  console.log('Port already in use, server already running');
  return;
}
    console.error('Failed to start PlantCare server:', err);
    process.exit(1);
  });
}

module.exports = {
  createApp,
  startServer
};
