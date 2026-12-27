"""Leaves out the shops that Facebook has stopped listing.

Nearly every small shop on the open map (Overture) comes from a Facebook page. When Facebook stops listing a page,
the map keeps the shop for about two months more, with the date it was last listed. A shop more than STALE days
behind the newest date goes now instead of then, unless another source has it too. Nobody has to report it.

Checked in and around Batangas with the November and December 2026 releases: of 3,961 shops that were 49 days behind
in November, 3,309 (84%) were gone from December's; of 55,703 that were up to date, one was.
"""
import datetime

STALE = 40

def last(row):
    """The day Facebook last listed it, or "" when it does not come from there."""
    return max((x["update_time"][:10] for x in row.get("sources") or [] if x["dataset"] == "meta" and not x["property"] and x["update_time"]), default="")

def listed(rows):
    new = max(map(last, rows), default="")
    if not new: return rows
    old = (datetime.date.fromisoformat(new) - datetime.timedelta(STALE)).isoformat()
    other = lambda row: any(x["dataset"] not in ("meta", "Overture") for x in row["sources"])
    return [r for r in rows if not last(r) or last(r) >= old or other(r)]
