import { createGlobe } from "./globe.js";

const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const state = { locations: [], leads: [], full: [], fit: "", text: "", globe: null, serverKeys: {}, enrichBatch: 4, lastSearch: {} };

// --- Header, reveal, toast ------------------------------------------------------
const header = $(".site-header");
addEventListener("scroll", () => header.classList.toggle("scrolled", scrollY > 8), { passive: true });
const navLinks = [...document.querySelectorAll(".nav a")];
const sectionIO = new IntersectionObserver(es => es.forEach(e => {
  if (e.isIntersecting) navLinks.forEach(a => a.classList.toggle("active", a.getAttribute("href") === "#" + e.target.id));
}), { rootMargin: "-45% 0px -50% 0px" });
document.querySelectorAll("main section").forEach(s => sectionIO.observe(s));

const revealIO = new IntersectionObserver(es => es.forEach(e => {
  if (!e.isIntersecting) return;
  const group = e.target.closest(".reveal-group");
  const idx = group ? [...group.querySelectorAll(".reveal")].indexOf(e.target) : 0;
  setTimeout(() => e.target.classList.add("in"), Math.min(520, idx * (innerWidth < 640 ? 45 : 70)));
  revealIO.unobserve(e.target);
}), { threshold: 0.01, rootMargin: "0px 0px -6% 0px" });
document.querySelectorAll(".reveal").forEach(el => revealIO.observe(el));

let toastTimer;
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 3600);
}

// --- Admin session + API (Vercel function /api/leads, one step per request) -------
const CFG = window.CKA_CONFIG || {};
const sb = window.supabase?.createClient?.(CFG.supabaseUrl, CFG.supabaseAnonKey);
function toLogin() { (window.top || window).location.replace(new URL("../admin-login.html", location.href).href); }
async function token() {
  const { data } = sb ? await sb.auth.getSession() : { data: {} };
  const t = data?.session?.access_token;
  if (!t) { toLogin(); throw new Error("Please sign in again."); }
  return t;
}
async function call(op, body, raw = false) {
  const r = await fetch(`../api/leads?op=${op}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${await token()}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 401) { toLogin(); throw new Error("Please sign in again."); }
  if (raw && r.ok) return r;
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || (r.status === 504 ? "That step took too long. Try a smaller area or radius." : `Request failed (${r.status})`));
  return data;
}

// --- Globe ----------------------------------------------------------------------
createGlobe($("#globeStage"), $("#globe")).then(g => {
  state.globe = g;
  if (g) state.locations.filter(l => l.lat != null).forEach(l => g.addPin(l.q, l.lat, l.lon));
});
function caption() {
  const placed = state.locations.filter(l => l.lat != null).length;
  $("#globeCaption").textContent = state.leads.length
    ? `${state.leads.length} leads · drag to turn`
    : placed ? `${placed} ${placed === 1 ? "place" : "places"} · drag to turn` : "Drag to turn";
}

// --- Locations --------------------------------------------------------------------
function renderChips() {
  $("#locChips").innerHTML = state.locations.map((l, i) => `
    <span class="chip ${l.status === "pending" ? "is-pending" : l.status === "missing" ? "is-missing" : ""}" title="${esc(l.name || l.q)}">
      ${esc(l.q)}<button type="button" data-i="${i}" aria-label="Remove ${esc(l.q)}">×</button></span>`).join("");
  caption();
}
async function addLocation(q) {
  q = q.trim().replace(/\s+/g, " ");
  if (!q || state.locations.some(l => l.q.toLowerCase() === q.toLowerCase())) return;
  const loc = { q, status: "pending" };
  state.locations.push(loc);
  renderChips();
  try {
    const p = await call("geocode", { q });
    Object.assign(loc, { lat: p.lat, lon: p.lon, name: p.name, place: p, status: "ok" });
    $("#locHint").textContent = p.name;
    state.globe?.addPin(q, p.lat, p.lon);
  } catch (e) {
    loc.status = "missing";
    $("#locHint").textContent = `Couldn't place "${q}" on the map. Try adding the country.`;
  }
  renderChips();
}
const locInput = $("#locInput");
locInput.addEventListener("keydown", e => {
  if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addLocation(locInput.value); locInput.value = ""; }
  else if (e.key === "Backspace" && !locInput.value && state.locations.length) removeLocation(state.locations.length - 1);
});
locInput.addEventListener("blur", () => { if (locInput.value.trim()) { addLocation(locInput.value); locInput.value = ""; } });
$("#chipBox").addEventListener("click", e => {
  const b = e.target.closest("button[data-i]");
  if (b) removeLocation(+b.dataset.i); else locInput.focus();
});
function removeLocation(i) {
  const [l] = state.locations.splice(i, 1);
  state.globe?.removePin(l.q);
  renderChips();
}
$("#locSuggest").addEventListener("click", e => { const b = e.target.closest("[data-loc]"); if (b) addLocation(b.dataset.loc); });

