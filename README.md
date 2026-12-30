# Campus Issue Tracker

A full-stack web application enabling college students to report campus problems and administrators to manage and resolve them with real-time updates powered by Socket.IO, MongoDB (Mongoose), Express.js, and Docker.

## Tech Stack

- **Frontend:** HTML5, CSS3, Vanilla JavaScript
- **Backend:** Node.js, Express.js
- **Database:** MongoDB with Mongoose
- **Real-time:** Socket.IO
- **Containerization:** Docker
- **Version Control:** Git & GitHub

## Features

### Student Portal
- Submit campus issues with Student Name, Issue Title, Category, and Description
- Categories: `Electrical`, `Plumbing`, `Network`, `Classroom`, `Maintenance`, `Other`
- Browse all reported issues and inspect full details
- Filter issues by category, status, and keyword search
- Watch issue status changes update automatically without refreshing

### Admin Console
- Dashboard statistics: Total, Pending, In Progress, and Resolved issues
- Category breakdown chart
- Update issue statuses: `Pending`, `In Progress`, `Resolved`
- Delete duplicate or inappropriate issues with confirmation modal
- Real-time broadcast of created, updated, and deleted issues across all connected clients

## Project Structure

```text
campus-issue-tracker/
  config/
    db.js
  models/
    Issue.js
  routes/
    issueRoutes.js
  public/
    index.html
    style.css
    app.js
  server.js
  package.json
  package-lock.json
  .env
  .env.example
  .gitignore
  .dockerignore
  Dockerfile
  README.md
```

## Run Locally

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   Copy `.env.example` to `.env` and set your MongoDB Atlas (or local MongoDB) connection string:
   ```env
   PORT=3000
   HOST=0.0.0.0
   NODE_ENV=development
   MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/campus-issue-tracker?retryWrites=true&w=majority
   CORS_ORIGIN=*
   ```

3. **Start the application**
   ```bash
   npm start
   ```
   Or for auto-reload during development:
   ```bash
   npm run dev
   ```

4. **Open in browser**
   Visit `http://localhost:3000`.

## Build and Run with Docker

Ensure your `.env` file contains a reachable `MONGODB_URI` (e.g., MongoDB Atlas).

```bash
docker build -t campus-issue-tracker .
docker run -d -p 3000:3000 --env-file .env --name campus-app campus-issue-tracker
```

Useful container commands:
```bash
docker ps
docker logs -f campus-app
docker stop campus-app && docker rm campus-app
```

> **Note:** On MongoDB Atlas, make sure your Network Access IP whitelist allows connections from your host/container (`0.0.0.0/0` for temporary classroom demos, or your specific IP).

## REST API Endpoints

| Method | Endpoint | Description | Success Status |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/issues` | Create a new issue (`studentName`, `title`, `description`, `category`) | `201 Created` |
| `GET` | `/api/issues` | Retrieve all issues (supports `?category=`, `?status=`, `?search=`) | `200 OK` |
| `GET` | `/api/issues/:id` | Retrieve a single issue by MongoDB ObjectId | `200 OK` |
| `PATCH` | `/api/issues/:id/status` | Update status (`Pending`, `In Progress`, `Resolved`) | `200 OK` |
| `DELETE` | `/api/issues/:id` | Delete an issue by ID | `200 OK` |
| `GET` | `/api/stats` | Dashboard statistics (`total`, `pending`, `inProgress`, `resolved`, `byCategory`) | `200 OK` |
| `GET` | `/api/health` | Health check including database connection state | `200 OK` (`503` if DB down) |

### Socket.IO Events (Server → Clients)
- `issue:created` — emitted with the newly created issue document
- `issue:updated` — emitted with the updated issue document
- `issue:deleted` — emitted with `{ id }`
- `stats:updated` — emitted with the recalculated dashboard stats object

## Team Collaboration (4 Members)

| Member | Responsibility | Primary Files | Suggested Branch |
| :--- | :--- | :--- | :--- |
| **Member 1** | Frontend UI & UX | `public/index.html`, `public/style.css`, `public/app.js` | `feat/frontend-dashboard` |
| **Member 2** | Backend REST APIs | `routes/issueRoutes.js`, `server.js` | `feat/backend-api` |
| **Member 3** | MongoDB & Socket.IO | `config/db.js`, `models/Issue.js`, Socket.IO events | `feat/db-realtime` |
| **Member 4** | Docker, Integration & Testing | `Dockerfile`, `.dockerignore`, `README.md`, QA tests | `feat/docker-testing` |

### Suggested Git Workflow
```bash
git init
git add .
git commit -m "Initial Campus Issue Tracker setup"
git branch -M main
git remote add origin https://github.com/<your-org>/campus-issue-tracker.git
git push -u origin main
```

Each member works on a feature branch, opens a Pull Request to `main`, and gets at least one teammate review before merging. Never commit `.env` or `node_modules/`.
Collaboration tested by Thoufiq.