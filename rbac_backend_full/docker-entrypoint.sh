#!/bin/sh
set -e

# Wait for MySQL (compose healthcheck covers most cases; this is a safety net)
python - <<'PY'
import os, time, MySQLdb
for i in range(60):
    try:
        MySQLdb.connect(host=os.environ.get("DB_HOST", "db"), port=int(os.environ.get("DB_PORT", "3306")),
                        user=os.environ.get("DB_USER", "root"), passwd=os.environ.get("DB_PASSWORD", "")).close()
        break
    except Exception as e:
        print(f"Waiting for database... ({e})", flush=True)
        time.sleep(2)
else:
    raise SystemExit("Database not reachable")
PY

python manage.py migrate --noinput

exec "$@"
