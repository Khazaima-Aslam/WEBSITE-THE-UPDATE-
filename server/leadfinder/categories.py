"""Target categories, tuned to The Buildstruct's exportable services:
architectural and structural design, 2D/3D drawings, working drawings,
BOQ / cost estimation, quantity surveying and drawing review."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Category:
    key: str
    label: str
    weight: int  # how well this kind of company fits The Buildstruct (0-30)
    google_queries: tuple[str, ...]
    osm_tags: tuple[tuple[str, str], ...]  # (key, value); value "" means any
    osm_name_regex: str = ""  # used with generic office=company tags


CATEGORIES: dict[str, Category] = {
    c.key: c
    for c in [
        Category(
            "developer",
            "Property / real estate developer",
            30,
            ("property developer", "real estate developer", "residential developer"),
            (("office", "property_developer"),),
            "develop|properties|real estate|estates|homes",
        ),
        Category(
            "contractor",
            "Construction company / general contractor",
            30,
            ("construction company", "general contractor", "building contractor", "design and build contractor"),
            (("office", "construction_company"), ("craft", "builder"), ("office", "construction")),
            "construct|contract|builders|building|civil",
        ),
        Category(
            "architect",
            "Architecture firm",
            25,
            ("architecture firm", "architects"),
            (("office", "architect"),),
        ),
        Category(
            "engineering",
            "Structural / civil engineering consultant",
            25,
            ("structural engineering consultant", "civil engineering firm", "MEP engineering consultant"),
            (("office", "engineer"),),
        ),
        Category(
            "qs",
            "Quantity surveyor / cost consultant",
            20,
            ("quantity surveyor", "cost estimating services construction"),
            (("office", "quantity_surveyor"), ("office", "surveyor")),
        ),
        Category(
            "interior",
            "Interior design / fit-out company",
            15,
            ("interior fit-out company", "interior design firm"),
            (("office", "interior_design"), ("shop", "interior_decoration"), ("craft", "interior_decorator")),
        ),
        Category(
            "realestate",
            "Real estate agency / property management",
            10,
            ("real estate company", "property management company"),
            (("office", "estate_agent"), ("office", "property_management")),
        ),
    ]
}

DEFAULT_CATEGORIES = ["developer", "contractor", "architect", "engineering", "qs"]

# Words on a company's website that suggest they buy design, drafting or estimation work.
FIT_KEYWORDS = {
    "design and build": 6,
    "design & build": 6,
    "turnkey": 4,
    "residential": 3,
    "villa": 4,
    "housing": 3,
    "mixed-use": 3,
    "commercial": 2,
    "fit-out": 3,
    "renovation": 3,
    "estimation": 5,
    "estimating": 5,
    "quantity surveying": 4,
    "boq": 5,
    "bill of quantities": 5,
    "tender": 3,
    "outsourc": 6,
    "drafting": 5,
    "shop drawing": 5,
    "bim": 4,
    "revit": 4,
    "autocad": 4,
    "structural": 3,
    "3d visual": 4,
    "rendering": 3,
    "we are hiring": 3,
    "careers": 1,
}
