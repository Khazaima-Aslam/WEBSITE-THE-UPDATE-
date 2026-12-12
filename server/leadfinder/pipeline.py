from __future__ import annotations

import logging
import os
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass, field
from typing import Callable

from .categories import CATEGORIES, DEFAULT_CATEGORIES
from .dedupe import dedupe
from .enrich import apollo, hunter, website
from .geocode import geocode
from .http import PoliteClient
from .models import Lead
from .scoring import score
from .sources import google_places, osm

log = logging.getLogger(__name__)
Progress = Callable[[str, float], None]


@dataclass
class SearchOptions:
    locations: list[str]
    categories: list[str] = field(default_factory=lambda: list(DEFAULT_CATEGORIES))
    use_osm: bool = True
    use_google: bool = True  # used only when a Google key is set
    radius_km: float | None = None  # None = whole city/region/country boundary
    max_leads: int = 300
    visit_websites: bool = True
    pages_per_site: int = 4
    use_hunter: bool = True  # used only when a key is set
    use_apollo: bool = True  # used only when a key is set
    only_with_contact: bool = False
    min_score: int = 0
    workers: int = 8
    exclude_keys: set[str] = field(default_factory=set)
    google_key: str = ""
    hunter_key: str = ""
    apollo_key: str = ""

    def __post_init__(self):
        self.google_key = self.google_key or os.getenv("GOOGLE_PLACES_API_KEY", "")
        self.hunter_key = self.hunter_key or os.getenv("HUNTER_API_KEY", "")
        self.apollo_key = self.apollo_key or os.getenv("APOLLO_API_KEY", "")
        bad = [c for c in self.categories if c not in CATEGORIES]
        if bad:
            raise ValueError(f"Unknown categories {bad}. Choose from: {', '.join(CATEGORIES)}")


def run(opts: SearchOptions, progress: Progress | None = None,
        client: PoliteClient | None = None) -> tuple[list[Lead], list[str]]:
    """Returns (leads, warnings)."""
    say = progress or (lambda msg, frac: log.info(msg))
    client = client or PoliteClient()
    warnings: list[str] = []
    found: list[Lead] = []
    regions: dict[int, str] = {}

    n = len(opts.locations)
    for i, loc in enumerate(opts.locations):
        say(f"Finding '{loc}' on the map", 0.02 + 0.25 * i / n)
        try:
            place = geocode(loc, client)
        except Exception as e:
            warnings.append(str(e))
            continue
        batch: list[Lead] = []
        if opts.use_google and opts.google_key:
            say(f"Searching Google Maps in {place.city or loc}", 0.05 + 0.25 * i / n)
            try:
                batch += google_places.search(place, opts.categories, client, opts.google_key,
                                              radius_km=opts.radius_km)
            except Exception as e:
                warnings.append(f"Google Places: {e}")
        if opts.use_osm:
            say(f"Searching OpenStreetMap in {place.city or loc}", 0.10 + 0.25 * i / n)
            try:
                batch += osm.search(place, opts.categories, client, radius_km=opts.radius_km)
            except Exception as e:
                warnings.append(str(e))
        for lead in batch:
            regions[id(lead)] = place.country_code or None
        found += batch

    leads = dedupe(found, opts.exclude_keys)
    # Leads with a website first: those are the ones that can be enriched.
    leads.sort(key=lambda l: (not l.website, -(l.reviews or 0)))
    leads = leads[: opts.max_leads]
    if not leads:
        return [], warnings or ["No companies found. Try a bigger area, more categories, or add a Google key."]

    if opts.visit_websites:
        todo = [l for l in leads if l.website]
        done = 0
        say(f"Visiting {len(todo)} company websites", 0.3)
        with ThreadPoolExecutor(max_workers=opts.workers) as pool:
            futs = {pool.submit(website.enrich, l, client, regions.get(id(l)), opts.pages_per_site): l for l in todo}
            for f in as_completed(futs):
                done += 1
                try:
                    f.result()
                except Exception as e:  # never let one bad site stop the run
                    futs[f].website_status = f"error ({type(e).__name__})"
                say(f"Visited {done}/{len(todo)} websites", 0.3 + 0.55 * done / len(todo))

    for name, enabled, key, mod in (("Hunter.io", opts.use_hunter, opts.hunter_key, hunter),
                                    ("Apollo.io", opts.use_apollo, opts.apollo_key, apollo)):
        if not (enabled and key):
            continue
        targets = [l for l in leads if l.domain]
        for j, l in enumerate(targets):
            say(f"{name}: {j + 1}/{len(targets)}", 0.85 + 0.1 * j / max(1, len(targets)))
            try:
                mod.enrich(l, client, key)
            except RuntimeError as e:  # bad key or quota: stop calling this API
                warnings.append(f"{name}: {e}")
                break
            except Exception as e:
                log.debug("%s failed for %s: %s", name, l.domain, e)

    for l in leads:
        score(l)
    if opts.only_with_contact:
        leads = [l for l in leads if l.emails or l.phones]
    leads = [l for l in leads if l.score >= opts.min_score]
    leads.sort(key=lambda l: -l.score)
    say(f"Done: {len(leads)} leads", 1.0)
    return leads, warnings
