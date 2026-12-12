"""Write leads to a formatted Excel workbook that is ready to work from:
filters, frozen header, clickable links, colour-coded fit, and a Status
drop-down for tracking outreach."""

from __future__ import annotations

import csv
from datetime import datetime
from pathlib import Path

from openpyxl import Workbook, load_workbook
from openpyxl.formatting.rule import CellIsRule
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

from .dedupe import name_key
from .models import Lead, domain_of

INK = "111111"  # The Buildstruct ink
ACCENT_TINT = "FFF1EA"
STATUS_OPTIONS = "New,Contacted,Replied,Meeting booked,Proposal sent,Won,Lost,Do not contact"

LEAD_COLUMNS = [
    ("Score", 8), ("Fit", 7), ("Company", 34), ("Category", 28), ("Country", 14), ("City", 16),
    ("Address", 40), ("Website", 30), ("Email 1", 30), ("Email 2", 30), ("Other emails", 30),
    ("Phone 1", 18), ("Phone 2", 18), ("WhatsApp", 16), ("LinkedIn (company)", 34),
    ("Facebook", 28), ("Instagram", 28), ("X / Twitter", 24), ("Contact page", 30),
    ("Map link", 22), ("Rating", 7), ("Reviews", 8), ("Employees", 10), ("Industry", 20),
    ("Fit keywords", 30), ("About", 50), ("Website check", 16), ("Sources", 22),
    ("Status", 16), ("Last contacted", 14), ("Notes", 40),
]
LINK_COLUMNS = {"Website", "LinkedIn (company)", "Facebook", "Instagram", "X / Twitter", "Contact page", "Map link"}


def _row(lead: Lead) -> list:
    e, p = lead.emails, lead.phones
    return [
        lead.score, lead.fit, lead.company, lead.category, lead.country, lead.city, lead.address,
        lead.website, e[0] if e else "", e[1] if len(e) > 1 else "", ", ".join(e[2:]),
        p[0] if p else "", p[1] if len(p) > 1 else "", ", ".join(lead.whatsapp), lead.linkedin,
        lead.facebook, lead.instagram, lead.twitter, lead.contact_page, lead.maps_url,
        lead.rating, lead.reviews, lead.employees, lead.industry, ", ".join(lead.keywords),
        lead.description, lead.website_status, ", ".join(lead.sources), "New", None, "",
    ]


def _header(ws, columns) -> None:
    for i, (name, width) in enumerate(columns, 1):
        c = ws.cell(row=1, column=i, value=name)
        c.font = Font(name="Arial", bold=True, color="FFFFFF")
        c.fill = PatternFill("solid", fgColor=INK)
        c.alignment = Alignment(vertical="center", wrap_text=True)
        ws.column_dimensions[get_column_letter(i)].width = width
    ws.row_dimensions[1].height = 30
    ws.freeze_panes = "D2" if len(columns) > 5 else "A2"


