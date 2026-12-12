"""Score each lead 0-100 for how good a prospect it is for The Buildstruct's
overseas design, drafting and estimation services."""

from __future__ import annotations

from .categories import CATEGORIES, FIT_KEYWORDS
from .models import Lead

_WEIGHT_BY_LABEL = {c.label: c.weight for c in CATEGORIES.values()}


def score(lead: Lead) -> Lead:
    s = _WEIGHT_BY_LABEL.get(lead.category, 10)
    if lead.website:
        s += 8
    if lead.website_status == "ok":
        s += 4
    if lead.emails:
        s += 18
        if lead.domain and any(e.endswith("@" + lead.domain) or e.endswith("." + lead.domain) for e in lead.emails):
            s += 4
    if lead.phones:
        s += 8
    if lead.whatsapp:
        s += 4
    if lead.linkedin:
        s += 5
    if lead.people:
        s += 5
    s += min(20, sum(FIT_KEYWORDS[k] for k in lead.keywords if k in FIT_KEYWORDS))
    if lead.reviews:
        s += 4 if lead.reviews >= 20 else 2
    lead.score = max(0, min(100, s))
    lead.fit = "Hot" if lead.score >= 70 else "Warm" if lead.score >= 45 else "Cold"
    return lead
