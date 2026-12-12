from __future__ import annotations

from dataclasses import dataclass, field
from urllib.parse import urlparse


@dataclass
class Person:
    """A named contact that a company publishes, found through an enrichment API."""

    company: str
    name: str = ""
    position: str = ""
    email: str = ""
    linkedin: str = ""
    confidence: int | None = None
    source: str = ""


@dataclass
class Lead:
    company: str
    category: str = ""
    address: str = ""
    city: str = ""
    country: str = ""
    lat: float | None = None
    lon: float | None = None
    website: str = ""
    emails: list[str] = field(default_factory=list)
    phones: list[str] = field(default_factory=list)
    whatsapp: list[str] = field(default_factory=list)
    linkedin: str = ""
    facebook: str = ""
    instagram: str = ""
    twitter: str = ""
    youtube: str = ""
    contact_page: str = ""
    maps_url: str = ""
    rating: float | None = None
    reviews: int | None = None
    description: str = ""
    keywords: list[str] = field(default_factory=list)
    employees: str = ""
    industry: str = ""
    sources: list[str] = field(default_factory=list)
    score: int = 0
    fit: str = ""
    website_status: str = ""
    people: list[Person] = field(default_factory=list)

    @property
    def domain(self) -> str:
        return domain_of(self.website)

    def add_unique(self, attr: str, values) -> None:
        current = getattr(self, attr)
        seen = {v.lower() for v in current}
        for v in values:
            if v and v.lower() not in seen:
                current.append(v)
                seen.add(v.lower())


def domain_of(url: str) -> str:
    if not url:
        return ""
    if "://" not in url:
        url = "http://" + url
    host = (urlparse(url).hostname or "").lower()
    return host[4:] if host.startswith("www.") else host