def write_excel(leads: list[Lead], path: str | Path, search_info: dict | None = None) -> Path:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    leads = sorted(leads, key=lambda l: (-l.score, l.company.lower()))
    wb = Workbook()

    # ---- Leads ---------------------------------------------------------
    ws = wb.active
    ws.title = "Leads"
    _header(ws, LEAD_COLUMNS)
    names = [c for c, _ in LEAD_COLUMNS]
    for r, lead in enumerate(leads, 2):
        for c, value in enumerate(_row(lead), 1):
            cell = ws.cell(row=r, column=c, value=value)
            col = names[c - 1]
            if col in LINK_COLUMNS and value:
                cell.hyperlink = value
                cell.font = Font(color="0563C1", underline="single")
            elif col.startswith("Email") and value and "," not in value:
                cell.hyperlink = f"mailto:{value}"
                cell.font = Font(color="0563C1", underline="single")
    last = max(2, len(leads) + 1)
    ws.auto_filter.ref = f"A1:{get_column_letter(len(LEAD_COLUMNS))}{last}"
    fit_col = get_column_letter(names.index("Fit") + 1)
    for word, color in (("Hot", ACCENT_TINT), ("Warm", "F5F5F7"), ("Cold", "FFFFFF")):
        ws.conditional_formatting.add(f"{fit_col}2:{fit_col}{last}",
                                      CellIsRule(operator="equal", formula=[f'"{word}"'],
                                                 fill=PatternFill("solid", fgColor=color)))
    status_col = get_column_letter(names.index("Status") + 1)
    dv = DataValidation(type="list", formula1=f'"{STATUS_OPTIONS}"', allow_blank=True)
    ws.add_data_validation(dv)
    dv.add(f"{status_col}2:{status_col}{max(last, 1000)}")
    date_col = get_column_letter(names.index("Last contacted") + 1)
    for r in range(2, last + 1):
        ws[f"{date_col}{r}"].number_format = "yyyy-mm-dd"

    # ---- People (only from enrichment APIs) ----------------------------
    people = [p for l in leads for p in l.people]
    wp = wb.create_sheet("People")
    pcols = [("Company", 34), ("Name", 24), ("Position", 30), ("Email", 32), ("LinkedIn", 34),
             ("Confidence", 11), ("Source", 12)]
    _header(wp, pcols)
    for r, p in enumerate(people, 2):
        for c, v in enumerate([p.company, p.name, p.position, p.email, p.linkedin, p.confidence, p.source], 1):
            wp.cell(row=r, column=c, value=v)
    wp.auto_filter.ref = f"A1:G{max(2, len(people) + 1)}"

    # ---- Summary ---------------------------------------------------------
    s = wb.create_sheet("Summary")
    info = dict(search_info or {})
    rows = [("Generated", datetime.now().strftime("%Y-%m-%d %H:%M")), *info.items(), ("", ""),
            ("Total leads", len(leads)),
            ("With email", sum(1 for l in leads if l.emails)),
            ("With phone", sum(1 for l in leads if l.phones)),
            ("With LinkedIn company page", sum(1 for l in leads if l.linkedin)),
            ("Hot", sum(1 for l in leads if l.fit == "Hot")),
            ("Warm", sum(1 for l in leads if l.fit == "Warm")),
            ("Cold", sum(1 for l in leads if l.fit == "Cold")), ("", "")]
    by_cat: dict[str, int] = {}
    for l in leads:
        by_cat[l.category or "Other"] = by_cat.get(l.category or "Other", 0) + 1
    rows += [("Leads by category", "")] + sorted(by_cat.items(), key=lambda kv: -kv[1])
    rows += [("", ""), ("Before you send emails",
              "These are business contacts published by each company. Send relevant, individual "
              "messages, say who you are, and include an easy way to opt out. Mark anyone who asks "
              "not to be contacted as 'Do not contact'.")]
    for r, (k, v) in enumerate(rows, 1):
        s.cell(row=r, column=1, value=k).font = Font(bold=True)
        s.cell(row=r, column=2, value=v if not isinstance(v, (list, dict)) else str(v))
    s.column_dimensions["A"].width = 30
    s.column_dimensions["B"].width = 90
    s.cell(row=len(rows), column=2).alignment = Alignment(wrap_text=True)

    wb.save(path)
    return path


def write_csv(leads: list[Lead], path: str | Path) -> Path:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow([c for c, _ in LEAD_COLUMNS])
        for lead in sorted(leads, key=lambda l: -l.score):
            w.writerow(_row(lead))
    return path


def known_keys_from_excel(paths: list[str | Path]) -> set[str]:
    """Read earlier LeadFinder workbooks so a new run skips companies you already have."""
    keys: set[str] = set()
    for p in paths:
        wb = load_workbook(p, read_only=True)
        ws = wb["Leads"] if "Leads" in wb.sheetnames else wb.active
        rows = ws.iter_rows(values_only=True)
        header = [str(h or "") for h in next(rows, [])]
        ci = header.index("Company") if "Company" in header else None
        wi = header.index("Website") if "Website" in header else None
        for row in rows:
            if ci is not None and row[ci]:
                keys.add(name_key(str(row[ci])))
            if wi is not None and row[wi]:
                keys.add(domain_of(str(row[wi])))
        wb.close()
    keys.discard("")
    return keys
