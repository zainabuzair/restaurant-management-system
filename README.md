# BistroPulse — Restaurant Management System

Full-stack Restaurant Management System built with **HTML/CSS/JavaScript**, **Node.js + Express**, and **MySQL**.

## Quick Start
1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables:
   ```bash
   cp .env.example .env
   ```
3. Initialize MySQL schema & seed data:
   ```bash
   mysql -u root -p < database/schema.sql
   mysql -u root -p < database/seed.sql
   ```
4. Start the server:
   ```bash
   npm start
   ```
   Open `http://localhost:5000`.

## Project Structure
- `database/schema.sql` — MySQL tables, foreign keys, and indexes
- `database/seed.sql` — Sample RBAC users, dishes, and initial log
- `backend/server.js` — Express entry point, security middleware, static & API mounts
- `backend/config/db.js` — `mysql2/promise` connection pool
- `backend/middleware/` — JWT auth + RBAC, Multer image upload, centralized error handling
- `backend/routes/` — `authRoutes.js`, `menuRoutes.js`, `orderRoutes.js`, `paymentRoutes.js`, `dashboardRoutes.js`
- `backend/utils/` — Nodemailer email service (with console mock fallback) & activity logger
- `frontend/` — `index.html`, `css/styles.css`, `js/app.js`