// --- Config: categories and keys -------------------------------------------------
call("config").then(cfg => {
  state.serverKeys = cfg.keys || {}; state.enrichBatch = cfg.enrich_batch || 4;
  $("#catPills").innerHTML = cfg.categories.map(c =>
    `<button type="button" class="pill ${c.default ? "is-on" : ""}" data-cat="${c.key}" aria-pressed="${c.default}">${esc(c.label)}</button>`).join("");
  for (const [k, id] of [["google", "#kGoogle"], ["hunter", "#kHunter"], ["apollo", "#kApollo"]])
    $(id).textContent = cfg.keys[k] ? "set on server" : "";
}).catch(() => toast("Couldn't reach the lead finder. Reload the page or sign in again."));
$("#catPills").addEventListener("click", e => {
  const b = e.target.closest("[data-cat]"); if (!b) return;
  b.classList.toggle("is-on"); b.setAttribute("aria-pressed", b.classList.contains("is-on"));
});

// --- Search -------------------------------------------------------------------------
const fileToDataUrl = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(f); });

$("#searchForm").addEventListener("submit", async e => {
  e.preventDefault();
  if (locInput.value.trim()) { await addLocation(locInput.value); locInput.value = ""; }
  const locations = state.locations.filter(l => l.status !== "missing").map(l => l.q);
  const categories = [...document.querySelectorAll("#catPills .is-on")].map(b => b.dataset.cat);
  if (!locations.length) return toast("Add at least one place.");
  if (!categories.length) return toast("Pick at least one company type.");
  const btn = $("#findBtn");
  btn.setAttribute("aria-busy", "true"); btn.textContent = "Finding leads";
  setDownload(null);
  const body = {
    locations, categories,
    max_leads: +$("#optMax").value || 200, radius_km: Math.min(50, +$("#optRadius").value || 0),
    pages_per_site: +$("#optPages").value || 4, min_score: +$("#optMinScore").value || 0,
    use_osm: $("#optOsm").checked, visit_websites: $("#optVisit").checked, only_with_contact: $("#optContact").checked,
    keys: { google: $("#keyGoogle").value.trim(), hunter: $("#keyHunter").value.trim(), apollo: $("#keyApollo").value.trim() },
    exclude_files: await Promise.all([...$("#optExclude").files].map(fileToDataUrl)),
  };
  $("#progress").hidden = false;
  progress(0.01, "Starting");
  state.leads = []; render(); showWarnings([]);
  try {
    await runSearch(body);
  } catch (err) {
    toast(err.message);
  } finally {
    finish();
  }
});

function progress(frac, msg) {
  $("#progressBar").style.width = `${Math.round(frac * 100)}%`;
  $("#progressMsg").textContent = `${String(Math.round(frac * 100)).padStart(3, " ")}%  ${msg}`;
}
function finish() {
  const btn = $("#findBtn"); btn.removeAttribute("aria-busy"); btn.textContent = "Find leads";
}

