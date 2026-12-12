"""Free source: OpenStreetMap via the Overpass API. No key needed.
Coverage is good in Europe and decent in the Gulf; thinner elsewhere."""

from __future__ import annotations

import logging

from ..categories import CATEGORIES
from ..geocode import Place
from ..http import PoliteClient
from ..models import Lead

log = logging.getLogger(__name__)

OVERPASS_URLS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]


def _selector(key: str, value: str, name_regex: str = "") -> str:
    sel = f'["{key}"="{value}"]' if value else f'["{key}"]'
    if name_regex:
        sel += f'["name"~"{name_regex}",i]'
    return sel


def build_query(place: Place, category_keys: list[str], radius_km: float | None = None, timeout: int = 120) -> str:
    if place.overpass_area_id and not radius_km:
        header = f"area({place.overpass_area_id})->.a;"
        scope = "(area.a)"
    else:
        r = int((radius_km or 25) * 1000)
        header = ""
        scope = f"(around:{r},{place.lat},{place.lon})"

    parts = []
    for key in category_keys:
        cat = CATEGORIES[key]
        for k, v in cat.osm_tags:
            parts.append(f"nwr{_selector(k, v)}{scope};")
        if cat.osm_name_regex:
            parts.append(f"nwr{_selector('office', 'company', cat.osm_name_regex)}{scope};")
    body = "\n  ".join(dict.fromkeys(parts))
    return f"[out:json][timeout:{timeout}];\n{header}\n(\n  {body}\n);\nout center tags;"


def _category_for(tags: dict, category_keys: list[str]) -> str:
    import re

    for key in category_keys:
        cat = CATEGORIES[key]
        for k, v in cat.osm_tags:
            if k in tags and (not v or tags[k] == v):
                return cat.label
    name = tags.get("name", "")
    for key in category_keys:
        cat = CATEGORIES[key]
        if cat.osm_name_regex and re.search(cat.osm_name_regex, name, re.I):
            return cat.label
    return ""


def element_to_lead(el: dict, place: Place, category_keys: list[str]) -> Lead | None:
    tags = el.get("tags", {})
    name = tags.get("name") or tags.get("name:en") or tags.get("operator")
    if not name:
        return None
    lat = el.get("lat") or el.get("center", {}).get("lat")
    lon = el.get("lon") or el.get("center", {}).get("lon")
    addr_bits = [tags.get("addr:housenumber", ""), tags.get("addr:street", ""),
                 tags.get("addr:city", ""), tags.get("addr:postcode", "")]
    address = ", ".join(b for b in (" ".join(addr_bits[:2]).strip(), *addr_bits[2:]) if b)
    website = tags.get("website") or tags.get("contact:website") or tags.get("url") or ""
    lead = Lead(
        company=name,
        category=_category_for(tags, category_keys),
        address=address,
        city=tags.get("addr:city") or place.city,
        country=place.country,
        lat=lat,
        lon=lon,
        website=website,
        maps_url=f"https://www.openstreetmap.org/{el.get('type', 'node')}/{el.get('id')}",
        description=tags.get("description", ""),
        sources=["OpenStreetMap"],
    )
    lead.add_unique("emails", [tags.get(k, "") for k in ("email", "contact:email")])
    lead.add_unique("phones", [p.strip() for k in ("phone", "contact:phone", "contact:mobile")
                               for p in tags.get(k, "").split(";")])
    lead.linkedin = tags.get("contact:linkedin", "")
    lead.facebook = tags.get("contact:facebook", "")
    lead.instagram = tags.get("contact:instagram", "")
    return lead


def search(place: Place, category_keys: list[str], client: PoliteClient,
           radius_km: float | None = None, limit: int = 500) -> list[Lead]:
    query = build_query(place, category_keys, radius_km)
    last_err: Exception | None = None
    for url in OVERPASS_URLS:
        try:
            r = client.api_post(url, data={"data": query}, timeout=125)
            r.raise_for_status()
            elements = r.json().get("elements", [])
            break
        except Exception as e:  # try the mirror
            log.warning("Overpass %s failed: %s", url, e)
            last_err = e
    else:
        raise RuntimeError(f"OpenStreetMap search failed: {last_err}")

    leads = [l for el in elements if (l := element_to_lead(el, place, category_keys))]
    return leads[:limit]
