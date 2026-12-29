# Smart Root Discovery

An incident investigation platform. An engineer describes a new technical problem; the system searches a repository of resolved historical incidents, ranks the most similar ones, and produces a report of **possible** root causes and previously used fixes, with every cause linked to the incident records that support it.

Stack: React (Vite) + Node.js/Express + MongoDB (Mongoose). AI report generation is optional; without an API key the app produces a clearly labelled template report.

## Workflow

Historical incidents → text matching (TF-IDF + cosine similarity) → ranked similar incidents → possible causes and corrective measures → consolidated report → saved investigation → dashboard.

## Prerequisites

- Node.js 18 or newer
- MongoDB running locally (`mongodb://127.0.0.1:27017`) or a MongoDB Atlas connection string
- Optional: MongoDB Compass and Postman for inspecting data and testing the API

## Install and run

```bash
# 1. Backend
cd backend
npm install
cp .env.example .env        # edit MONGODB_URI if needed
npm run seed                # inserts 30 demonstration incidents (safe to repeat)
npm run dev                 # API on http://localhost:5000

# 2. Frontend (new terminal)
cd frontend
npm install
npm run dev                 # app on http://localhost:5173
```

The Vite dev server proxies `/api` to the backend, so no frontend configuration is needed in development.

## Try it without MongoDB

```bash
cd backend
npm run demo     # runs the matching engine and report on the seed data and prints the report
npm test         # 29 tests: preprocessing, similarity, reports, API validation
```

## Configuration (`backend/.env`)

| Variable | Purpose |
|---|---|
| `MONGODB_URI` | Database connection string |
| `CORS_ORIGIN` | Allowed frontend origin(s), comma separated |
| `MATCH_THRESHOLD` | Minimum similarity score (0-100) for a match. Default 10 |
| `MATCH_LIMIT` | Maximum matched incidents per report. Default 5 |
| `AI_API_KEY` | Optional. Enables AI report mode. Never put this in frontend code |
| `AI_MODEL`, `AI_TIMEOUT_MS` | AI model name and timeout |

## How matching works (`backend/services`)

1. **Preprocess** (`text.service.js`): lowercase, strip punctuation, split into tokens, remove stop words, light suffix stemming (so *connecting*, *connection* and *connected* match) and a small synonym table (`db` → `database`, `mongo` → `mongodb`).
2. **Weight fields** (`similarity.service.js`): title ×3, error message ×3, category ×2, technologies ×2, description ×1.
3. **TF-IDF**: sublinear term frequency `1 + ln(count)` times smoothed inverse document frequency `ln((N+1)/(df+1)) + 1`, computed over the resolved incidents.
4. **Cosine similarity** between the new issue and every resolved incident, scaled to 0-100, sorted high to low, filtered by the threshold.

Only **resolved** incidents are used as evidence. The score is a *text similarity estimate*. It does not prove that an earlier root cause applies.

## Report generation (`report.service.js`, `ai.service.js`)

- Evidence (matched incidents, historical causes, corrective measures) always comes from the database.
- **Template mode** builds the report directly from that evidence. No API key needed.
- **AI mode** (when `AI_API_KEY` is set) rewrites the summary, causes and checks from the retrieved evidence only. The response is validated: any cause that cites an incident ID that was not retrieved is discarded, and if nothing valid remains the app falls back to the template report. Failures never break the workflow.
- Each report shows whether it was AI-generated or template-generated.

## API

All responses are `{ "success": true, "data": ... }` or `{ "success": false, "error": { "message", "details" } }`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Service and database status |
| GET | `/api/incidents?q=&category=&status=&technology=&page=&limit=` | Search and list |
| POST | `/api/incidents` | Create an incident |
| GET / PUT / DELETE | `/api/incidents/:id` | Read, update, delete |
| POST | `/api/incidents/analyze` | Run an investigation |
| GET | `/api/investigations`, `/api/investigations/:id` | History and report |
| GET | `/api/dashboard/stats` | Dashboard numbers |

Example:

```bash
curl -X POST http://localhost:5000/api/incidents/analyze \
  -H "Content-Type: application/json" \
  -d '{"title":"Cannot connect to MongoDB after deployment","description":"After deployment, the application cannot connect to the MongoDB database.","category":"Database","technologies":["MongoDB","Node.js"]}'
```

Expected: HTTP 201 with `matchedIncidents` led by `INC-DB-004`, `INC-DB-011`, `INC-DB-018`, plus `possibleRootCauses`, `generatedReport` and `reportMode`.

## Project structure

```
backend/   config/ controllers/ models/ routes/ services/ middleware/ validators/ seed/ tests/ scripts/ server.js app.js
frontend/  src/ components/ pages/ services/ styles/ App.jsx main.jsx
```

## Troubleshooting

- **"MongoDB connection FAILED"**: start MongoDB or fix `MONGODB_URI` in `backend/.env`.
- **Frontend shows "Cannot reach the server"**: start the backend and check that it runs on port 5000.
- **CORS error in production**: add the frontend origin to `CORS_ORIGIN`.
- **No matches**: run `npm run seed`, or lower `MATCH_THRESHOLD`.

## Limitations

- Matching is lexical. Two incidents that describe the same problem in very different words may score low.
- The stemmer and synonym table are deliberately small; extend `ALIASES` in `text.service.js` for your own technologies.
- A human engineer must verify the real cause. The sample incidents are fictional demonstration data.