// The pipeline runs in small steps so each request stays inside the server's time limit:
// place -> search each source -> de-duplicate -> read websites in small batches -> score -> Excel.
async function runSearch(body) {
  const warnings = [];
  const places = [];
  for (const q of body.locations) {
    let loc = state.locations.find(l => l.q === q);
    if (!loc?.place) { await addLocation(q); loc = state.locations.find(l => l.q === q); }
    if (loc?.place) places.push(loc.place); else warnings.push(`Couldn't place "${q}" on the map.`);
  }
  if (!places.length) throw new Error("None of the places could be found on the map.");

  const sources = [...(body.keys.google || state.serverKeys.google ? ["google"] : []), ...(body.use_osm ? ["osm"] : [])];
  if (!sources.length) throw new Error("Turn on OpenStreetMap or add a Google Places key.");
  let raw = [];
  const steps = places.length * sources.length;
  let step = 0;
  for (const place of places) {
    for (const source of sources) {
      progress(0.02 + 0.26 * step / steps, `Searching ${source === "google" ? "Google Maps" : "OpenStreetMap"} in ${place.city || place.query}`);
      try {
        const r = await call("search", { place, source, categories: body.categories, radius_km: body.radius_km, keys: body.keys });
        raw = raw.concat(r.leads); warnings.push(...r.warnings);
      } catch (e) { warnings.push(`${place.query}: ${e.message}`); }
      step++;
    }
  }
  progress(0.29, `Found ${raw.length} listings. Removing duplicates`);
  let { leads } = await call("prepare", { leads: raw, max_leads: body.max_leads, exclude_files: body.exclude_files });
  if (!leads.length) {
    showWarnings(warnings.length ? warnings : ["No companies found. Try a bigger area, more categories, or add a Google key."]);
    return toast(warnings.length ? "No leads found. See the note under the progress bar." : "No leads found. Try a bigger area or more types.");
  }

  // Read company websites, a few per request, several requests at a time.
  const batch = state.enrichBatch || 4, parallel = 3;
  const chunks = [];
  for (let i = 0; i < leads.length; i += batch) chunks.push(leads.slice(i, i + batch));
  const out = new Array(chunks.length);
  let next = 0, done = 0;
  const label = body.visit_websites ? "Reading company websites" : "Scoring leads";
  progress(0.3, `${label}: 0/${leads.length}`);
  async function worker() {
    while (next < chunks.length) {
      const i = next++;
      try {
        const r = await call("enrich", { leads: chunks[i], pages_per_site: body.pages_per_site, visit_websites: body.visit_websites, keys: body.keys });
        out[i] = r.leads; warnings.push(...r.warnings);
      } catch (e) {
        out[i] = chunks[i]; warnings.push(`Some websites could not be read: ${e.message}`);
      }
      done += chunks[i].length;
      progress(0.3 + 0.65 * done / leads.length, `${label}: ${done}/${leads.length}`);
    }
  }
  await Promise.all(Array.from({ length: Math.min(parallel, chunks.length) }, worker));
  leads = out.flat();
  if (body.only_with_contact) leads = leads.filter(l => l.emails.length || l.phones.length);
  leads = leads.filter(l => (l.score || 0) >= body.min_score).sort((a, b) => b.score - a.score);

  state.full = leads;
  state.leads = leads;
  state.lastSearch = { locations: body.locations, categories: body.categories };
  progress(1, `Done: ${leads.length} leads`);
  showWarnings([...new Set(warnings)]);
  render();
  state.globe?.setLeads(state.leads);
  caption();
  setDownload(leads.length ? "#excel" : null);
  toast(leads.length ? `${leads.length} leads found.` : "No leads found. Try a bigger area or more types.");
  if (leads.length) setTimeout(() => $("#results").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }), 600);
}
function showWarnings(list) {
  const html = list.map(w => `<p>${esc(w)}</p>`).join("");
  $("#warnings").innerHTML = html;
  $("#searchWarnings").innerHTML = html;
}

