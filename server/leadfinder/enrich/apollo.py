"""Apollo.io Organization Enrichment (your own APOLLO_API_KEY): company LinkedIn page,
size, industry and phone for a domain.
Docs: https://docs.apollo.io/reference/organization-enrichment"""

from __future__ import annotations

from ..http import PoliteClient
from ..models import Lead

URL = "https://api.apollo.io/api/v1/organizations/enrich"


def enrich(lead: Lead, client: PoliteClient, api_key: str) -> Lead:
    if not lead.domain:
        return lead
    r = client.api_get(URL, params={"domain": lead.domain},
                       headers={"X-Api-Key": api_key, "Cache-Control": "no-cache"})
    if r.status_code in (401, 403):
        raise RuntimeError("Apollo.io rejected the API key.")
    if r.status_code >= 400:
        return lead
    org = r.json().get("organization") or {}
    if not org:
        return lead
    lead.linkedin = lead.linkedin or org.get("linkedin_url") or ""
    lead.facebook = lead.facebook or org.get("facebook_url") or ""
    lead.twitter = lead.twitter or org.get("twitter_url") or ""
    if org.get("estimated_num_employees"):
        lead.employees = str(org["estimated_num_employees"])
    lead.industry = lead.industry or org.get("industry") or ""
    phone = (org.get("primary_phone") or {}).get("sanitized_number") or org.get("phone")
    lead.add_unique("phones", [phone or ""])
    if "Apollo.io" not in lead.sources:
        lead.sources.append("Apollo.io")
    return lead
