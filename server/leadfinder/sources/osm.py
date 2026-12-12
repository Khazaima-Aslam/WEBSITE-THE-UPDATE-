"""Free source: OpenStreetMap via the Overpass API. No key needed.
Coverage is good in Europe and decent in the Gulf; thinner elsewhere."""

from __future__ import annotations

import logging

import requests

from ..categories import CATEGORIES
from ..geocode import Place
from ..http import PoliteClient
from ..models import Lead

log = logging.getLogger(__name__)

OVERPASS_URLS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",  # formerly overpass.kumi.systems
    "https://maps.vk.com/osm/tools/overpass/api/interpreter",
]
# Hosted on Vercel, one request may run 300 s, so each server gets a short, fixed slot
# with no automatic retries, and big radii are capped to keep queries light.
SERVER_TIMEOUT = 80
MAX_RADIUS_KM = 50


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
    if radius_km:
        radius_km = min(radius_km, MAX_RADIUS_KM)
    query = build_query(place, category_keys, radius_km, timeout=SERVER_TIMEOUT - 5)
    errors: list[str] = []
    for url in OVERPASS_URLS:
        host = url.split("/")[2]
        try:
            # Plain request (no retry adapter): a busy server is skipped, not retried for minutes.
            r = requests.post(url, data={"data": query}, timeout=(10, SERVER_TIMEOUT),
                              headers={"User-Agent": client.user_agent, "Referer": "https://thebuildstruct.com/"})
            if r.status_code == 429:
                raise RuntimeError("busy (too many requests)")
            if r.status_code in (502, 503, 504):
                raise RuntimeError(f"busy (HTTP {r.status_code})")
            r.raise_for_status()
            data = r.json()
            remark = str(data.get("remark", ""))
            if "runtime error" in remark.lower() and not data.get("elements"):
                raise RuntimeError("query too big for this server")
            elements = data.get("elements", [])
            break
        except requests.Timeout:
            errors.append(f"{host}: no answer in {SERVER_TIMEOUT}s")
        except Exception as e:  # try the next server
            errors.append(f"{host}: {e}")
        log.warning("Overpass %s failed: %s", url, errors[-1])
    else:
        raise RuntimeError("OpenStreetMap servers are busy right now (" + "; ".join(errors) +
                           "). Try again in a few minutes, use a smaller radius, or add a Google Places key.")

    leads = [l for el in elements if (l := element_to_lead(el, place, category_keys))]
    return leads[:limit]
