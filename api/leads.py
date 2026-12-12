"""Lead finder API for the admin dashboard (Vercel Python function).

The original LeadFinder app runs one long job on a local server. Vercel functions
are stateless and time-limited, so the admin page runs the same pipeline in small
steps and this function answers one step per request:

  GET  /api/leads?op=config            categories, and which API keys are set on the server
  POST /api/leads?op=geocode           {q}                          -> place
  POST /api/leads?op=search            {place, categories, source, radius_km, keys}
                                                                     -> raw leads for one place and one source
  POST /api/leads?op=prepare           {leads, max_leads, exclude_files}
                                                                     -> de-duplicated, trimmed leads
  POST /api/leads?op=enrich            {leads (max 4), pages_per_site, visit_websites, keys}
                                                                     -> enriched and scored leads
  POST /api/leads?op=excel             {leads, locations, categories} -> .xlsx file

Every request must carry the signed-in admin's Supabase access token
(Authorization: Bearer ...). Only profiles with role admin or staff are served.
"""

from __future__ import annotations

import base64
import json
import os
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, fields
from datetime import datetime
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import requests

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))

from leadfinder.categories import CATEGORIES, DEFAULT_CATEGORIES  # noqa: E402
from leadfinder.dedupe import dedupe  # noqa: E402
from leadfinder.enrich import apollo, hunter, website  # noqa: E402
from leadfinder.export_excel import known_keys_from_excel, write_excel  # noqa: E402
from leadfinder.geocode import Place, geocode  # noqa: E402
from leadfinder.http import PoliteClient  # noqa: E402
from leadfinder.models import Lead, Person  # noqa: E402
from leadfinder.scoring import score  # noqa: E402
from leadfinder.sources import google_places, osm  # noqa: E402

SUPABASE_URL = os.getenv("SUPABASE_URL", "https://qrjglihvjhhemqoegqmt.supabase.co").rstrip("/")
SUPABASE_ANON_KEY = os.getenv("SUPABASE_ANON_KEY", "sb_publishable_8dwB_hn54sbrDsLgZR_7HQ_GEB9yHs4")
MAX_BODY = 4 * 1024 * 1024
ENRICH_BATCH = 4

_LEAD_FIELDS = {f.name for f in fields(Lead)}
_PERSON_FIELDS = {f.name for f in fields(Person)}


class HttpError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status


# -- auth -------------------------------------------------------------------
def require_admin(auth_header: str) -> str:
    token = auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else ""
    if not token:
        raise HttpError(401, "Please sign in to the admin first.")
    h = {"apikey": SUPABASE_ANON_KEY, "Authorization": f"Bearer {token}"}
    try:
        u = requests.get(f"{SUPABASE_URL}/auth/v1/user", headers=h, timeout=10)
        if u.status_code != 200:
            raise HttpError(401, "Your admin session has expired. Please sign in again.")
        uid = u.json().get("id")
        p = requests.get(f"{SUPABASE_URL}/rest/v1/profiles", headers=h,
                         params={"id": f"eq.{uid}", "select": "role"}, timeout=10)
        rows = p.json() if p.status_code == 200 else []
    except requests.RequestException:
        raise HttpError(503, "Could not check your admin session. Try again.")
    if not rows or rows[0].get("role") not in ("admin", "staff"):
        raise HttpError(403, "Only admin or staff accounts can use the lead finder.")
    return uid


# -- (de)serialising leads and places ----------------------------------------
def lead_from(d: dict) -> Lead:
    data = {k: v for k, v in (d or {}).items() if k in _LEAD_FIELDS}
    data["people"] = [Person(**{k: v for k, v in p.items() if k in _PERSON_FIELDS})
                      for p in data.get("people") or [] if isinstance(p, dict)]
    if not data.get("company"):
        raise HttpError(400, "A lead is missing its company name.")
    return Lead(**data)


def lead_out(lead: Lead, region: str = "") -> dict:
    d = asdict(lead)
    d["region"] = region
    return d


