/* The Buildstruct — admin-operations.js
   Staff/admin operations workspace over CKABackend.
   Authorization remains enforced in PostgreSQL/RLS/RPCs. */
(function (global) {
  "use strict";

  const api = global.CKABackend;
  const client = global.CKAStore && global.CKAStore.supabase;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
  const fmtDate = (value) => value ? new Intl.DateTimeFormat("en-PK", {
    dateStyle: "medium", timeStyle: "short"
  }).format(new Date(value)) : "—";
  const pkr = (value) => `PKR ${Number(value || 0).toLocaleString("en-PK", { maximumFractionDigits: 2 })}`;
  const shortId = (value) => value ? `${String(value).slice(0, 8)}…` : "—";

  if (!api || !client) {
    global.location.replace("admin-login.html");
    return;
  }

  const QUOTE_TRANSITIONS = {
    draft: ["submitted", "cancelled"],
    submitted: ["bidding", "quoted", "confirmed", "cancelled"],
    bidding: ["quoted", "confirmed", "cancelled"],
    quoted: ["bidding", "confirmed", "cancelled"],
    confirmed: ["delivered", "cancelled"],
    delivered: [],
    cancelled: []
  };

  const PROJECT_TRANSITIONS = {
    received: ["under_review", "estimating", "quoted", "archived"],
    under_review: ["estimating", "quoted", "archived"],
    estimating: ["under_review", "quoted", "archived"],
    quoted: ["estimating", "awarded", "archived"],
    awarded: ["in_progress", "archived"],
    in_progress: ["completed", "archived"],
    completed: ["archived"],
    archived: []
  };

  const state = {
    profile: null,
    summary: {},
    health: {},
    quotes: [],
    projects: [],
    inquiries: [],
    applications: [],
    suppliers: [],
    notifications: [],
    outbox: [],
    outboxSummary: {},
    audit: [],
    people: [],
    staff: [],
    refreshTimer: null,
    subscriptions: [],
    currentDrawer: null
  };

  function toast(message, kind) {
    const box = $("#toasts");
    if (!box) return;
    const el = document.createElement("div");
    el.className = "toast" + (kind === "warn" || kind === "error" ? " toast--warn" : "");
    el.innerHTML = `<span>${esc(message)}</span>`;
    box.appendChild(el);
    setTimeout(() => {
      el.classList.add("is-leaving");
      setTimeout(() => el.remove(), 300);
    }, 3600);
  }

  function personName(id) {
    if (!id) return "Unassigned";
    const p = state.people.find((x) => String(x.id) === String(id));
    return p?.full_name || p?.email || shortId(id);
  }

  function statusTone(status) {
    const s = String(status || "").toLowerCase();
    if (["approved", "verified", "delivered", "completed", "sent", "handled", "confirmed"].includes(s)) return "good";
    if (["cancelled", "rejected", "failed", "out_of_stock"].includes(s)) return "bad";
    if (["submitted", "received", "pending", "under_review", "quoted", "bidding", "estimating", "processing"].includes(s)) return "warn";
    if (["awarded", "in_progress"].includes(s)) return "info";
    return "muted";
  }

  function statusChip(status) {
    const label = String(status || "unknown").replace(/_/g, " ");
    return `<span class="ops__status" data-tone="${statusTone(status)}">${esc(label)}</span>`;
  }

  function detail(label, value) {
    return `<div class="ops__detail"><span>${esc(label)}</span><strong>${esc(value || "—")}</strong></div>`;
  }

  function detailText(label, value) {
    return `<div class="ops__detail"><span>${esc(label)}</span><p>${esc(value || "—")}</p></div>`;
  }

  function staffOptions(selected) {
    const options = ['<option value="">Unassigned</option>'];
    state.staff.forEach((p) => {
      const label = p.full_name || p.email || shortId(p.id);
      options.push(`<option value="${esc(p.id)}" ${String(p.id) === String(selected || "") ? "selected" : ""}>${esc(label)} · ${esc(p.role)}</option>`);
    });
    return options.join("");
  }

  function transitionOptions(current, map) {
    const allowed = map[current] || [];
    return [current, ...allowed].filter(Boolean).map((value) =>
      `<option value="${esc(value)}" ${value === current ? "selected" : ""}>${esc(value.replace(/_/g, " "))}</option>`
    ).join("");
  }

  function kpi(label, value, note, icon, kind) {
    return `<article class="ops__kpi ${kind ? `is-${kind}` : ""}">
      <div class="ops__kpi-top"><span class="ops__kpi-label">${esc(label)}</span><svg class="ic"><use href="#${esc(icon)}"/></svg></div>
      <strong>${esc(value)}</strong><small>${esc(note || "")}</small>
    </article>`;
  }

  function queueList(items, renderItem, emptyText) {
    if (!items.length) return `<p class="ops__empty-mini">${esc(emptyText)}</p>`;
    return `<ul class="ops__queue-list">${items.slice(0, 5).map(renderItem).join("")}</ul>`;
  }

  const VIEWS = ["overview", "quotes", "projects", "inquiries", "applications", "suppliers", "notifications", "system"];
  function setView(view, opts) {
    if (!VIEWS.includes(view)) view = "overview";
    $$(".adm__navlink[data-view]").forEach((btn) => btn.classList.toggle("is-active", btn.dataset.view === view));
    $$(".adm__view").forEach((section) => section.classList.toggle("is-active", section.dataset.view === view));
    const link = $(`.adm__navlink[data-view="${view}"]`);
    if ($("#ops-crumb") && link) $("#ops-crumb").textContent = link.childNodes[1] ? link.childNodes[1].textContent.trim() : view;
    if (!(opts && opts.keepHash) && global.location.hash !== "#" + view) global.history.replaceState(null, "", view === "overview" ? global.location.pathname + global.location.search : "#" + view);
    global.scrollTo(0, 0);
  }

  /* one-click status filters: chips mirror the hidden <select> */
  function renderChips(selectId, counts) {
    const box = $(`[data-chips-for="${selectId}"]`); const select = $("#" + selectId);
    if (!box || !select) return;
    box.innerHTML = Array.from(select.options).map((o) => {
      const n = o.value === "" ? counts.__all : (counts[o.value] || 0);
      const label = o.value === "" ? "All" : o.textContent.replace(/_/g, " ");
      return `<button type="button" class="ops__chip ${select.value === o.value ? "is-on" : ""}" data-chip="${esc(o.value)}" ${n === 0 && o.value !== "" && select.value !== o.value ? "data-zero" : ""}>${esc(label)}<b>${n}</b></button>`;
    }).join("");
  }
  function countBy(list, fn) {
    const out = { __all: list.length };
    list.forEach((row) => { [].concat(fn(row)).forEach((k) => { out[k] = (out[k] || 0) + 1; }); });
    return out;
  }
  const ago = (value) => {
    if (!value) return "";
    const m = Math.round((Date.now() - new Date(value).getTime()) / 60000);
    if (m < 1) return "just now"; if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60); if (h < 24) return `${h} h ago`;
    const d = Math.round(h / 24); return d < 30 ? `${d} d ago` : fmtDate(value);
  };
  const digits = (v) => String(v || "").replace(/[^0-9+]/g, "");
  const waNumber = (v) => { let d = digits(v).replace(/^\+/, ""); if (d.startsWith("00")) d = d.slice(2); if (d.startsWith("0")) d = "92" + d.slice(1); return d; };
  function contactActions(phone, email, subject) {
    const out = [];
    if (phone) out.push(`<a class="ops__act" href="tel:${esc(digits(phone))}"><svg class="ic"><use href="#i-phone"/></svg>Call</a>`, `<a class="ops__act" href="https://wa.me/${esc(waNumber(phone))}" target="_blank" rel="noopener"><svg class="ic"><use href="#i-chat"/></svg>WhatsApp</a>`);
    if (email) out.push(`<a class="ops__act" href="mailto:${esc(email)}${subject ? `?subject=${encodeURIComponent(subject)}` : ""}"><svg class="ic"><use href="#i-mail"/></svg>Email</a>`);
    return out.length ? `<div class="ops__acts">${out.join("")}</div>` : "";
  }
  function quickMoves(current, map, kind) {
    const next = (map[current] || []).filter((s) => !["cancelled", "archived"].includes(s));
    if (!next.length) return "";
    return `<div class="ops__moves"><span>Move to</span>${next.map((s) => `<button type="button" class="ops__move" data-quick-move="${esc(kind)}" data-status="${esc(s)}">${esc(s.replace(/_/g, " "))}<svg class="ic"><use href="#i-arrow-r"/></svg></button>`).join("")}</div>`;
  }

  async function loadPeople(limit) {
    let query = client.from("profiles").select("id,role,full_name,email,phone");
    if (Number.isInteger(limit) && limit > 0) query = query.limit(limit);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  }

  async function safe(name, promise, fallback) {
    try {
      return await promise;
    } catch (err) {
      console.error(`CKA OPS: ${name} load failed`, err);
      toast(`${name} could not be loaded.`, "warn");
      return fallback;
    }
  }

  async function loadAll(options) {
    const opts = options || {};
    const refresh = $("#ops-refresh");
    if (refresh) refresh.disabled = true;
    $("#ops-sync").innerHTML = "<i></i>Syncing…";

    const [summary, health, quotes, projects, inquiries, applications, suppliers, notifications, outboxSummary, outbox, audit, people] = await Promise.all([
      safe("Dashboard summary", api.staff.summary(), {}),
      safe("Backend health", api.staff.health(), {}),
      safe("Quotations", api.staff.quotes.list(200), []),
      safe("Projects", api.staff.projects.list(200), []),
      safe("Inquiries", api.staff.inquiries.list(200), []),
      safe("Supplier applications", api.staff.supplierApplications.list(200), []),
      safe("Suppliers", api.staff.suppliers.list(500), []),
      safe("Notifications", api.notifications.list(200), []),
      safe("Outbox summary", api.staff.outbox.summary(), {}),
      safe("Notification outbox", api.staff.outbox.list(200), []),
      safe("Audit trail", api.staff.audit.list(200), []),
      safe("Profiles", loadPeople(1000), [])
    ]);

    Object.assign(state, { summary, health, quotes, projects, inquiries, applications, suppliers, notifications, outboxSummary, outbox, audit, people });
    state.staff = people.filter((p) => ["admin", "staff"].includes(p.role));

    state.syncedAt = Date.now();
    renderAll();
    const now = new Date();
    $("#ops-sync").innerHTML = `<i class="is-live"></i>Live · ${esc(now.toLocaleTimeString("en-PK", { hour: "2-digit", minute: "2-digit" }))}`;
    if (refresh) refresh.disabled = false;
    if (!opts.silent) toast("Operations data refreshed.");
  }

  function renderAll() {
    renderNav();
    renderOverview();
    renderQuotes();
    renderProjects();
    renderInquiries();
    renderApplications();
    renderSuppliers();
    renderNotifications();
    renderSystem();
  }

  function renderNav() {
    const openQuotes = state.quotes.filter((q) => !["delivered", "cancelled"].includes(q.status)).length;
    const openProjects = state.projects.filter((p) => !["completed", "archived"].includes(p.status)).length;
    const openInquiries = state.inquiries.filter((i) => !i.is_handled).length;
    const openApps = state.applications.filter((a) => ["received", "under_review"].includes(a.status)).length;
    const unread = state.notifications.filter((n) => !n.read_at).length;
    $("#nav-quotes").textContent = openQuotes || "";
    $("#nav-projects").textContent = openProjects || "";
    $("#nav-inquiries").textContent = openInquiries || "";
    $("#nav-applications").textContent = openApps || "";
    $("#nav-notifications").textContent = unread || "";
  }

  function renderOverview() {
    const s = state.summary || {};
    const h = state.health || {};
    const openQ = state.quotes.filter((q) => !["delivered", "cancelled"].includes(q.status));
    const hotQ = state.quotes.filter((q) => q.status === "submitted");
    const openP = state.projects.filter((p) => !["completed", "archived"].includes(p.status));
    const hotP = state.projects.filter((p) => p.status === "received");
    const openI = state.inquiries.filter((i) => !i.is_handled);
    const openA = state.applications.filter((a) => ["received", "under_review"].includes(a.status));
    const hotA = state.applications.filter((a) => a.status === "received");

    const hour = new Date().getHours();
    const first = String(state.profile?.full_name || "").split(" ")[0];
    $("#ops-greeting").textContent = `${hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"}${first ? `, ${first}` : ""}.`;
    $("#ops-date").textContent = new Intl.DateTimeFormat("en-PK", { weekday: "long", day: "numeric", month: "long" }).format(new Date());
    const need = hotQ.length + hotP.length + openI.length + hotA.length;
    $("#ops-today").innerHTML = need
      ? `<b>${need}</b> thing${need === 1 ? "" : "s"} need${need === 1 ? "s" : ""} you today. Orange floors are new.`
      : "Nothing is waiting. Every queue is clear.";

    const queues = [
      { key: "quotes", label: "Quotations", total: openQ.length, hot: hotQ.length },
      { key: "projects", label: "Projects", total: openP.length, hot: hotP.length },
      { key: "inquiries", label: "Inquiries", total: openI.length, hot: openI.length },
      { key: "applications", label: "Suppliers", total: openA.length, hot: hotA.length }
    ];
    const stage = $("#ops-stage");
    if (stage) { stage.dataset.queues = JSON.stringify(queues); global.dispatchEvent(new CustomEvent("ops:queues", { detail: queues })); }
    $("#ops-legend").innerHTML = queues.map((q) => `<button type="button" data-open-view="${q.key}"><strong>${q.total}</strong><span>${esc(q.label)}</span>${q.hot ? `<em>${q.hot} new</em>` : ""}</button>`).join("");

    const outboxProblems = Number(h.outbox_failed || 0);
    $("#ops-kpis").innerHTML = [
      kpi("Active products", s.products_active || 0, "Live in the catalogue", "i-box"),
      kpi("Verified suppliers", s.suppliers_verified || 0, `${state.suppliers.length} in the registry`, "i-truck"),
      kpi("Newsletter", s.newsletter_active || 0, "Active subscribers", "i-bell"),
      kpi("Email outbox", outboxProblems ? `${outboxProblems} failed` : (h.outbox_pending || 0), outboxProblems ? "Check System & audit" : `${h.outbox_pending || 0} waiting to send`, "i-activity", outboxProblems ? "alert" : "")
    ].join("");

    const inbox = [
      ...hotQ.map((q) => ({ at: q.submitted_at, open: `data-open-quote="${esc(q.id)}"`, title: `${q.reference} · ${q.contact_name || "Customer"}`, sub: `New quotation · ${pkr(q.subtotal)} · ${q.delivery_city || "No city"}`, tag: "Quote" })),
      ...hotP.map((p) => ({ at: p.created_at, open: `data-open-project="${esc(p.id)}"`, title: `${p.reference} · ${p.project_name || p.project_type || "Project"}`, sub: `New project · ${p.client_name || "Client"} · ${p.location || "No location"}`, tag: "Project" })),
      ...openI.map((i) => ({ at: i.created_at, open: `data-open-inquiry="${esc(i.id)}"`, title: `${i.name || "Inquiry"} · ${i.subject || "General inquiry"}`, sub: (i.message || "").slice(0, 80), tag: "Inquiry" })),
      ...hotA.map((a) => ({ at: a.submitted_at, open: `data-open-application="${esc(a.id)}"`, title: `${a.business_name}`, sub: `Supplier application · ${a.category || ""} · ${a.city || ""}`, tag: "Supplier" }))
    ].sort((x, y) => new Date(x.at || 0) - new Date(y.at || 0));
    $("#ops-inbox-count").textContent = inbox.length ? `${inbox.length} open` : "";
    $("#ops-inbox").innerHTML = inbox.length
      ? `<ul class="ops__queue-list">${inbox.slice(0, 8).map((x) => `<li><button ${x.open}><span class="ops__tag">${esc(x.tag)}</span><span class="ops__qtext"><strong>${esc(x.title)}</strong><small>${esc(x.sub)}</small></span></button><time>${esc(ago(x.at))}</time></li>`).join("")}</ul>`
      : '<div class="ops__clear"><b>All clear.</b><span>New quotations, projects, inquiries and applications appear here the moment they arrive.</span></div>';

    const acts = state.audit.slice(0, 6);
    $("#ops-activity").innerHTML = acts.length
      ? `<ul class="ops__queue-list ops__feed">${acts.map((row) => `<li><span class="ops__qtext"><strong>${esc(personName(row.actor_id))} ${esc(String(row.action || "changed").toLowerCase())} ${esc(String(row.entity_type || "a record").replace(/_/g, " ").replace(/s$/, ""))}</strong><small><code>${esc(shortId(row.entity_id))}</code></small></span><time>${esc(ago(row.created_at))}</time></li>`).join("")}</ul>`
      : '<p class="ops__empty-mini">No staff activity yet.</p>';

    $("#overview-health").innerHTML = [
      ["Outbox pending", h.outbox_pending || 0],
      ["Outbox failed", h.outbox_failed || 0],
      ["Unhandled inquiries", h.unhandled_inquiries || 0],
      ["Pending applications", h.pending_supplier_applications || 0],
      ["Last audit activity", h.last_audit_at ? fmtDate(h.last_audit_at) : "No activity yet"]
    ].map(([label, value]) => `<article class="adm__card"><h3>${esc(label)}</h3><strong>${esc(value)}</strong></article>`).join("");
  }

  function renderQuotes() {
    const q = $("#quote-search").value.trim().toLowerCase();
    const status = $("#quote-status").value;
    const list = state.quotes.filter((row) => {
      if (status && row.status !== status) return false;
      if (!q) return true;
      return [row.reference, row.contact_name, row.contact_phone, row.contact_email, row.delivery_city].join(" ").toLowerCase().includes(q);
    });
    renderChips("quote-status", countBy(state.quotes, (r) => r.status));
    $("#quote-empty").hidden = list.length > 0;
    $("#quote-rows").innerHTML = list.map((row) => `<tr data-open="quote" data-id="${esc(row.id)}">
      <td class="ops__cell-main"><strong>${esc(row.reference)}</strong><small>${fmtDate(row.submitted_at)}</small></td>
      <td class="ops__cell-main"><strong>${esc(row.contact_name || "—")}</strong><small>${esc(row.contact_phone || row.contact_email || "No contact")}</small></td>
      <td>${esc(row.delivery_city || "—")}<small>${esc(row.delivery_address || "")}</small></td>
      <td class="num"><strong>${pkr(row.subtotal)}</strong></td>
      <td>${statusChip(row.status)}</td>
      <td>${esc(personName(row.assigned_to))}</td>
      <td><button class="ops__row-btn" data-open-quote="${esc(row.id)}">Open<svg class="ic"><use href="#i-chevron"/></svg></button></td>
    </tr>`).join("");
  }

  function renderProjects() {
    const q = $("#project-search").value.trim().toLowerCase();
    const status = $("#project-status").value;
    const list = state.projects.filter((row) => {
      if (status && row.status !== status) return false;
      if (!q) return true;
      return [row.reference, row.client_name, row.company, row.project_name, row.project_type, row.location].join(" ").toLowerCase().includes(q);
    });
    renderChips("project-status", countBy(state.projects, (r) => r.status));
    $("#project-empty").hidden = list.length > 0;
    $("#project-rows").innerHTML = list.map((row) => `<tr data-open="project" data-id="${esc(row.id)}">
      <td class="ops__cell-main"><strong>${esc(row.reference)}</strong><small>${fmtDate(row.created_at)}</small></td>
      <td class="ops__cell-main"><strong>${esc(row.project_name || row.project_type || "Project")}</strong><small>${esc(row.location || "No location")}</small></td>
      <td>${esc(row.client_name || "—")}<small>${esc(row.phone || row.email || "")}</small></td>
      <td><div class="ops__progress"><div class="ops__progress-bar"><i style="width:${Math.max(0, Math.min(100, Number(row.progress_pct || 0)))}%"></i></div><small>${esc(row.progress_pct || 0)}%</small></div></td>
      <td>${statusChip(row.status)}</td>
      <td>${esc(personName(row.assigned_to))}</td>
      <td><button class="ops__row-btn" data-open-project="${esc(row.id)}">Open<svg class="ic"><use href="#i-chevron"/></svg></button></td>
    </tr>`).join("");
  }

  function renderInquiries() {
    const q = $("#inquiry-search").value.trim().toLowerCase();
    const status = $("#inquiry-status").value;
    const list = state.inquiries.filter((row) => {
      if (status === "open" && row.is_handled) return false;
      if (status === "handled" && !row.is_handled) return false;
      if (!q) return true;
      return [row.name, row.email, row.phone, row.subject, row.message].join(" ").toLowerCase().includes(q);
    });
    renderChips("inquiry-status", countBy(state.inquiries, (r) => r.is_handled ? "handled" : "open"));
    $("#inquiry-empty").hidden = list.length > 0;
    $("#inquiry-rows").innerHTML = list.map((row) => `<tr data-open="inquiry" data-id="${esc(row.id)}">
      <td class="ops__cell-main"><strong>${esc(row.name || "—")}</strong><small>${esc(row.email || row.phone || "No contact")}</small></td>
      <td class="ops__cell-main"><strong>${esc(row.subject || "General inquiry")}</strong><small>${esc((row.message || "").slice(0, 90))}</small></td>
      <td>${esc(row.source || "website")}</td>
      <td>${fmtDate(row.created_at)}</td>
      <td>${statusChip(row.is_handled ? "handled" : "open")}</td>
      <td><button class="btn btn--ghost btn--sm" data-toggle-inquiry="${esc(row.id)}" data-handled="${row.is_handled ? "1" : "0"}">${row.is_handled ? "Reopen" : "Mark handled"}</button></td>
    </tr>`).join("");
  }

  function renderApplications() {
    const q = $("#application-search").value.trim().toLowerCase();
    const status = $("#application-status").value;
    const list = state.applications.filter((row) => {
      if (status && row.status !== status) return false;
      if (!q) return true;
      return [row.reference, row.business_name, row.contact_person, row.city, row.category, row.phone, row.email].join(" ").toLowerCase().includes(q);
    });
    renderChips("application-status", countBy(state.applications, (r) => r.status));
    $("#application-empty").hidden = list.length > 0;
    $("#application-rows").innerHTML = list.map((row) => `<tr data-open="application" data-id="${esc(row.id)}">
      <td class="ops__cell-main"><strong>${esc(row.reference)}</strong><small>${esc(row.contact_person || "")}</small></td>
      <td class="ops__cell-main"><strong>${esc(row.business_name)}</strong><small>${esc(row.phone || row.email || "")}</small></td>
      <td>${esc(row.category || "—")}</td><td>${esc(row.city || "—")}</td><td>${statusChip(row.status)}</td><td>${fmtDate(row.submitted_at)}</td>
      <td><button class="ops__row-btn" data-open-application="${esc(row.id)}">Review<svg class="ic"><use href="#i-chevron"/></svg></button></td>
    </tr>`).join("");
  }

  function renderSuppliers() {
    const q = $("#supplier-search").value.trim().toLowerCase();
    const status = $("#supplier-status").value;
    const list = state.suppliers.filter((row) => {
      if (status === "verified" && !row.is_verified) return false;
      if (status === "unverified" && row.is_verified) return false;
      if (status === "linked" && !row.profile_id) return false;
      if (status === "unlinked" && row.profile_id) return false;
      if (!q) return true;
      return [row.company_name, row.contact_person, row.city, row.email, row.phone].join(" ").toLowerCase().includes(q);
    });
    renderChips("supplier-status", countBy(state.suppliers, (r) => [r.is_verified ? "verified" : "unverified", r.profile_id ? "linked" : "unlinked"]));
    $("#supplier-empty").hidden = list.length > 0;
    $("#supplier-rows").innerHTML = list.map((row) => `<tr data-open="supplier" data-id="${esc(row.id)}">
      <td class="ops__cell-main"><strong>${esc(row.company_name)}</strong><small>${esc(row.email || row.phone || "")}</small></td>
      <td>${esc(row.contact_person || "—")}</td><td>${esc(row.city || "—")}</td><td>${row.reliability_pct == null ? "—" : `${esc(row.reliability_pct)}%`}</td>
      <td>${statusChip(row.is_verified ? "verified" : "unverified")}</td>
      <td>${row.profile_id ? '<span class="ops__badge">Login linked</span>' : '<span class="ops__badge">No login</span>'}</td>
      <td><button class="ops__row-btn" data-open-supplier="${esc(row.id)}">Manage<svg class="ic"><use href="#i-chevron"/></svg></button></td>
    </tr>`).join("");
  }

  function renderNotifications() {
    $("#notification-empty").hidden = state.notifications.length > 0;
    $("#notification-rows").innerHTML = state.notifications.map((row) => `<tr class="${row.read_at ? "" : "ops__unread"}">
      <td><strong>${esc(row.title || row.kind || "Notification")}</strong><small>${esc(row.kind || "")}</small></td>
      <td class="ops__notification-message">${esc(row.body || "—")}</td>
      <td>${esc(personName(row.user_id))}</td><td>${fmtDate(row.created_at)}</td><td>${statusChip(row.read_at ? "read" : "pending")}</td>
      <td>${row.read_at ? "" : `<button class="btn btn--ghost btn--sm" data-read-notification="${esc(row.id)}">Mark read</button>`}</td>
    </tr>`).join("");
  }

  function renderSystem() {
    const h = state.health || {};
    $("#system-health").innerHTML = [
      kpi("Active products", h.active_products || 0, "Catalogue", "i-box", "good"),
      kpi("Open quotes", h.open_quotes || 0, "Commercial workflow", "i-file"),
      kpi("Open projects", h.open_projects || 0, "Delivery workflow", "i-briefcase"),
      kpi("Outbox failures", h.outbox_failed || 0, h.oldest_pending_outbox ? `Oldest pending ${fmtDate(h.oldest_pending_outbox)}` : "No delayed queue", "i-alert", Number(h.outbox_failed || 0) ? "alert" : "")
    ].join("");

    const os = state.outboxSummary || {};
    $("#outbox-summary").innerHTML = `<div class="ops__summary-pills"><span>${esc(os.pending || 0)} pending</span><span>${esc(os.processing || 0)} processing</span><span>${esc(os.failed || 0)} failed</span><span>${esc(os.sent || 0)} sent</span></div>`;
    $("#outbox-rows").innerHTML = state.outbox.length ? state.outbox.map((row) => {
      const recipient = row.recipient_email || row.recipient_phone || personName(row.recipient_user_id);
      return `<tr><td>${esc(row.payload?.channel || row.event_key?.split(":")[0] || "event")}</td><td>${esc(recipient)}</td><td>${esc(row.event_key || "—")}</td><td>${statusChip(row.status)}</td><td>${esc(row.attempts || 0)}</td><td>${fmtDate(row.created_at)}</td></tr>`;
    }).join("") : '<tr><td colspan="6"><p class="ops__empty-mini">The delivery outbox is empty.</p></td></tr>';

    $("#audit-rows").innerHTML = state.audit.length ? state.audit.map((row) => `<tr><td>${fmtDate(row.created_at)}</td><td>${esc(personName(row.actor_id))}</td><td>${esc(row.action || "—")}</td><td>${esc(row.entity_type || "—")}</td><td><code>${esc(shortId(row.entity_id))}</code></td></tr>`).join("") : '<tr><td colspan="5"><p class="ops__empty-mini">No audit activity yet.</p></td></tr>';
  }

  function openDrawer(eyebrow, title) {
    $("#ops-drawer-eyebrow").textContent = eyebrow;
    $("#ops-drawer-title").textContent = title;
    $("#ops-drawer-body").innerHTML = '<div class="ops__drawer-loading">Loading live details…</div>';
    $("#ops-drawer-foot").innerHTML = '';
    $("#ops-drawer").classList.add("is-open");
    $("#ops-drawer").setAttribute("aria-hidden", "false");
  }

  function closeDrawer() {
    state.currentDrawer = null;
    $("#ops-drawer").classList.remove("is-open");
    $("#ops-drawer").setAttribute("aria-hidden", "true");
  }

  async function openQuote(id) {
    const row = state.quotes.find((x) => String(x.id) === String(id));
    if (!row) return;
    state.currentDrawer = { type: "quote", id };
    openDrawer("Quotation", row.reference);

    try {
      const [items, bids] = await Promise.all([
        api.staff.quotes.items(id),
        api.staff.bids.listForQuote(id)
      ]);
      const itemHtml = items.length ? `<ul class="ops__lineitems">${items.map((item) => `<li><div><strong>${esc(item.name_snapshot)}</strong><small>${esc(item.quantity)} ${esc(item.unit_snapshot)} × ${pkr(item.unit_price)}</small></div><b>${pkr(item.line_total)}</b></li>`).join("")}</ul>` : '<p class="ops__muted">No line items are attached to this quotation.</p>';
      const bidHtml = bids.length ? bids.map((bid) => `<article class="ops__bid ${bid.is_awarded ? "is-awarded" : ""}"><div class="ops__bid-head"><div><strong>${pkr(bid.rate)}</strong><div class="ops__bid-meta">${bid.delivery_days == null ? "Delivery not stated" : `${esc(bid.delivery_days)} days`} · Supplier ${esc(shortId(bid.supplier_id))}</div></div>${bid.is_awarded ? statusChip("awarded") : `<button class="btn btn--ghost btn--sm" data-award-bid="${esc(bid.id)}">Award bid</button>`}</div>${bid.terms ? `<p class="ops__bid-terms">${esc(bid.terms)}</p>` : ""}</article>`).join("") : '<p class="ops__muted">No supplier bids have been submitted.</p>';

      $("#ops-drawer-body").innerHTML = `
        ${contactActions(row.contact_phone, row.contact_email, `Your quotation ${row.reference}`)}
        ${quickMoves(row.status, QUOTE_TRANSITIONS, "quote")}
        <div class="ops__detail-grid">
          ${detail("Customer", row.contact_name)}${detail("Phone", row.contact_phone)}${detail("Email", row.contact_email)}${detail("Submitted", fmtDate(row.submitted_at))}
          ${detail("Delivery city", row.delivery_city)}${detailText("Delivery address", row.delivery_address)}${detail("Payment preference", row.payment_pref)}${detail("Subtotal", pkr(row.subtotal))}
        </div>
        <section class="ops__section"><h3>Workflow control</h3><div class="ops__form-grid">
          <label class="field"><span>Status</span><select class="select" id="drawer-quote-status">${transitionOptions(row.status, QUOTE_TRANSITIONS)}</select></label>
          <label class="field"><span>Assigned staff</span><select class="select" id="drawer-quote-assignee">${staffOptions(row.assigned_to)}</select></label>
          <label class="field field--wide"><span>Internal notes</span><textarea class="input" id="drawer-quote-notes" rows="3" placeholder="Internal staff notes">${esc(row.internal_notes || "")}</textarea></label>
        </div></section>
        <section class="ops__section"><div class="ops__section-head"><h3>Line items</h3><strong>${pkr(row.subtotal)}</strong></div>${itemHtml}</section>
        <section class="ops__section"><div class="ops__section-head"><h3>Supplier bids</h3><span class="ops__muted">${bids.length} bid${bids.length === 1 ? "" : "s"}</span></div>${bidHtml}</section>
        ${row.notes ? `<section class="ops__section"><h3>Customer notes</h3><p class="ops__muted">${esc(row.notes)}</p></section>` : ""}`;
      $("#ops-drawer-foot").innerHTML = '<button class="btn btn--ghost" data-close-ops-drawer>Close</button><span class="ops__kbd-hint"><kbd>⌘</kbd><kbd>↵</kbd></span><button class="btn btn--brand" data-save-quote>Save changes</button>';
    } catch (err) {
      console.error("CKA OPS quote detail failed", err);
      $("#ops-drawer-body").innerHTML = `<div class="ops__drawer-error">${esc(err.message || "Could not load quotation details.")}</div>`;
    }
  }

  async function openProject(id) {
    const row = state.projects.find((x) => String(x.id) === String(id));
    if (!row) return;
    state.currentDrawer = { type: "project", id };
    openDrawer("Project", row.reference);
    try {
      const files = await api.staff.projects.files(id);
      const filesHtml = files.length ? `<ul class="ops__lineitems">${files.map((file) => `<li><div><strong>${esc(file.original_name || file.kind || "File")}</strong><small>${esc(file.kind || "document")} · ${file.size_bytes ? `${Math.round(Number(file.size_bytes) / 1024)} KB` : "size unavailable"}</small></div><b>${fmtDate(file.uploaded_at)}</b></li>`).join("")}</ul>` : '<p class="ops__muted">No project files are attached.</p>';
      $("#ops-drawer-body").innerHTML = `
        ${contactActions(row.phone, row.email, `Your project ${row.reference}`)}
        ${quickMoves(row.status, PROJECT_TRANSITIONS, "project")}
        <div class="ops__detail-grid">${detail("Client", row.client_name)}${detail("Company", row.company)}${detail("Phone", row.phone)}${detail("Email", row.email)}${detail("Project", row.project_name || row.project_type)}${detail("Location", row.location)}${detail("Budget minimum", row.budget_min == null ? "—" : pkr(row.budget_min))}${detail("Budget maximum", row.budget_max == null ? "—" : pkr(row.budget_max))}</div>
        <section class="ops__section"><h3>Workflow control</h3><div class="ops__form-grid">
          <label class="field"><span>Status</span><select class="select" id="drawer-project-status">${transitionOptions(row.status, PROJECT_TRANSITIONS)}</select></label>
          <label class="field"><span>Progress %</span><input class="input" id="drawer-project-progress" type="number" min="0" max="100" value="${esc(row.progress_pct || 0)}" /></label>
          <label class="field"><span>Assigned staff</span><select class="select" id="drawer-project-assignee">${staffOptions(row.assigned_to)}</select></label>
          <label class="field"><span>Expected completion</span><input class="input" value="${esc(row.expected_completion || "")}" disabled /></label>
          <label class="field field--wide"><span>Project notes</span><textarea class="input" id="drawer-project-notes" rows="3">${esc(row.notes || "")}</textarea></label>
        </div></section>
        ${row.scope ? `<section class="ops__section"><h3>Scope</h3><p class="ops__muted">${esc(row.scope)}</p></section>` : ""}
        <section class="ops__section"><div class="ops__section-head"><h3>Project files</h3><span class="ops__muted">${files.length} file${files.length === 1 ? "" : "s"}</span></div>${filesHtml}</section>`;
      $("#ops-drawer-foot").innerHTML = '<button class="btn btn--ghost" data-close-ops-drawer>Close</button><span class="ops__kbd-hint"><kbd>⌘</kbd><kbd>↵</kbd></span><button class="btn btn--brand" data-save-project>Save changes</button>';
    } catch (err) {
      console.error("CKA OPS project detail failed", err);
      $("#ops-drawer-body").innerHTML = `<div class="ops__drawer-error">${esc(err.message || "Could not load project details.")}</div>`;
    }
  }

  function openApplication(id) {
    const row = state.applications.find((x) => String(x.id) === String(id));
    if (!row) return;
    state.currentDrawer = { type: "application", id };
    openDrawer("Supplier application", row.reference);
    $("#ops-drawer-body").innerHTML = `
      ${contactActions(row.phone, row.email, `Your supplier application ${row.reference}`)}
      <div class="ops__detail-grid">${detail("Business", row.business_name)}${detail("Contact", row.contact_person)}${detail("Phone", row.phone)}${detail("Email", row.email)}${detail("City", row.city)}${detail("Category", row.category)}${detail("Submitted", fmtDate(row.submitted_at))}${detail("Current status", row.status)}</div>
      ${row.business_details ? `<section class="ops__section"><h3>Business details</h3><p class="ops__muted">${esc(row.business_details)}</p></section>` : ""}
      <section class="ops__section"><h3>Review decision</h3><div class="ops__form-grid"><label class="field"><span>Decision</span><select class="select" id="drawer-application-decision"><option value="under_review" ${row.status === "under_review" ? "selected" : ""}>Under review</option><option value="approved" ${row.status === "approved" ? "selected" : ""}>Approve</option><option value="rejected" ${row.status === "rejected" ? "selected" : ""}>Reject</option></select></label><div></div><label class="field field--wide"><span>Review notes</span><textarea class="input" id="drawer-application-notes" rows="4">${esc(row.review_notes || "")}</textarea></label></div></section>
      ${row.supplier_id ? `<section class="ops__section"><p class="ops__muted">Approved supplier record: <code>${esc(row.supplier_id)}</code></p></section>` : ""}`;
    $("#ops-drawer-foot").innerHTML = '<button class="btn btn--ghost" data-close-ops-drawer>Close</button><span class="ops__kbd-hint"><kbd>⌘</kbd><kbd>↵</kbd></span><button class="btn btn--brand" data-save-application>Save review</button>';
  }

  function openSupplier(id) {
    const row = state.suppliers.find((x) => String(x.id) === String(id));
    if (!row) return;
    state.currentDrawer = { type: "supplier", id };
    openDrawer("Supplier", row.company_name);
    $("#ops-drawer-body").innerHTML = `
      ${contactActions(row.phone, row.email, "")}
      <div class="ops__detail-grid">${detail("Contact", row.contact_person)}${detail("Phone", row.phone)}${detail("Email", row.email)}${detail("City", row.city)}${detail("Rating", row.rating == null ? "—" : row.rating)}${detail("Created", fmtDate(row.created_at))}${detail("Login account", row.profile_id ? personName(row.profile_id) : "Not linked")}${detail("Verified at", fmtDate(row.verified_at))}</div>
      <section class="ops__section"><h3>Trust controls</h3><div class="ops__form-grid"><label class="field"><span>Verification</span><select class="select" id="drawer-supplier-verified"><option value="1" ${row.is_verified ? "selected" : ""}>Verified</option><option value="0" ${!row.is_verified ? "selected" : ""}>Not verified</option></select></label><label class="field"><span>Reliability %</span><input class="input" id="drawer-supplier-reliability" type="number" min="0" max="100" value="${esc(row.reliability_pct == null ? "" : row.reliability_pct)}" /></label><label class="field field--wide"><span>Internal notes</span><textarea class="input" id="drawer-supplier-notes" rows="4">${esc(row.notes || "")}</textarea></label></div></section>
      <section class="ops__section"><h3>Account link</h3><p class="ops__muted">${row.profile_id ? `This supplier is linked to ${esc(personName(row.profile_id))}.` : "No supplier login is linked. Account linking requires a dedicated non-staff profile and remains administrator-controlled."}</p>${row.profile_id && state.profile?.role === "admin" ? '<div class="ops__inline-actions"><button class="btn btn--ghost btn--sm" data-unlink-supplier>Unlink supplier login</button></div>' : ""}</section>`;
    $("#ops-drawer-foot").innerHTML = '<button class="btn btn--ghost" data-close-ops-drawer>Close</button><span class="ops__kbd-hint"><kbd>⌘</kbd><kbd>↵</kbd></span><button class="btn btn--brand" data-save-supplier>Save changes</button>';
  }

  function openInquiry(id) {
    const row = state.inquiries.find((x) => String(x.id) === String(id));
    if (!row) return;
    state.currentDrawer = { type: "inquiry", id };
    openDrawer(`Inquiry · ${row.source || "website"}`, row.subject || "General inquiry");
    $("#ops-drawer-body").innerHTML = `
      ${contactActions(row.phone, row.email, `Re: ${row.subject || "your inquiry"}`)}
      <div class="ops__detail-grid">${detail("Name", row.name)}${detail("Received", fmtDate(row.created_at))}${detail("Phone", row.phone)}${detail("Email", row.email)}</div>
      <section class="ops__section"><h3>Message</h3><p class="ops__message">${esc(row.message || "No message.")}</p></section>`;
    $("#ops-drawer-foot").innerHTML = `<button class="btn btn--ghost" data-close-ops-drawer>Close</button><button class="btn btn--brand" data-toggle-inquiry="${esc(row.id)}" data-handled="${row.is_handled ? "1" : "0"}">${row.is_handled ? "Reopen" : "Mark handled"}</button>`;
  }

  async function quickMove(kind, status) {
    const select = $(kind === "quote" ? "#drawer-quote-status" : "#drawer-project-status");
    if (!select) return;
    select.value = status;
    return kind === "quote" ? saveQuote() : saveProject();
  }

  function saveCurrentDrawer() {
    const t = state.currentDrawer?.type;
    if (t === "quote") return saveQuote();
    if (t === "project") return saveProject();
    if (t === "application") return saveApplication();
    if (t === "supplier") return saveSupplier();
  }

  async function saveQuote() {
    const current = state.currentDrawer;
    const row = state.quotes.find((x) => String(x.id) === String(current?.id));
    if (!row) return;
    const status = $("#drawer-quote-status").value;
    const assignee = $("#drawer-quote-assignee").value || null;
    const notes = $("#drawer-quote-notes").value.trim();
    try {
      if (String(assignee || "") !== String(row.assigned_to || "")) await api.staff.quotes.assign(row.id, assignee);
      if (status !== row.status || notes) await api.staff.quotes.update(row.id, { status: status !== row.status ? status : null, internalNotes: notes || null });
      toast("Quotation workflow updated.");
      closeDrawer();
      await loadAll({ silent: true });
    } catch (err) {
      console.error("CKA OPS quote save failed", err);
      toast(err.message || "Could not update quotation.", "error");
    }
  }

  async function saveProject() {
    const current = state.currentDrawer;
    const row = state.projects.find((x) => String(x.id) === String(current?.id));
    if (!row) return;
    const status = $("#drawer-project-status").value;
    const progress = Number($("#drawer-project-progress").value);
    const assignee = $("#drawer-project-assignee").value || null;
    const notes = $("#drawer-project-notes").value.trim();
    try {
      if (String(assignee || "") !== String(row.assigned_to || "")) await api.staff.projects.assign(row.id, assignee);
      await api.staff.projects.update(row.id, {
        status: status !== row.status ? status : null,
        progressPct: progress !== Number(row.progress_pct || 0) ? progress : null,
        notes: notes || null
      });
      toast("Project workflow updated.");
      closeDrawer();
      await loadAll({ silent: true });
    } catch (err) {
      console.error("CKA OPS project save failed", err);
      toast(err.message || "Could not update project.", "error");
    }
  }

  async function saveApplication() {
    const current = state.currentDrawer;
    if (!current) return;
    try {
      await api.staff.supplierApplications.review(current.id, $("#drawer-application-decision").value, $("#drawer-application-notes").value.trim() || null);
      toast("Supplier application review saved.");
      closeDrawer();
      await loadAll({ silent: true });
    } catch (err) {
      console.error("CKA OPS application review failed", err);
      toast(err.message || "Could not save application review.", "error");
    }
  }

  async function saveSupplier() {
    const current = state.currentDrawer;
    if (!current) return;
    const reliabilityRaw = $("#drawer-supplier-reliability").value;
    try {
      await api.staff.suppliers.setVerification(
        current.id,
        $("#drawer-supplier-verified").value === "1",
        reliabilityRaw === "" ? null : Number(reliabilityRaw),
        $("#drawer-supplier-notes").value.trim() || null
      );
      toast("Supplier controls updated.");
      closeDrawer();
      await loadAll({ silent: true });
    } catch (err) {
      console.error("CKA OPS supplier save failed", err);
      toast(err.message || "Could not update supplier.", "error");
    }
  }

  async function awardBid(id) {
    if (!global.confirm("Award this supplier bid? This will confirm the quotation and mark this as the only awarded bid.")) return;
    try {
      await api.staff.bids.award(id);
      toast("Supplier bid awarded.");
      const quoteId = state.currentDrawer?.type === "quote" ? state.currentDrawer.id : null;
      await loadAll({ silent: true });
      if (quoteId) await openQuote(quoteId);
    } catch (err) {
      console.error("CKA OPS bid award failed", err);
      toast(err.message || "Could not award bid.", "error");
    }
  }

  async function toggleInquiry(id, handled) {
    try {
      await api.staff.inquiries.setHandled(id, !handled);
      toast(handled ? "Inquiry reopened." : "Inquiry marked handled.");
      if (state.currentDrawer?.type === "inquiry") closeDrawer();
      await loadAll({ silent: true });
    } catch (err) {
      console.error("CKA OPS inquiry update failed", err);
      toast(err.message || "Could not update inquiry.", "error");
    }
  }

  async function markNotification(id) {
    try {
      await api.notifications.markRead(id);
      const row = state.notifications.find((n) => String(n.id) === String(id));
      if (row) row.read_at = new Date().toISOString();
      renderNotifications(); renderNav();
    } catch (err) {
      console.error("CKA OPS notification update failed", err);
      toast(err.message || "Could not mark notification read.", "error");
    }
  }

  async function unlinkSupplier() {
    const current = state.currentDrawer;
    if (!current || state.profile?.role !== "admin") return;
    if (!global.confirm("Unlink this supplier login? The supplier record remains intact and the login is returned to customer role.")) return;
    try {
      await api.staff.suppliers.unlinkAccount(current.id);
      toast("Supplier login unlinked.");
      closeDrawer();
      await loadAll({ silent: true });
    } catch (err) {
      console.error("CKA OPS supplier unlink failed", err);
      toast(err.message || "Could not unlink supplier login.", "error");
    }
  }

  function scheduleRealtimeRefresh() {
    clearTimeout(state.refreshTimer);
    state.refreshTimer = setTimeout(() => loadAll({ silent: true }).catch(console.error), 700);
  }

  function installRealtime() {
    state.subscriptions.forEach((unsubscribe) => { try { unsubscribe(); } catch (_) {} });
    state.subscriptions = [
      api.staff.quotes.subscribe(scheduleRealtimeRefresh),
      api.staff.projects.subscribe(scheduleRealtimeRefresh),
      api.staff.bids.subscribe(scheduleRealtimeRefresh),
      api.notifications.subscribe(scheduleRealtimeRefresh)
    ];
  }

  function installEvents() {
    $$(".adm__navlink[data-view]").forEach((btn) => btn.addEventListener("click", () => setView(btn.dataset.view)));
    $$("[data-chips-for]").forEach((box) => box.addEventListener("click", (event) => {
      const chip = event.target.closest("[data-chip]"); if (!chip) return;
      const select = $("#" + box.dataset.chipsFor); select.value = chip.dataset.chip;
      select.dispatchEvent(new Event("input", { bubbles: true }));
    }));
    ["quote-search", "quote-status"].forEach((id) => $("#" + id).addEventListener("input", renderQuotes));
    ["project-search", "project-status"].forEach((id) => $("#" + id).addEventListener("input", renderProjects));
    ["inquiry-search", "inquiry-status"].forEach((id) => $("#" + id).addEventListener("input", renderInquiries));
    ["application-search", "application-status"].forEach((id) => $("#" + id).addEventListener("input", renderApplications));
    ["supplier-search", "supplier-status"].forEach((id) => $("#" + id).addEventListener("input", renderSuppliers));

    document.addEventListener("click", async (event) => {
      const view = event.target.closest("[data-open-view]"); if (view) return setView(view.dataset.openView);
      const palBtn = event.target.closest("[data-palette]"); if (palBtn) return openPalette();
      const palItem = event.target.closest("[data-pal]"); if (palItem) return runPalette(Number(palItem.dataset.pal));
      if (event.target.closest("[data-close-palette]")) return closePalette();
      const move = event.target.closest("[data-quick-move]"); if (move) return quickMove(move.dataset.quickMove, move.dataset.status);
      const inq = event.target.closest("[data-open-inquiry]"); if (inq) return openInquiry(inq.dataset.openInquiry);
      const row = event.target.closest("tr[data-open]");
      if (row && !event.target.closest("button,a,input,select,textarea")) return proxyOpen(row.dataset.open, row.dataset.id);
      const q = event.target.closest("[data-open-quote]"); if (q) return openQuote(q.dataset.openQuote);
      const p = event.target.closest("[data-open-project]"); if (p) return openProject(p.dataset.openProject);
      const a = event.target.closest("[data-open-application]"); if (a) return openApplication(a.dataset.openApplication);
      const s = event.target.closest("[data-open-supplier]"); if (s) return openSupplier(s.dataset.openSupplier);
      const close = event.target.closest("[data-close-ops-drawer]"); if (close) return closeDrawer();
      const saveQ = event.target.closest("[data-save-quote]"); if (saveQ) return saveQuote();
      const saveP = event.target.closest("[data-save-project]"); if (saveP) return saveProject();
      const saveA = event.target.closest("[data-save-application]"); if (saveA) return saveApplication();
      const saveS = event.target.closest("[data-save-supplier]"); if (saveS) return saveSupplier();
      const bid = event.target.closest("[data-award-bid]"); if (bid) return awardBid(bid.dataset.awardBid);
      const inquiry = event.target.closest("[data-toggle-inquiry]"); if (inquiry) return toggleInquiry(inquiry.dataset.toggleInquiry, inquiry.dataset.handled === "1");
      const note = event.target.closest("[data-read-notification]"); if (note) return markNotification(note.dataset.readNotification);
      const unlink = event.target.closest("[data-unlink-supplier]"); if (unlink) return unlinkSupplier();
    });

    $("#ops-refresh").addEventListener("click", () => loadAll());
    $("#ops-signout").addEventListener("click", async () => {
      await client.auth.signOut();
      global.location.replace("admin-login.html");
    });
    $("#mark-all-visible-read").addEventListener("click", async () => {
      const unread = state.notifications.filter((n) => !n.read_at);
      if (!unread.length) return toast("No unread notifications.");
      const results = await Promise.allSettled(unread.slice(0, 100).map((row) => api.notifications.markRead(row.id)));
      const failed = results.filter((r) => r.status === "rejected").length;
      if (failed) toast(`${failed} notification${failed === 1 ? "" : "s"} could not be marked read.`, "warn");
      await loadAll({ silent: true });
      toast("Visible notifications marked read.");
    });
    $("#run-maintenance").addEventListener("click", async () => {
      if (!global.confirm("Run safe backend maintenance now? This only removes expired telemetry/idempotency data and stale outbox locks; business records and audit history are preserved.")) return;
      try {
        const result = await api.staff.runMaintenance();
        toast("Safe maintenance completed.");
        console.log("CKA OPS maintenance result", result);
        await loadAll({ silent: true });
      } catch (err) {
        console.error("CKA OPS maintenance failed", err);
        toast(err.message || "Maintenance failed.", "error");
      }
    });
    document.addEventListener("keydown", onKey);
    global.addEventListener("hashchange", () => setView(global.location.hash.slice(1) || "overview", { keepHash: true }));
    // coming back to the tab after a while: pull fresh data
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && Date.now() - (state.syncedAt || 0) > 90000) loadAll({ silent: true }).catch(console.error);
    });
    $("#palette-input").addEventListener("input", renderPalette);
  }

  /* open a record through a real click on a [data-open-*] button, so the
     bidding, payments and supplier-account add-ons see it as well */
  function proxyOpen(kind, id) {
    const b = document.createElement("button");
    b.hidden = true; b.type = "button";
    b.setAttribute(`data-open-${kind}`, id);
    document.body.appendChild(b); b.click(); b.remove();
  }

  /* ── ⌘K: jump to any record or page ── */
  const pal = { items: [], index: 0 };
  function paletteItems(q) {
    const items = [];
    const hit = (...xs) => !q || xs.join(" ").toLowerCase().includes(q);
    $$(".adm__navlink[data-view]").forEach((b) => { const label = b.childNodes[1].textContent.trim(); if (hit(label, "page")) items.push({ kind: "Page", title: label, sub: `Press ${b.dataset.key}`, run: () => setView(b.dataset.view) }); });
    if (hit("catalogue products prices")) items.push({ kind: "Page", title: "Catalogue manager", sub: "Products, prices and categories", run: () => { global.location.href = "admin.html"; } });
    if (hit("leads lead finder clients overseas scrapper")) items.push({ kind: "Page", title: "Lead finder", sub: "Find overseas clients and export to Excel", run: () => { global.location.href = "admin-leads.html"; } });
    if (hit("codebook bye laws cda regulations")) items.push({ kind: "Page", title: "Codebook", sub: "CDA bye laws, search and plot checker", run: () => { global.location.href = "admin-codebook.html"; } });
    if (q) {
      state.quotes.forEach((r) => { if (hit(r.reference, r.contact_name, r.contact_phone, r.contact_email, r.delivery_city)) items.push({ kind: "Quote", title: `${r.reference} · ${r.contact_name || "Customer"}`, sub: `${r.status} · ${pkr(r.subtotal)}`, run: () => { setView("quotes"); proxyOpen("quote", r.id); } }); });
      state.projects.forEach((r) => { if (hit(r.reference, r.client_name, r.phone, r.project_name, r.location)) items.push({ kind: "Project", title: `${r.reference} · ${r.project_name || r.project_type || "Project"}`, sub: `${String(r.status).replace(/_/g, " ")} · ${r.client_name || ""}`, run: () => { setView("projects"); proxyOpen("project", r.id); } }); });
      state.inquiries.forEach((r) => { if (hit(r.name, r.email, r.phone, r.subject)) items.push({ kind: "Inquiry", title: `${r.name || "Inquiry"} · ${r.subject || ""}`, sub: r.is_handled ? "handled" : "open", run: () => { setView("inquiries"); proxyOpen("inquiry", r.id); } }); });
      state.applications.forEach((r) => { if (hit(r.reference, r.business_name, r.contact_person, r.city)) items.push({ kind: "Application", title: `${r.business_name}`, sub: `${r.reference} · ${r.status}`, run: () => { setView("applications"); proxyOpen("application", r.id); } }); });
      state.suppliers.forEach((r) => { if (hit(r.company_name, r.contact_person, r.city, r.email, r.phone)) items.push({ kind: "Supplier", title: r.company_name, sub: `${r.city || ""} · ${r.is_verified ? "verified" : "not verified"}`, run: () => { setView("suppliers"); proxyOpen("supplier", r.id); } }); });
    }
    return items.slice(0, 40);
  }
  function renderPalette() {
    const q = $("#palette-input").value.trim().toLowerCase();
    pal.items = paletteItems(q); pal.index = Math.min(pal.index, Math.max(0, pal.items.length - 1));
    if (q !== pal.lastQ) { pal.index = 0; pal.lastQ = q; }
    $("#palette-list").innerHTML = pal.items.length
      ? pal.items.map((x, i) => `<li role="option" class="${i === pal.index ? "is-on" : ""}" data-pal="${i}" aria-selected="${i === pal.index}"><span class="ops__tag">${esc(x.kind)}</span><span class="ops__qtext"><strong>${esc(x.title)}</strong><small>${esc(x.sub || "")}</small></span></li>`).join("")
      : '<li class="pal__none">Nothing matches.</li>';
    const on = $("#palette-list .is-on"); if (on) on.scrollIntoView({ block: "nearest" });
  }
  function openPalette() {
    $("#palette").classList.add("is-open"); $("#palette").setAttribute("aria-hidden", "false");
    $("#palette-input").value = ""; pal.index = 0; pal.lastQ = ""; renderPalette();
    setTimeout(() => $("#palette-input").focus(), 10);
  }
  function closePalette() { $("#palette").classList.remove("is-open"); $("#palette").setAttribute("aria-hidden", "true"); }
  function runPalette(i) { const x = pal.items[i]; if (!x) return; closePalette(); x.run(); }

  function onKey(event) {
    const palOpen = $("#palette").classList.contains("is-open");
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName) || event.target.isContentEditable;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); return palOpen ? closePalette() : openPalette(); }
    if (palOpen) {
      if (event.key === "Escape") { event.preventDefault(); return closePalette(); }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); pal.index = (pal.index + (event.key === "ArrowDown" ? 1 : -1) + pal.items.length) % Math.max(1, pal.items.length); return renderPalette(); }
      if (event.key === "Enter") { event.preventDefault(); return runPalette(pal.index); }
      return;
    }
    if (event.key === "Escape") return closeDrawer();
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter" && state.currentDrawer) { event.preventDefault(); return saveCurrentDrawer(); }
    if (typing || event.metaKey || event.ctrlKey || event.altKey) return;
    if (/^[1-8]$/.test(event.key)) { const b = $(`.adm__navlink[data-key="${event.key}"]`); if (b) { closeDrawer(); setView(b.dataset.view); } return; }
    if (event.key === "/") { const input = $(".adm__view.is-active .adm__search input"); if (input) { event.preventDefault(); input.focus(); input.select(); } else { event.preventDefault(); openPalette(); } return; }
    if (event.key === "r" || event.key === "R") { loadAll(); }
  }

  async function boot() {
    try {
      state.profile = await api.auth.profile();
      if (!state.profile || !["admin", "staff"].includes(state.profile.role)) {
        await client.auth.signOut();
        global.location.replace("admin-login.html");
        return;
      }

      const who = state.profile.full_name || state.profile.email || "Operations";
      $("#ops-user-name").textContent = who;
      $("#ops-user-role").textContent = state.profile.role === "admin" ? "Administrator" : "Staff";
      $("#ops-avatar").textContent = who.trim().charAt(0).toUpperCase() || "B";
      setView(global.location.hash.slice(1) || "overview", { keepHash: true });
      installEvents();
      document.body.style.visibility = "visible";
      await loadAll({ silent: true });
      installRealtime();
      console.log("CKA OPS: operations console ready");
    } catch (err) {
      console.error("CKA OPS BOOT FAILED", err);
      document.body.style.visibility = "visible";
      global.alert("The operations console could not start safely. Please sign in again or check the browser console.");
    }
  }

  global.addEventListener("beforeunload", () => {
    state.subscriptions.forEach((unsubscribe) => { try { unsubscribe(); } catch (_) {} });
  });

  boot();
})(window);
