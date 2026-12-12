"""Turn any place name ("Dubai", "Toronto, Canada", "Texas") into coordinates
and an OpenStreetMap area, using the free Nominatim service."""

from __future__ import annotations

from dataclasses import dataclass

from .http import PoliteClient

NOMINATIM = "https://nominatim.openstreetmap.org/search"


@dataclass
class Place:
    query: str
    display_name: str
    lat: float
    lon: float
    country: str
    country_code: str
    city: str
    osm_type: str
    osm_id: int
    bbox: tuple[float, float, float, float]  # south, north, west, east

    @property
    def overpass_area_id(self) -> int | None:
        if self.osm_type == "relation":
            return 3600000000 + self.osm_id
        if self.osm_type == "way":
            return 2400000000 + self.osm_id
        return None


class GeocodeError(RuntimeError):
    pass


def geocode(query: str, client: PoliteClient) -> Place:
    # Nominatim's usage policy: max 1 request/second and an identifying User-Agent.
    r = client.api_get(NOMINATIM, params={"q": query, "format": "jsonv2", "limit": 1,
                                          "addressdetails": 1, "accept-language": "en"})
    r.raise_for_status()
    data = r.json()
    if not data:
        raise GeocodeError(f"Could not find the place '{query}'. Try adding the country, e.g. 'Leeds, UK'.")
    d = data[0]
    addr = d.get("address", {})
    south, north, west, east = (float(x) for x in d["boundingbox"])
    return Place(
        query=query,
        display_name=d.get("display_name", query),
        lat=float(d["lat"]),
        lon=float(d["lon"]),
        country=addr.get("country", ""),
        country_code=(addr.get("country_code") or "").upper(),
        city=addr.get("city") or addr.get("town") or addr.get("village") or addr.get("state") or d.get("name", ""),
        osm_type=d.get("osm_type", ""),
        osm_id=int(d.get("osm_id", 0)),
        bbox=(south, north, west, east),
    )