def place_from(d: dict) -> Place:
    try:
        return Place(query=str(d["query"]), display_name=str(d.get("name") or d["query"]),
                     lat=float(d["lat"]), lon=float(d["lon"]), country=str(d.get("country", "")),
                     country_code=str(d.get("country_code", "")), city=str(d.get("city", "")),
                     osm_type=str(d.get("osm_type", "")), osm_id=int(d.get("osm_id", 0)),
                     bbox=tuple(float(x) for x in d.get("bbox", (0, 0, 0, 0))))
    except (KeyError, TypeError, ValueError):
        raise HttpError(400, "That place is missing its map details. Add it again.")


def keys_from(body: dict) -> dict:
    k = body.get("keys") or {}
    return {"google": (k.get("google") or os.getenv("GOOGLE_PLACES_API_KEY", "")).strip(),
            "hunter": (k.get("hunter") or os.getenv("HUNTER_API_KEY", "")).strip(),
            "apollo": (k.get("apollo") or os.getenv("APOLLO_API_KEY", "")).strip()}


def categories_from(body: dict) -> list[str]:
    cats = [c for c in (body.get("categories") or DEFAULT_CATEGORIES) if c in CATEGORIES]
    if not cats:
        raise HttpError(400, "Pick at least one company type.")
    return cats


def client() -> PoliteClient:
    ua = os.getenv("LEADFINDER_USER_AGENT") or "LeadFinder/1.0 (The Buildstruct; +https://github.com/khazaima-aslam/scrapper)"
    return PoliteClient(user_agent=ua, timeout=12.0)


# -- steps -----------------------------------------------------------------
def op_config(_body: dict) -> dict:
    return {"categories": [{"key": k, "label": c.label, "default": k in DEFAULT_CATEGORIES}
                           for k, c in CATEGORIES.items()],
            "keys": {"google": bool(os.getenv("GOOGLE_PLACES_API_KEY")),
                     "hunter": bool(os.getenv("HUNTER_API_KEY")),
                     "apollo": bool(os.getenv("APOLLO_API_KEY"))},
            "enrich_batch": ENRICH_BATCH}


def op_geocode(body: dict) -> dict:
    q = str(body.get("q", "")).strip()[:200]
    if not q:
        raise HttpError(400, "Type a place.")
    try:
        p = geocode(q, client())
    except Exception as e:
        raise HttpError(404, str(e))
    return {"query": q, "name": p.display_name, "lat": p.lat, "lon": p.lon, "country": p.country,
            "country_code": p.country_code, "city": p.city, "osm_type": p.osm_type,
            "osm_id": p.osm_id, "bbox": list(p.bbox)}


def op_search(body: dict) -> dict:
    place = place_from(body.get("place") or {})
    cats = categories_from(body)
    radius = float(body["radius_km"]) if body.get("radius_km") else None
    source = body.get("source")
    keys = keys_from(body)
    if source == "google":
        if not keys["google"]:
            return {"leads": [], "warnings": []}
        try:
            found = google_places.search(place, cats, client(), keys["google"], radius_km=radius)
        except Exception as e:
            return {"leads": [], "warnings": [f"Google Places: {e}"]}
    elif source == "osm":
        try:
            found = osm.search(place, cats, client(), radius_km=radius)
        except Exception as e:
            return {"leads": [], "warnings": [str(e)]}
    else:
        raise HttpError(400, "Unknown source.")
    return {"leads": [lead_out(l, place.country_code) for l in found], "warnings": []}


def op_prepare(body: dict) -> dict:
    exclude: set[str] = set()
    for f in (body.get("exclude_files") or [])[:10]:
        with tempfile.NamedTemporaryFile(suffix=".xlsx", delete=False) as tmp:
            tmp.write(base64.b64decode(str(f).split(",", 1)[-1]))
        try:
            exclude |= known_keys_from_excel([tmp.name])
        except Exception:
            raise HttpError(400, "One of the earlier sheets could not be read. Use a LeadFinder .xlsx file.")
        finally:
            Path(tmp.name).unlink(missing_ok=True)
    raw = body.get("leads") or []
    regions = {}
    leads = []
    for d in raw:
        lead = lead_from(d)
        regions[id(lead)] = d.get("region") or ""
        leads.append(lead)
    out = dedupe(leads, exclude)
    out.sort(key=lambda l: (not l.website, -(l.reviews or 0)))
    out = out[: max(1, min(int(body.get("max_leads", 200)), 3000))]
    return {"leads": [lead_out(l, regions.get(id(l), "")) for l in out], "skipped": len(raw) - len(out)}


