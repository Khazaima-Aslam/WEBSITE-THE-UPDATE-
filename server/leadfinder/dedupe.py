from __future__ import annotations

import re

from .models import Lead

_SUFFIX = re.compile(r"\b(llc|l\.l\.c|ltd|limited|inc|co|company|corp|gmbh|plc|pvt|fze|fzco|est|sarl|bv|pty|s\.a)\b\.?", re.I)


def name_key(name: str) -> str:
    n = _SUFFIX.sub("", name.lower())
    return re.sub(r"[^a-z0-9]+", "", n)


def merge(a: Lead, b: Lead) -> Lead:
    for f in ("category", "address", "city", "country", "website", "linkedin", "facebook", "instagram",
              "twitter", "youtube", "contact_page", "maps_url", "description", "employees", "industry"):
        if not getattr(a, f) and getattr(b, f):
            setattr(a, f, getattr(b, f))
    for f in ("lat", "lon", "rating", "reviews"):
        if getattr(a, f) is None and getattr(b, f) is not None:
            setattr(a, f, getattr(b, f))
    for f in ("emails", "phones", "whatsapp", "sources", "keywords"):
        a.add_unique(f, getattr(b, f))
    a.people += b.people
    return a


def dedupe(leads: list[Lead], exclude_keys: set[str] | None = None) -> list[Lead]:
    """Merge duplicates (same website domain, or same normalised name in the same city).
    `exclude_keys` holds domains/name keys you already have, e.g. from a previous Excel file."""
    exclude_keys = exclude_keys or set()
    by_key: dict[str, Lead] = {}
    out: list[Lead] = []
    for lead in leads:
        keys = [k for k in (lead.domain, name_key(lead.company) + "|" + lead.city.lower()) if k and k != "|"]
        if any(k in exclude_keys or name_key(lead.company) in exclude_keys for k in keys):
            continue
        existing = next((by_key[k] for k in keys if k in by_key), None)
        if existing:
            merge(existing, lead)
            target = existing
        else:
            out.append(lead)
            target = lead
        for k in keys + ([target.domain] if target.domain else []):
            by_key[k] = target
    return out
