# MatchSoccer ⚽

MatchSoccer is a football-field booking web application prototype focused on making it easy to find a field, book in real time, create matches, find teammates, and split the cost with players.

## 🚀 Live Demo

**[เปิดเว็บ MatchSoccer](https://porsball.onrender.com)**

> หมายเหตุ: โดเมน Render เดิมยังใช้ชื่อ `porsball.onrender.com` เพื่อไม่กระทบ deployment เดิม ส่วนชื่อที่แสดงต่อผู้ใช้คือ MatchSoccer

ทดลองใช้งานระบบจริงได้จากลิงก์ด้านบน

## 💻 Source Code

**[ดู Source Code MatchSoccer บน GitHub](https://github.com/Kanawat2003/matchsoccer.git)**

## Highlights

- Nearby football-field search with field-type and roof filters
- Real-time hourly availability and booking validation
- Match creation from confirmed bookings
- Find teammates / join and leave matches
- Automatic split-payment flow with share links
- Player points, wins, losses, and match statistics
- Notifications and session handling
- Owner dashboard for venues, bookings, status, and revenue
- Admin dashboard for users, roles, venue ownership, and bookings
- Responsive UI for desktop and mobile

## Demo accounts

The server creates these accounts when it starts, if the matching environment variable is set (12+ characters). Set the passwords in the host's dashboard and never commit them.

| Email | Role | Variable |
| --- | --- | --- |
| `demo-admin@matchsoccer.test` | Admin | `DEMO_ADMIN_PASSWORD` |
| `demo-owner@matchsoccer.test` | Venue owner | `DEMO_OWNER_PASSWORD` |
| `demo-player@matchsoccer.test` | Player | `DEMO_PLAYER_PASSWORD` |

## Tech stack

- Frontend: React 19 + TypeScript + Vite
- Backend: Node.js + Express
- Database: SQLite (better-sqlite3)
- Authentication: JWT + bcryptjs
- Development: VS Code
- Deployment: Render

## Project structure

```text
matchsoccer/
├─ client/    # React + TypeScript frontend
└─ server/    # Express API + SQLite backend
```

## Run locally

### Frontend

```bash
cd client
npm install
npm run dev
```

The development frontend runs at `http://localhost:5173`.

### Backend

```bash
cd server
npm install
npm start
```

The API runs at `http://127.0.0.1:4001`.

## Project status

This repository contains the current MatchSoccer development version and is actively being improved and tested.

> The live demo is deployed on Render. Local SQLite data, environment files, dependencies, build output, and temporary development files are intentionally excluded from Git.
