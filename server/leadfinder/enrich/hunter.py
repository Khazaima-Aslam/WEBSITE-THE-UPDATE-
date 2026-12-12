"""Hunter.io Domain Search (your own HUNTER_API_KEY). Returns emails Hunter found
published on the public web for a company domain, with name/position when known.
Docs: https://hunter.io/api-documentation/v2#domain-search"""

from __future__ import annotations

from ..http import PoliteClient
from ..models import Lead, Person

URL = "https://api.hunter.io/v2/domain-search"


def enrich(lead: Lead, client: PoliteClient, api_key: str, limit: int = 10) -> Lead:
    if not lead.domain:
        return lead
    r = client.api_get(URL, params={"domain": lead.domain, "limit": limit, "api_key": api_key})
    if r.status_code in (401, 403):
        raise RuntimeError("Hunter.io rejected the API key.")
    if r.status_code == 429:
        raise RuntimeError("Hunter.io quota or rate limit reached.")
    if r.status_code >= 400:
        return lead
    data = r.json().get("data") or {}
    if data.get("linkedin") and not lead.linkedin:
        lead.linkedin = data["linkedin"]
    generic = []
    for e in data.get("emails", []):
        addr = (e.get("value") or "").lower()
        if not addr:
            continue
        if e.get("type") == "generic":
            generic.append(addr)
        else:
            name = " ".join(x for x in (e.get("first_name"), e.get("last_name")) if x)
            lead.people.append(Person(company=lead.company, name=name, position=e.get("position") or "",
                                      email=addr, linkedin=e.get("linkedin") or "",
                                      confidence=e.get("confidence"), source="Hunter.io"))
    lead.add_unique("emails", generic)
    if "Hunter.io" not in lead.sources:
        lead.sources.append("Hunter.io")
    return lead
