"""Short-lived fare snapshots. Scheduler checks always go directly to the provider."""
from collections import OrderedDict
from threading import Lock
from time import monotonic

from . import flights

entries = OrderedDict()
guard = Lock()
stripes = [Lock() for _ in range(32)]
TTL = 300


def lookup(key, query, args, refresh=False, preview=False, outbound=None):
    started = monotonic()
    key = (key, bool(preview and args.airline and len(args.airline)>1))
    # Serialize identical requests without holding the shared lock during network I/O.
    with stripes[hash(key) % len(stripes)]:
        with guard:
            previous = entries.get(key)
            if previous and (not refresh or previous[0] >= started) and monotonic() - previous[0] < TTL:
                entries.move_to_end(key)
                return previous[1], previous[2], int(monotonic() - previous[0])
        fares, market = flights.fetch(query, args, outbound=outbound, recover=not preview)
        with guard:
            entries.pop(key, None)
            if fares:
                entries[key] = monotonic(), fares, market
            if len(entries) > 96:
                entries.popitem(last=False)
        return fares, market, None
