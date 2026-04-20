# Assignment 2 - Traffic Visualisation

This solution contains:

1. **Sender** (`sender/sender.py`) that reads `ip_addresses.csv` and sends packets according to timestamp gaps.
2. **Flask backend** (`backend/app.py`) that receives packets and exposes processed data for frontend.
3. **Three.js frontend** (`frontend/`) that visualizes packet locations on a rotating globe in real time.
4. **Docker Compose** setup to run all parts together.

## Run

From this folder:

```bash
docker compose up --build
```

Then open:

- Frontend: `http://localhost:8080`
- Backend health: `http://localhost:5000/health`

## Interaction Features Implemented

- Pause/resume live stream updates
- Toggle auto-rotation of the globe
- Show suspicious-only traffic filter
- Adjustable point trail duration
- Real-time top-locations list

## API Endpoints

- `GET /ingest?payload=<json>`: ingestion endpoint used by sender
- `POST /ingest`: optional JSON ingestion endpoint
- `GET /api/events?since_id=0`: incremental event stream for frontend
- `GET /api/stats`: aggregate counters and top locations