def op_enrich(body: dict) -> dict:
    raw = (body.get("leads") or [])[:ENRICH_BATCH]
    leads = [(lead_from(d), d.get("region") or "") for d in raw]
    pages = max(1, min(int(body.get("pages_per_site", 4)), 10))
    keys = keys_from(body)
    warnings: list[str] = []
    c = client()

    def one(item):
        lead, region = item
        if body.get("visit_websites", True) and lead.website:
            try:
                website.enrich(lead, c, region or None, pages)
            except Exception as e:  # one bad site never stops the run
                lead.website_status = f"error ({type(e).__name__})"
        for name, key, mod in (("Hunter.io", keys["hunter"], hunter), ("Apollo.io", keys["apollo"], apollo)):
            if key and lead.domain:
                try:
                    mod.enrich(lead, c, key)
                except RuntimeError as e:
                    warnings.append(f"{name}: {e}")
                except Exception:
                    pass
        score(lead)
        return lead_out(lead, region)

    with ThreadPoolExecutor(max_workers=ENRICH_BATCH) as pool:
        out = list(pool.map(one, leads))
    return {"leads": out, "warnings": sorted(set(warnings))}


def op_excel(body: dict) -> tuple[bytes, str]:
    leads = [lead_from(d) for d in body.get("leads") or []]
    if not leads:
        raise HttpError(400, "No leads to export yet.")
    locations = [str(l) for l in body.get("locations") or []]
    cats = [c for c in body.get("categories") or [] if c in CATEGORIES]
    with tempfile.TemporaryDirectory() as d:
        path = write_excel(leads, Path(d) / "leads.xlsx", {
            "Locations": "; ".join(locations),
            "Categories": ", ".join(CATEGORIES[c].label for c in cats)})
        data = path.read_bytes()
    slug = "_".join("".join(ch for ch in l.split(",")[0] if ch.isalnum()) for l in locations)[:40] or "leads"
    return data, f"leads_{slug}_{datetime.now():%Y%m%d}.xlsx"


OPS = {"config": op_config, "geocode": op_geocode, "search": op_search,
       "prepare": op_prepare, "enrich": op_enrich}


class handler(BaseHTTPRequestHandler):
    def _send(self, status: int, data: bytes, ctype: str, extra: dict | None = None) -> None:
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(data)

    def _json(self, status: int, obj) -> None:
        self._send(status, json.dumps(obj).encode(), "application/json")

    def _handle(self, method: str) -> None:
        try:
            op = (parse_qs(urlparse(self.path).query).get("op") or [""])[0]
            require_admin(self.headers.get("Authorization", ""))
            body = {}
            if method == "POST":
                n = int(self.headers.get("Content-Length") or 0)
                if n > MAX_BODY:
                    raise HttpError(413, "That request is too large.")
                body = json.loads(self.rfile.read(n) or b"{}")
                if not isinstance(body, dict):
                    raise HttpError(400, "Bad request.")
            if op == "config" and method == "GET":
                return self._json(200, op_config(body))
            if method != "POST":
                raise HttpError(405, "Use POST.")
            if op == "excel":
                data, name = op_excel(body)
                return self._send(200, data,
                                  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                                  {"Content-Disposition": f'attachment; filename="{name}"'})
            if op not in OPS or op == "config":
                raise HttpError(404, "Unknown step.")
            return self._json(200, OPS[op](body))
        except HttpError as e:
            return self._json(e.status, {"error": str(e)})
        except (ValueError, json.JSONDecodeError) as e:
            return self._json(400, {"error": f"Bad request: {e}"})
        except Exception as e:  # report, never crash silently
            return self._json(500, {"error": f"Lead finder error: {type(e).__name__}: {e}"})

    def do_GET(self):
        self._handle("GET")

    def do_POST(self):
        self._handle("POST")

    def log_message(self, fmt, *args):
        pass
