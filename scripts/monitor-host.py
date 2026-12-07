import json
import os
import shutil
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from time import monotonic, time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

SERVICES = {
    "storefront": "https://anresstore.site/",
    "auth": "https://auth.anresstore.site/login",
    "app": "https://app.anresstore.site/katalog",
    "admin": "https://admin.anresstore.site/",
    "api": "https://api.anresstore.site/v1/health",
}


def probe(service):
    name, url = service
    start = monotonic()
    code = None
    try:
        with urlopen(Request(url, headers={"User-Agent": "Anres-VPS-Monitor/1.0"}), timeout=5) as response:
            code = response.status
            ok = 200 <= code < 300
            if name == "api":
                payload = json.loads(response.read(4096))
                ok = ok and isinstance(payload, dict) and payload.get("status") == "ok" and payload.get("service") == "anres-api"
    except HTTPError as error:
        code = error.code
        error.close()
        ok = False
    except (URLError, OSError, ValueError):
        ok = False
    return {"id": name, "ok": ok, "code": code, "latencyMs": round((monotonic() - start) * 1000)}


def read_previous(path):
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return {}


def sample(previous):
    now = time()
    with open("/proc/stat") as proc:
        ticks = list(map(int, proc.readline().split()[1:9]))
    boot_id = Path("/proc/sys/kernel/random/boot_id").read_text().strip()
    if previous.get("bootId") != boot_id:
        previous = {}
    total, idle = sum(ticks), ticks[3] + ticks[4]
    elapsed = now - previous.get("sampledAt", 0)
    interval = total - previous.get("totalTicks", 0)
    idle_delta = idle - previous.get("idleTicks", 0)
    cpu = round(100 * (interval - idle_delta) / interval) if 0 < elapsed <= 120 and 0 <= idle_delta <= interval and interval > 0 else None
    high_since = (previous.get("highCpuSince") or now) if cpu is not None and cpu >= 85 else None

    memory = {}
    for line in Path("/proc/meminfo").read_text().splitlines():
        key, value = line.split(":", 1)
        if key in {"MemTotal", "MemAvailable"}:
            memory[key] = int(value.split()[0]) * 1024
    disk = shutil.disk_usage("/")
    filesystem = os.statvfs("/")
    disk_available = filesystem.f_bavail * filesystem.f_frsize
    disk_capacity = disk.used + disk_available
    disk_percent = (100 * disk.used + disk_capacity - 1) // disk_capacity

    with ThreadPoolExecutor(max_workers=len(SERVICES)) as pool:
        services = list(pool.map(probe, SERVICES.items()))
    prior_failures = previous.get("serviceFailures", {}) if 0 < elapsed <= 120 else {}
    failures = {service["id"]: prior_failures.get(service["id"], 0) + 1 for service in services if not service["ok"]}

    alerts = []
    if disk_percent >= 80:
        alerts.append("disk_critical" if disk_percent >= 90 else "disk_warning")
    if high_since is not None and now - high_since >= 600:
        alerts.append("cpu_sustained")
    alerts.extend(f"service_{name}" for name, count in failures.items() if count >= 3)
    return {
        "bootId": boot_id, "sampledAt": now, "totalTicks": total, "idleTicks": idle, "highCpuSince": high_since,
        "serviceFailures": failures,
        "snapshot": {
            "at": datetime.fromtimestamp(now, timezone.utc).isoformat(),
            "cpuPercent": cpu, "cpuCores": os.cpu_count(), "load1": os.getloadavg()[0],
            "memoryTotal": memory["MemTotal"], "memoryAvailable": memory["MemAvailable"],
            "diskTotal": disk.total, "diskAvailable": disk_available, "diskPercent": disk_percent,
            "services": services, "alerts": alerts,
        },
    }


def main():
    path = Path(os.environ["STATE_DIRECTORY"]) / "host.json"
    previous = read_previous(path)
    current = sample(previous)
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(current) + "\n")
    temporary.chmod(0o644)
    temporary.replace(path)
    old_alerts = set(previous.get("snapshot", {}).get("alerts", []))
    new_alerts = set(current["snapshot"]["alerts"])
    for alert in sorted(new_alerts - old_alerts):
        print(f"<4>Anres host alert: {alert}")
    for alert in sorted(old_alerts - new_alerts):
        print(f"Anres host recovered: {alert}")


if __name__ == "__main__":
    main()
