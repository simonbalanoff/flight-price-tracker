"""Optional local notifications from the six-hour checker."""
import logging
import subprocess
import sys

AVAILABLE = sys.platform == "darwin"


def settings(db):
    row = db.execute("SELECT enabled, percent FROM alerts WHERE id=1").fetchone()
    return dict(available=AVAILABLE, enabled=bool(row and row[0]), percent=row[1] if row else 0)


def message(previous, price, target, percent):
    if target and price <= target < previous:
        return f"Target met at ${price}"
    drop = previous - price
    if drop > 0 and drop * 100 >= previous * percent:
        return f"Down ${drop} ({100 * drop / previous:.1f}%) to ${price}"


def notify(title, body):
    if not AVAILABLE:
        return
    script = """on run argv
        display notification (item 2 of argv) with title (item 1 of argv)
    end run"""
    try:
        subprocess.run(["/usr/bin/osascript", "-e", script, title, body],
                       check=True, timeout=8, capture_output=True)
    except (OSError, subprocess.SubprocessError):
        logging.warning("Could not deliver local fare notification")