async function downloadExcel(e) {
  e.preventDefault();
  if (!state.full?.length) return;
  const btns = [$("#download"), $("#headerDownload")];
  btns.forEach(b => b.setAttribute("aria-busy", "true"));
  try {
    const r = await call("excel", { leads: state.full, ...state.lastSearch }, true);
    const name = (r.headers.get("Content-Disposition") || "").match(/filename="([^"]+)"/)?.[1] || "leads.xlsx";
    const url = URL.createObjectURL(await r.blob());
    const a = Object.assign(document.createElement("a"), { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  } catch (err) {
    toast(err.message);
  } finally {
    btns.forEach(b => b.removeAttribute("aria-busy"));
  }
}
for (const a of [$("#download"), $("#headerDownload")]) a.addEventListener("click", e => { if (a.getAttribute("href") === "#excel") downloadExcel(e); });

function setDownload(href) {
  for (const a of [$("#download"), $("#headerDownload")]) {
    a.classList.toggle("is-disabled", !href);
    a.setAttribute("aria-disabled", String(!href));
    a.href = href || (a.id === "download" ? "#" : "#results");
  }
}

// --- Results table -------------------------------------------------------------------
const ICON = {
  web: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>',
  in: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 11v5M8 8v.01M12 16v-5m0 2a2 2 0 0 1 4 0v3"/></svg>',
  wa: '<svg viewBox="0 0 24 24"><path d="M4 20l1.3-3.9A8 8 0 1 1 8 19z"/><path d="M9.5 9.5c.5 2 2 3.5 4 4l1-1 2 1c-.3 1-1.2 1.6-2.2 1.4-3-.6-5.1-2.7-5.7-5.7C8.4 8.2 9 7.3 10 7l1 2z"/></svg>',
  map: '<svg viewBox="0 0 24 24"><path d="M12 21s-6-5.4-6-10a6 6 0 1 1 12 0c0 4.6-6 10-6 10z"/><circle cx="12" cy="11" r="2"/></svg>',
};
function render() {
  const s = state.leads;
  const count = (f) => s.filter(f).length;
  $("#sLeads").textContent = s.length;
  $("#sEmail").textContent = count(l => l.emails.length);
  $("#sPhone").textContent = count(l => l.phones.length);
  $("#sHot").textContent = count(l => l.fit === "Hot");
  const t = state.text.toLowerCase();
  const rows = s.filter(l => (!state.fit || l.fit === state.fit) &&
    (!t || [l.company, l.city, l.country, l.category, ...l.emails].join(" ").toLowerCase().includes(t)));
  const shown = rows.slice(0, 500);
  $("#leadsBody").innerHTML = shown.length ? shown.map(l => `
    <tr>
      <td><div class="score">${l.score}</div><span class="fit fit-${esc(l.fit)}">${esc(l.fit)}</span></td>
      <td><div class="co">${esc(l.company)}</div><div class="sub">${esc(l.category)}</div></td>
      <td>${esc(l.city)}<div class="sub">${esc(l.country)}</div></td>
      <td>${l.emails.slice(0, 2).map(e => `<div><a href="mailto:${esc(e)}">${esc(e)}</a></div>`).join("") || '<span class="sub">–</span>'}</td>
      <td class="mono" style="font-size:.82rem">${l.phones.map(p => `<div><a href="tel:${esc(p.replace(/\s/g, ""))}">${esc(p)}</a></div>`).join("") || '<span class="sub">–</span>'}</td>
      <td><div class="icons">
        ${l.website ? `<a class="icon" href="${esc(l.website)}" target="_blank" rel="noopener" title="Website">${ICON.web}</a>` : ""}
        ${l.linkedin ? `<a class="icon" href="${esc(l.linkedin)}" target="_blank" rel="noopener" title="LinkedIn company page">${ICON.in}</a>` : ""}
        ${l.whatsapp[0] ? `<a class="icon" href="https://wa.me/${esc(l.whatsapp[0].replace(/\D/g, ""))}" target="_blank" rel="noopener" title="WhatsApp">${ICON.wa}</a>` : ""}
        ${l.maps_url ? `<a class="icon" href="${esc(l.maps_url)}" target="_blank" rel="noopener" title="Map">${ICON.map}</a>` : ""}
      </div></td>
    </tr>`).join("") : `<tr class="empty"><td colspan="6">${s.length ? "No leads match this filter." : "Pick a place and press Find leads."}</td></tr>`;
  $("#tableNote").textContent = rows.length > 500 ? `Showing 500 of ${rows.length}. The Excel file has all of them.` : "";
}
$("#fitPills").addEventListener("click", e => {
  const b = e.target.closest("[data-fit]"); if (!b) return;
  document.querySelectorAll("#fitPills .pill").forEach(p => p.classList.toggle("is-on", p === b));
  state.fit = b.dataset.fit; render();
});
$("#filterText").addEventListener("input", e => { state.text = e.target.value; render(); });

renderChips();
