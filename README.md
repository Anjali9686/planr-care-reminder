# PlantCare — Full-Stack Plant Care Reminder Application

PlantCare is a full-stack botanical care planner and reminder application built with **HTML5, CSS3, Vanilla JavaScript, Node.js, Express.js, and SQLite**. Every page, dashboard counter, plant record, reminder schedule, calendar view, and notification is backed by a real SQLite database and REST API.

---

## Prerequisites

- **Node.js** v22.13+ or v24+ (tested on Node.js v26.15.0 with built-in `node:sqlite`)
- **npm** v10+

---

## Tech Stack & Dependencies

- **Backend**: `express`, `cors`, `dotenv`, `bcrypt`, `jsonwebtoken`
- **Database**: SQLite via Node.js built-in `node:sqlite` (`DatabaseSync`) with `PRAGMA foreign_keys = ON`, parameterized queries, indexes, and automatic schema creation on startup
- **Frontend**: Semantic HTML5, modular CSS3 (`style.css`, `dashboard.css`, `responsive.css`), Vanilla JS (`Fetch API`), Browser Notification API, and `service-worker.js`

---

## Project Structure

```text
plant-care-reminder/
├── frontend/
│   ├── index.html
│   ├── login.html
│   ├── register.html
│   ├── dashboard.html
│   ├── plants.html
│   ├── reminders.html
│   ├── calendar.html
│   ├── notifications.html
│   ├── service-worker.js
│   ├── css/
│   │   ├── style.css
│   │   ├── dashboard.css
│   │   └── responsive.css
│   ├── js/
│   │   ├── api.js
│   │   ├── auth.js
│   │   ├── dashboard.js
│   │   ├── plants.js
│   │   ├── reminders.js
│   │   ├── calendar.js
│   │   └── notifications.js
│   └── assets/
│       ├── images/
│       └── icons/
├── backend/
│   ├── config/
│   │   └── database.js
│   ├── controllers/
│   │   ├── authController.js
│   │   ├── plantController.js
│   │   ├── reminderController.js
│   │   ├── dashboardController.js
│   │   └── notificationController.js
│   ├── database/
│   │   ├── userQueries.js
│   │   ├── plantQueries.js
│   │   ├── reminderQueries.js
│   │   ├── notificationQueries.js
│   │   └── seedData.js
│   ├── middleware/
│   │   ├── authMiddleware.js
│   │   └── errorMiddleware.js
│   ├── routes/
│   │   ├── authRoutes.js
│   │   ├── plantRoutes.js
│   │   ├── reminderRoutes.js
│   │   ├── dashboardRoutes.js
│   │   └── notificationRoutes.js
│   ├── services/
│   │   ├── reminderService.js
│   │   └── notificationService.js
│   ├── tests/
│   │   └── e2e.test.js
│   ├── package.json
│   └── server.js
├── .env.example
├── .gitignore
├── package.json
└── README.md
```

---

## Environment Variables Setup

1. Copy `.env.example` to `.env` in the project root:
   ```bash
   cp .env.example .env
   ```
2. Configure the variables as needed:
   ```env
   PORT=5000
   NODE_ENV=development
   JWT_SECRET=replace_with_a_strong_random_secret_in_production
   JWT_EXPIRES_IN=7d
   CORS_ORIGIN=http://localhost:5000
   DB_PATH=./database/plantcare.db
   APP_TIMEZONE=Asia/Kolkata
   SCHEDULER_INTERVAL_MS=30000
   ```

---

## Database Initialization

Tables (`users`, `plants`, `reminders`, `notifications`, `push_subscriptions`) and indexes are created **automatically on server startup** in `backend/config/database.js`. Foreign key constraints (`ON DELETE CASCADE`) are enabled on every connection.

On startup, `ensureDemoAccount()` also creates an optional demo account (`demo@plantcare.local` / `PlantCare123!`) with 7 sample plants (Money Plant, Tulsi, Aloe Vera, Snake Plant, Peace Lily, Rose, Spider Plant) and starter reminders. Any newly registered user can also click **Seed Sample Plants** in the UI (`POST /api/plants/seed`).

---

## Installation & Running the App

1. Install dependencies from the project root:
   ```bash
   npm install
   ```
2. Start the development server (serves both the REST API and the frontend):
   ```bash
   npm run dev
   ```
   Or for production mode:
   ```bash
   npm start
   ```
3. Open your browser at:
   - **Local Access URL**: `http://localhost:5000`

---

## API Overview

- **Auth**: `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/profile`, `PUT /api/auth/profile`
- **Plants**: `GET /api/plants`, `POST /api/plants`, `POST /api/plants/seed`, `GET /api/plants/:id`, `PUT /api/plants/:id`, `DELETE /api/plants/:id`
- **Reminders**: `GET /api/reminders`, `POST /api/reminders`, `GET /api/reminders/:id`, `PUT /api/reminders/:id`, `PATCH /api/reminders/:id/complete`, `DELETE /api/reminders/:id`
- **Dashboard**: `GET /api/dashboard/stats`, `GET /api/dashboard/upcoming`, `GET /api/dashboard/overdue`
- **Notifications**: `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `PATCH /api/notifications/read-all`, `POST /api/notifications/subscribe`

---

## Testing Instructions

Run the automated end-to-end test suite (covers auth, cross-user isolation, plant CRUD & seeding, timezone-aware reminder classification, scheduler non-duplication, recurring completion, cascade deletes, and SQLite persistence across server restarts):

```bash
npm test
```
