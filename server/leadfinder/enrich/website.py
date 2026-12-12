"""Visit a company's own public website (home page plus a few contact/about pages)
and pull out the business contact details the company itself publishes.

Rules this module keeps:
* only the company's own domain, and only pages robots.txt allows
* at most `max_pages` pages per site, with a delay between requests to the same host
* no logins, no forms, no personal social-media profiles
"""

from __future__ import annotations

import logging
import re
from urllib.parse import unquote, urljoin, urlparse

import phonenumbers
from bs4 import BeautifulSoup

from ..categories import FIT_KEYWORDS
from ..http import PoliteClient
from ..models import Lead, domain_of

log = logging.getLogger(__name__)

EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,24}")
CONTACT_HINTS = re.compile(
    r"contact|about|team|people|reach|get-in-touch|enquir|inquir|impressum|kontakt|contacto|"
    r"contatti|nous-contacter|office|location|careers", re.I)
BAD_EMAIL_PARTS = ("example.", "domain.com", "yourdomain", "email.com", "sentry", "wixpress",
                   "@2x", ".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp", "godaddy", "u003e",
                   "noreply", "no-reply", "donotreply", "privacy@", "abuse@", "postmaster@")
SOCIAL = {
    "linkedin": re.compile(r"linkedin\.com/(company|school|showcase)/[^/?#\s\"']+", re.I),
    "facebook": re.compile(r"facebook\.com/(?!sharer|share|dialog|plugins|tr\b)[^?#\s\"']+", re.I),
    "instagram": re.compile(r"instagram\.com/(?!p/|explore|share)[^/?#\s\"']+", re.I),
    "twitter": re.compile(r"(?:twitter|x)\.com/(?!intent|share|home)[^/?#\s\"']+", re.I),
    "youtube": re.compile(r"youtube\.com/(@|channel/|c/|user/)[^/?#\s\"']+", re.I),
}
WHATSAPP_RE = re.compile(r"(?:wa\.me/|api\.whatsapp\.com/send\?phone=|whatsapp\.com/send\?phone=)\+?(\d{7,15})", re.I)


def normalize_url(url: str) -> str:
    url = url.strip()
    if not url:
        return ""
    if "://" not in url:
        url = "https://" + url
    return url


def decode_cfemail(encoded: str) -> str:
    """Cloudflare 'email protection' obfuscation is a simple XOR. Decoding it reveals
    the same address the site shows its human visitors."""
    try:
        key = int(encoded[:2], 16)
        return "".join(chr(int(encoded[i:i + 2], 16) ^ key) for i in range(2, len(encoded), 2))
    except ValueError:
        return ""


def clean_email(e: str) -> str:
    e = unquote(e).strip().strip(".,;:()<>[]'\"").lower()
    if e.startswith("mailto:"):
        e = e[7:]
    e = e.split("?")[0]
    if not EMAIL_RE.fullmatch(e) or any(b in e for b in BAD_EMAIL_PARTS):
        return ""
    return e


def extract_emails(soup: BeautifulSoup, text: str) -> list[str]:
    found = []
    for a in soup.select('a[href^="mailto:" i]'):
        found.append(a.get("href", ""))
    for el in soup.select("[data-cfemail]"):
        found.append(decode_cfemail(el.get("data-cfemail", "")))
    for a in soup.select('a[href*="/cdn-cgi/l/email-protection#"]'):
        found.append(decode_cfemail(a["href"].split("#", 1)[1]))
    deobf = re.sub(r"\s*[\[\(]\s*at\s*[\]\)]\s*", "@", text, flags=re.I)
    deobf = re.sub(r"\s*[\[\(]\s*dot\s*[\]\)]\s*", ".", deobf, flags=re.I)
    found += EMAIL_RE.findall(deobf)
    out = []
    for e in found:
        c = clean_email(e)
        if c and c not in out:
            out.append(c)
    return out


def extract_phones(soup: BeautifulSoup, text: str, region: str | None) -> list[str]:
    raw = [a.get("href", "")[4:] for a in soup.select('a[href^="tel:" i]')]
    out: list[str] = []

    def add(num: phonenumbers.PhoneNumber) -> None:
        if phonenumbers.is_valid_number(num):
            f = phonenumbers.format_number(num, phonenumbers.PhoneNumberFormat.INTERNATIONAL)
            if f not in out:
                out.append(f)

    for r in raw:
        try:
            add(phonenumbers.parse(unquote(r), region))
        except phonenumbers.NumberParseException:
            pass
    # Text matching only where the site labels it as a phone, to avoid picking up random numbers.
    for m in phonenumbers.PhoneNumberMatcher(text[:200_000], region or "US",
                                             leniency=phonenumbers.Leniency.VALID):
        ctx = text[max(0, m.start - 30):m.start].lower()
        labelled = any(w in ctx for w in ("tel", "phone", "call", "mob", "office", "t:", "p:", "landline"))
        if (labelled or m.raw_string.startswith("+")) and "fax" not in ctx[-12:]:
            add(m.number)
    return out[:6]


