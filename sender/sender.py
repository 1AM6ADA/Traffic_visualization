from __future__ import annotations

import csv
import json
import os
import time
from pathlib import Path

import requests


CSV_PATH = Path(os.getenv("CSV_PATH", "/data/ip_addresses.csv"))
INGEST_URL = os.getenv("INGEST_URL", "http://backend:5000/ingest")
TIME_SCALE = float(os.getenv("TIME_SCALE", "20"))
REQUEST_TIMEOUT = float(os.getenv("REQUEST_TIMEOUT", "5"))
START_DELAY_SECONDS = float(os.getenv("START_DELAY_SECONDS", "3"))


def load_packets(path: Path) -> list[dict[str, str]]:
    with path.open("r", encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        return list(reader)


def to_payload(row: dict[str, str]) -> dict[str, float | int | str]:
    return {
        "ip_address": row["ip address"],
        "latitude": float(row["Latitude"]),
        "longitude": float(row["Longitude"]),
        "timestamp": int(float(row["Timestamp"])),
        "suspicious": int(float(row["suspicious"])),
    }


def send_packet(payload: dict[str, float | int | str]) -> None:
    response = requests.get(
        INGEST_URL,
        params={"payload": json.dumps(payload)},
        timeout=REQUEST_TIMEOUT,
    )
    response.raise_for_status()


def main() -> None:
    if not CSV_PATH.exists():
        raise FileNotFoundError(f"CSV file not found: {CSV_PATH}")

    packets = load_packets(CSV_PATH)
    if not packets:
        print("No packets to send.")
        return

    print(f"Loaded {len(packets)} packets from {CSV_PATH}")
    print(f"Sleeping {START_DELAY_SECONDS:.1f}s before sending traffic...")
    time.sleep(START_DELAY_SECONDS)

    prev_ts: int | None = None

    for idx, row in enumerate(packets, start=1):
        payload = to_payload(row)
        current_ts = payload["timestamp"]

        if prev_ts is not None:
            gap = max(0, current_ts - prev_ts)
            sleep_seconds = gap / max(0.001, TIME_SCALE)
            if sleep_seconds > 0:
                time.sleep(sleep_seconds)

        try:
            send_packet(payload)
        except requests.RequestException as err:
            print(f"[{idx}] Failed to send packet {payload['ip_address']}: {err}")
        else:
            print(f"[{idx}] Sent {payload['ip_address']} ts={payload['timestamp']} suspicious={payload['suspicious']}")

        prev_ts = current_ts

    print("Done sending all packets.")


if __name__ == "__main__":
    main()
