"""Google Places API (New) Text Search. Needs your own GOOGLE_PLACES_API_KEY.
Returns up to 60 places per query (3 pages of 20). Google bills per request,
see https://developers.google.com/maps/documentation/places/web-service/usage-and-billing"""

from __future__ import annotations

import logging
import time

from ..categories import CATEGORIES
from ..geocode import Place
from ..http import PoliteClient
from ..models import Lead

log = logging.getLogger(__name__)

URL = "https://places.googleapis.com/v1/places:searchText"
FIELDS = ",".join([
    "places.id", "places.displayName", "places.formattedAddress", "places.location",
    "places.websiteUri", "places.internationalPhoneNumber", "places.nationalPhoneNumber",
    "places.googleMapsUri", "places.rating", "places.userRatingCount",
    "places.businessStatus", "places.primaryTypeDisplayName", "nextPageToken",
])


def place_to_lead(p: dict, category_label: str, place: Place) -> Lead | None:
    if p.get("businessStatus") in ("CLOSED_PERMANENTLY",):
        return None
    name = (p.get("displayName") or {}).get("text")
    if not name:
        return None
    loc = p.get("location") or {}
    lead = Lead(
        company=name,
        category=category_label,
        address=p.get("formattedAddress", ""),
        city=place.city,
        country=place.country,
        lat=loc.get("latitude"),
        lon=loc.get("longitude"),
        website=p.get("websiteUri", ""),
        maps_url=p.get("googleMapsUri", ""),
        rating=p.get("rating"),
        reviews=p.get("userRatingCount"),
        industry=(p.get("primaryTypeDisplayName") or {}).get("text", ""),
        sources=["Google Places"],
    )
    lead.add_unique("phones", [p.get("internationalPhoneNumber", "") or p.get("nationalPhoneNumber", "")])
    return lead


def search(place: Place, category_keys: list[str], client: PoliteClient, api_key: str,
           max_pages: int = 3, radius_km: float | None = None) -> list[Lead]:
    headers = {"X-Goog-Api-Key": api_key, "X-Goog-FieldMask": FIELDS, "Content-Type": "application/json"}
    leads: list[Lead] = []
    for key in category_keys:
        cat = CATEGORIES[key]
        for q in cat.google_queries:
            body: dict = {"textQuery": f"{q} in {place.query}", "pageSize": 20, "languageCode": "en"}
            if radius_km:
                body["locationBias"] = {"circle": {"center": {"latitude": place.lat, "longitude": place.lon},
                                                   "radius": min(radius_km * 1000, 50000.0)}}
            for _ in range(max_pages):
                r = client.api_post(URL, json=body, headers=headers)
                if r.status_code == 403 or r.status_code == 400:
                    raise RuntimeError(f"Google Places rejected the request ({r.status_code}): {r.text[:300]}")
                r.raise_for_status()
                data = r.json()
                leads += [l for p in data.get("places", []) if (l := place_to_lead(p, cat.label, place))]
                token = data.get("nextPageToken")
                if not token:
                    break
                body["pageToken"] = token
                time.sleep(1.0)
    return leads
