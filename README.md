
# NestJS Event Manager

A REST API for managing events and users, built with NestJS and TypeORM. Supports creating events with invitees, retrieving and deleting events and users, and merging overlapping events for a given user.

---

## Prerequisites

- Node.js >= 20.0.0
- npm >= 10.0.0
- MySQL 8.x installed and running

---

## Database Setup

Start MySQL and log in:

```bash
mysql.server start
mysql -u root -p
```

Create the database and user:

```sql
CREATE DATABASE nestjs_events;
CREATE USER 'nestuser'@'localhost' IDENTIFIED BY 'nestpassword';
GRANT ALL PRIVILEGES ON nestjs_events.* TO 'nestuser'@'localhost';
FLUSH PRIVILEGES;
EXIT;
```

If `mysql` is not found in your terminal, add it to your PATH first:

```bash
# Add to ~/.zshrc or ~/.bash_profile
export PATH=$PATH:/usr/local/mysql/bin

# Reload
source ~/.zshrc
```

---

## Project Setup

```bash
npm install
```

---

## Running the App

```bash
# Development (watch mode — restarts on file changes)
npm run start:dev

# Standard start
npm run start

# Production (runs compiled output)
npm run start:prod
```

The app runs on `http://localhost:3000`. Tables are created automatically on first start via TypeORM's `synchronize` option.

---

## Running Tests

```bash
# Unit tests
npm run test

# Unit tests with coverage report
npm run test:cov

# End-to-end tests (uses in-memory SQLite — no MySQL required)
npm run test:e2e
```

---

## Resetting the Database

To wipe all data and reset IDs back to 1:

```bash
mysql -u nestuser -p nestjs_events
```

```sql
SET FOREIGN_KEY_CHECKS = 0;
TRUNCATE TABLE event_invitees;
TRUNCATE TABLE events;
TRUNCATE TABLE users;
SET FOREIGN_KEY_CHECKS = 1;
EXIT;
```

---

## Dashboard

A live HTML dashboard showing all users and events is available at:

```
http://localhost:3000/dashboard
```

Each user row shows their events as a clickable dropdown. Each event row shows its invitees as a clickable dropdown.

---

## API Reference

### Users

#### Create a user
```
POST /users
Content-Type: application/json

{ "name": "Alice" }
```

#### Get all users
```
GET /users
```

#### Get user by ID
```
GET /users/:id
```

#### Delete user by ID
```
DELETE /users/:id
→ 204 No Content
```
Automatically removes the user from all event invitee lists.

#### Merge overlapping events for a user
```
POST /users/:id/events/merge
```
Finds all events the user is invited to, groups overlapping ones, and merges each group into a single event. Returns the user's updated event list.

Merge rules:
- **Title:** `title1/title2/title3`
- **Description:** each description joined by a newline
- **Status:** all same → keep it. Any `IN_PROGRESS` → `IN_PROGRESS`. Mix of `TODO` + `COMPLETED` → `TODO`
- **Time span:** earliest start to latest end
- **Invitees:** union of all invitees across merged events

---

### Events

#### Create an event
```
POST /events
Content-Type: application/json

{
  "title": "Team Standup",
  "description": "Daily sync",
  "status": "TODO",
  "startTime": "2024-06-10T09:00:00Z",
  "endTime": "2024-06-10T09:30:00Z",
  "inviteeIds": [1, 2]
}
```

| Field | Type | Required | Notes |
|---|---|---|---|
| title | string | yes | |
| description | string | no | |
| status | string | yes | `TODO`, `IN_PROGRESS`, or `COMPLETED` |
| startTime | ISO 8601 string | yes | e.g. `2024-06-10T09:00:00Z` |
| endTime | ISO 8601 string | yes | |
| inviteeIds | number[] | no | Array of existing user IDs |

#### Get all events
```
GET /events
```

#### Get event by ID
```
GET /events/:id
```

#### Delete event by ID
```
DELETE /events/:id
→ 204 No Content
```

---

## Example Walkthrough

```bash
# Create users
curl -X POST http://localhost:3000/users -H "Content-Type: application/json" -d '{"name": "Alice"}'
curl -X POST http://localhost:3000/users -H "Content-Type: application/json" -d '{"name": "Bob"}'

# Create two overlapping events, both inviting Alice
curl -X POST http://localhost:3000/events -H "Content-Type: application/json" \
  -d '{"title": "Standup", "description": "Morning sync", "status": "TODO", "startTime": "2024-06-10T09:00:00Z", "endTime": "2024-06-10T09:45:00Z", "inviteeIds": [1, 2]}'

curl -X POST http://localhost:3000/events -H "Content-Type: application/json" \
  -d '{"title": "Planning", "description": "Sprint planning", "status": "IN_PROGRESS", "startTime": "2024-06-10T09:30:00Z", "endTime": "2024-06-10T11:00:00Z", "inviteeIds": [1, 2]}'

# Merge Alice's overlapping events
curl -X POST http://localhost:3000/users/1/events/merge

# Result: one merged event
# title:       "Standup/Planning"
# description: "Morning sync\nSprint planning"
# status:      "IN_PROGRESS"
# startTime:   09:00, endTime: 11:00
# invitees:    Alice + Bob

# View dashboard
open http://localhost:3000/dashboard
```

---

## Project Structure

```
src/
├── main.ts                          # Entry point
├── app.module.ts                    # Root module, database connection
├── app.controller.ts                # GET / and GET /dashboard
├── app.service.ts                   # Hello World service
├── events/
│   ├── entities/event.entity.ts     # Event database entity
│   ├── dto/create-event.dto.ts      # Request body validation
│   ├── events.module.ts
│   ├── events.controller.ts         # POST, GET, DELETE /events
│   ├── events.service.ts            # Business logic + merge algorithm
│   ├── events.controller.spec.ts
│   └── events.service.spec.ts
└── users/
    ├── entities/user.entity.ts      # User database entity
    ├── dto/create-user.dto.ts
    ├── users.module.ts
    ├── users.controller.ts          # POST, GET, DELETE /users + merge
    ├── users.service.ts
    ├── users.controller.spec.ts
    └── users.service.spec.ts
public/
└── index.html                       # Dashboard UI
test/
├── app.e2e-spec.ts
├── events.e2e-spec.ts
└── jest-e2e.json
```

---

## License

MIT
