# VisitorDesk — Corporate Visitor Management App

A full-stack visitor management system built with Node.js, Express, and SQLite.

## Features
- Visitor check-in / check-out
- Pre-registration for expected visitors
- Visitor log with search & filter
- Host notifications feed
- Visitor badge preview & print
- Manage employee hosts
- Persistent SQLite database

## Project Structure
```
visitor-app/
├── backend/
│   └── server.js       ← Express API + SQLite database
├── frontend/
│   └── public/
│       └── index.html  ← Single-page frontend app
├── package.json
└── README.md
```

## Quick Start

### 1. Install dependencies
```bash
npm install
```

### 2. Start the server
```bash
npm start
```
Or for development with auto-reload:
```bash
npm run dev
```

### 3. Open in browser
```
http://localhost:3001
```

The SQLite database (`visitors.db`) is created automatically in the `backend/` folder on first run.
Five sample hosts are seeded on first launch (Anand Sharma, Priya Nair, Rahul Mehta, Divya Rao, Karan Singh).

## API Reference

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | /api/visitors | List visitors (with search/filter) |
| GET | /api/visitors/stats | Dashboard stats |
| GET | /api/visitors/on-site | Currently checked-in visitors |
| POST | /api/visitors/checkin | Check in a visitor |
| PATCH | /api/visitors/:id/checkout | Check out a visitor |
| GET | /api/preregistrations | List pre-registrations |
| POST | /api/preregistrations | Create pre-registration |
| DELETE | /api/preregistrations/:id | Delete pre-registration |
| GET | /api/hosts | List hosts |
| POST | /api/hosts | Add a host |
| GET | /api/notifications | Recent notifications |

## Requirements
- Node.js 18+
- npm 9+
