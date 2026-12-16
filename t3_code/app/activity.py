"""Count unfinished T3 v2 threads without loading any conversation data."""
from pathlib import Path
import sqlite3

# Match the bundled server's partial recovery index. Fail on schema changes
# rather than scanning the full history or reporting an idle workspace.
db = Path.home() / ".t3/userdata/statev2.sqlite"
with sqlite3.connect(db.as_uri() + "?mode=ro", uri=True, timeout=0.1) as conn:
    print(conn.execute("""
        SELECT COUNT(DISTINCT thread_id)
        FROM orchestration_v2_projection_runs
        INDEXED BY orchestration_v2_projection_runs_recovery_idx
        WHERE status IN ('queued', 'preparing', 'starting', 'running', 'waiting')
    """).fetchone()[0])
