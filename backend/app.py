from __future__ import annotations

import json
import threading
import time
from collections import Counter
from dataclasses import dataclass, asdict
from typing import Any

from flask import Flask, jsonify, request


app = Flask(__name__)


@dataclass
class Packet:
    id: int
    ip_address: str
    latitude: float
    longitude: float
    timestamp: int
    suspicious: int
    received_at: float


_lock = threading.Lock()
_next_id = 1
_events: list[Packet] = []
_location_counter: Counter[str] = Counter()
_suspicious_total = 0


def _parse_payload(raw_payload: Any) -> dict[str, Any]:
    if isinstance(raw_payload, dict):
        return raw_payload
    if isinstance(raw_payload, str):
        return json.loads(raw_payload)
    raise ValueError("Payload must be a JSON string or object")


def _normalize_packet(payload: dict[str, Any]) -> Packet:
    global _next_id

    ip_address = str(payload.get("ip_address") or payload.get("ip address", "")).strip()
    latitude = float(payload["latitude"])
    longitude = float(payload["longitude"])
    timestamp = int(payload["timestamp"])
    suspicious = int(float(payload.get("suspicious", 0)))

    if not ip_address:
        raise ValueError("ip_address is required")
    if latitude < -90 or latitude > 90:
        raise ValueError("latitude out of range")
    if longitude < -180 or longitude > 180:
        raise ValueError("longitude out of range")
    if suspicious not in (0, 1):
        raise ValueError("suspicious must be 0 or 1")

    with _lock:
        packet_id = _next_id
        _next_id += 1

    return Packet(
        id=packet_id,
        ip_address=ip_address,
        latitude=latitude,
        longitude=longitude,
        timestamp=timestamp,
        suspicious=suspicious,
        received_at=time.time(),
    )


def _store_packet(packet: Packet) -> None:
    global _suspicious_total
    location_key = f"{packet.latitude:.2f},{packet.longitude:.2f}"
    with _lock:
        _events.append(packet)
        _location_counter[location_key] += 1
        if packet.suspicious == 1:
            _suspicious_total += 1


@app.get("/health")
def health() -> Any:
    return jsonify({"ok": True})


@app.get("/ingest")
def ingest_get() -> Any:
    payload = request.args.get("payload", type=str)
    if not payload:
        return jsonify({"error": "Missing payload query parameter"}), 400

    try:
        packet = _normalize_packet(_parse_payload(payload))
    except (ValueError, KeyError, json.JSONDecodeError) as err:
        return jsonify({"error": f"Invalid payload: {err}"}), 400

    _store_packet(packet)
    return jsonify({"status": "ok", "id": packet.id})


@app.post("/ingest")
def ingest_post() -> Any:
    raw_payload = request.get_json(silent=True)
    if raw_payload is None:
        return jsonify({"error": "Expected JSON body"}), 400

    try:
        packet = _normalize_packet(_parse_payload(raw_payload))
    except (ValueError, KeyError, json.JSONDecodeError) as err:
        return jsonify({"error": f"Invalid payload: {err}"}), 400

    _store_packet(packet)
    return jsonify({"status": "ok", "id": packet.id})


@app.get("/api/events")
def api_events() -> Any:
    since_id = request.args.get("since_id", default=0, type=int)
    limit = max(1, min(1000, request.args.get("limit", default=500, type=int)))

    with _lock:
        selected = [asdict(event) for event in _events if event.id > since_id][:limit]
        latest_id = _events[-1].id if _events else since_id

    return jsonify({"events": selected, "latest_id": latest_id})


@app.get("/api/stats")
def api_stats() -> Any:
    with _lock:
        total_events = len(_events)
        suspicious_total = _suspicious_total
        top_locations = _location_counter.most_common(8)

    return jsonify(
        {
            "total_events": total_events,
            "suspicious_total": suspicious_total,
            "normal_total": total_events - suspicious_total,
            "top_locations": [
                {"location": location, "count": count} for location, count in top_locations
            ],
        }
    )


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=False)