def extract_socials(html: str) -> dict[str, str]:
    out = {}
    for key, rx in SOCIAL.items():
        m = rx.search(html)
        if m:
            out[key] = "https://www." + m.group(0).rstrip("/").split("www.")[-1]
    return out


def extract_whatsapp(html: str) -> list[str]:
    return list(dict.fromkeys("+" + n for n in WHATSAPP_RE.findall(html)))


def candidate_pages(soup: BeautifulSoup, base_url: str, limit: int) -> list[str]:
    host = domain_of(base_url)
    scored = []
    for a in soup.find_all("a", href=True):
        href = urljoin(base_url, a["href"]).split("#")[0]
        if domain_of(href) != host or not href.startswith("http"):
            continue
        if re.search(r"\.(pdf|jpe?g|png|zip|docx?|xlsx?)$", href, re.I):
            continue
        label = f"{href} {a.get_text(' ', strip=True)}"
        if CONTACT_HINTS.search(label):
            score = 0 if re.search(r"contact|kontakt|contacto|get-in-touch", label, re.I) else 1
            scored.append((score, href))
    seen, pages = set(), []
    for _, h in sorted(scored):
        if h.rstrip("/") not in seen and h.rstrip("/") != base_url.rstrip("/"):
            seen.add(h.rstrip("/"))
            pages.append(h)
    return pages[:limit]


def prefer_company_emails(emails: list[str], domain: str) -> list[str]:
    """Put addresses on the company's own domain first, and role inboxes
    (info@, sales@, projects@) before anything else."""
    def rank(e: str) -> tuple:
        on_domain = domain and e.split("@")[1].endswith(domain)
        role = e.split("@")[0] in ("info", "sales", "projects", "enquiries", "inquiries", "contact",
                                     "hello", "office", "admin", "business", "tenders", "estimating")
        return (not on_domain, not role)
    return sorted(emails, key=rank)


def enrich(lead: Lead, client: PoliteClient, region: str | None = None, max_pages: int = 4) -> Lead:
    if not lead.website:
        lead.website_status = "no website"
        return lead
    url = normalize_url(lead.website)
    lead.website = url
    try:
        r = client.get(url)
    except Exception as e:  # network errors, TLS errors, timeouts
        lead.website_status = f"unreachable ({type(e).__name__})"
        return lead
    if r is None:
        lead.website_status = "blocked by robots.txt"
        return lead
    if r.status_code >= 400 or "html" not in r.headers.get("content-type", "html"):
        lead.website_status = f"HTTP {r.status_code}"
        return lead
    lead.website = r.url  # follow redirects to the real home page
    lead.website_status = "ok"

    pages = [(r.url, r.text)]
    soup = BeautifulSoup(r.text, "lxml")
    for href in candidate_pages(soup, r.url, max_pages - 1):
        try:
            pr = client.get(href)
        except Exception:
            continue
        if pr is not None and pr.status_code < 400 and "html" in pr.headers.get("content-type", "html"):
            pages.append((pr.url, pr.text))
            if not lead.contact_page and re.search(r"contact|kontakt|contacto|get-in-touch", pr.url, re.I):
                lead.contact_page = pr.url

    all_text = []
    for page_url, html in pages:
        s = soup if page_url == r.url else BeautifulSoup(html, "lxml")
        text = s.get_text(" ", strip=True)
        all_text.append(text)
        lead.add_unique("emails", extract_emails(s, text))
        lead.add_unique("phones", extract_phones(s, text, region))
        lead.add_unique("whatsapp", extract_whatsapp(html))
        for key, link in extract_socials(html).items():
            if not getattr(lead, key):
                setattr(lead, key, link)
        if not lead.description:
            meta = s.find("meta", attrs={"name": "description"}) or s.find("meta", attrs={"property": "og:description"})
            if meta and meta.get("content"):
                lead.description = meta["content"].strip()[:300]

    lead.emails = prefer_company_emails(lead.emails, lead.domain)[:8]
    blob = (" ".join(all_text) + " " + lead.description).lower()
    lead.keywords = [k for k in FIT_KEYWORDS if k in blob]
    return lead
