/* The Buildstruct — portfolio.js
   Project cards, filter, detail dialog, 3D tilt and print.

   TO ADD A REAL PROJECT: edit the PROJECTS list below. Set placeholder:false,
   fill in the facts, and point img at a photo in assets/img/portfolio/.
   Every entry marked placeholder:true shows a "Placeholder" badge on the page. */
(function () {
  "use strict";

  const PROJECTS = [
    { placeholder: true, cat: "residential", title: "Residence — project name",
      img: "assets/img/live-residences.webp", location: "Location to add", year: "Year",
      scope: ["Architecture", "Structure", "Construction"], area: "Covered area",
      text: "Short description of the brief, what The Buildstruct delivered and the outcome." },
    { placeholder: true, cat: "residential", title: "Residence — project name",
      img: "assets/img/house-modern.webp", location: "Location to add", year: "Year",
      scope: ["Design", "BOQ", "Supervision"], area: "Covered area",
      text: "Short description of the brief, what The Buildstruct delivered and the outcome." },
    { placeholder: true, cat: "commercial", title: "Commercial building — project name",
      img: "assets/img/building-up.webp", location: "Location to add", year: "Year",
      scope: ["Structure", "Procurement", "Supervision"], area: "Covered area",
      text: "Short description of the brief, what The Buildstruct delivered and the outcome." },
    { placeholder: true, cat: "design", title: "Interior & facade — project name",
      img: "assets/img/interior-facade.webp", location: "Location to add", year: "Year",
      scope: ["Interior", "Exterior", "3D visualisation"], area: "Covered area",
      text: "Short description of the brief, what The Buildstruct delivered and the outcome." },
    { placeholder: true, cat: "residential", title: "Residence — project name",
      img: "assets/img/house-exterior.webp", location: "Location to add", year: "Year",
      scope: ["Grey structure", "Finishing"], area: "Covered area",
      text: "Short description of the brief, what The Buildstruct delivered and the outcome." },
    { placeholder: true, cat: "commercial", title: "Commercial site — project name",
      img: "assets/img/crane-site.webp", location: "Location to add", year: "Year",
      scope: ["Construction management", "QA"], area: "Covered area",
      text: "Short description of the brief, what The Buildstruct delivered and the outcome." },
  ];

  const CAT = { residential: "Residential", commercial: "Commercial", design: "Design" };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const grid = document.getElementById("pf-grid");
  const yr = document.getElementById("pf-year");
  if (yr) yr.textContent = new Date().getFullYear();

  if (grid) {
    grid.innerHTML = PROJECTS.map((p, i) => `
      <button type="button" class="pf-card${i === 0 || i === PROJECTS.length - 1 ? " pf-card--lg" : ""}" data-cat="${esc(p.cat)}" data-i="${i}" data-tilt>
        <img src="${esc(p.img)}" alt="" loading="lazy" decoding="async" />
        ${p.placeholder ? '<span class="pf-badge">Placeholder</span>' : ""}
        <span class="pf-card__cap">
          <span class="pf-card__k">${String(i + 1).padStart(2, "0")} · ${esc(CAT[p.cat] || p.cat)}</span>
          <strong>${esc(p.title)}</strong>
          <span>${esc(p.location)} · ${esc(p.year)}</span>
        </span>
      </button>`).join("");
    if (!PROJECTS.some((p) => p.placeholder)) document.getElementById("pf-note")?.remove();

    // filter
    document.querySelectorAll(".pf-filter .chip").forEach((chip) => {
      chip.setAttribute("aria-pressed", chip.classList.contains("is-active"));
      chip.addEventListener("click", () => {
        const f = chip.dataset.filter;
        document.querySelectorAll(".pf-filter .chip").forEach((c) => { c.classList.toggle("is-active", c === chip); c.setAttribute("aria-pressed", c === chip); });
        grid.querySelectorAll(".pf-card").forEach((card) => { card.hidden = !(f === "all" || card.dataset.cat === f); });
      });
    });

    // detail dialog
    const dlg = document.getElementById("pf-dlg");
    grid.addEventListener("click", (e) => {
      const card = e.target.closest(".pf-card");
      if (!card || !dlg) return;
      const p = PROJECTS[+card.dataset.i];
      document.getElementById("pf-dlg-img").src = p.img;
      document.getElementById("pf-dlg-kicker").innerHTML = `<span class="kn">${esc(CAT[p.cat] || p.cat)}</span>${p.placeholder ? " Placeholder" : ""}`;
      document.getElementById("pf-dlg-title").textContent = p.title;
      document.getElementById("pf-dlg-text").textContent = p.text;
      document.getElementById("pf-dlg-facts").innerHTML =
        [["Location", p.location], ["Year", p.year], ["Area", p.area], ["Scope", p.scope.join(", ")]]
          .map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("");
      if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
    });
    dlg?.addEventListener("click", (e) => { if (e.target === dlg || e.target.closest("[data-close-dlg]")) dlg.close(); });
  }

  // 3D tilt on hover (pointer devices only, respects reduced motion)
  const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (fine && !still) {
    document.addEventListener("pointermove", (e) => {
      const el = e.target.closest && e.target.closest("[data-tilt]");
      document.querySelectorAll("[data-tilt].is-tilt").forEach((t) => { if (t !== el) { t.classList.remove("is-tilt"); t.style.transform = ""; } });
      if (!el) return;
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      el.classList.add("is-tilt");
      el.style.transform = `perspective(900px) rotateX(${(-y * 6).toFixed(2)}deg) rotateY(${(x * 8).toFixed(2)}deg) translateZ(0)`;
    });
  }

  // print / save as PDF
  document.querySelectorAll("[data-print]").forEach((b) => b.addEventListener("click", () => window.print()));
})();
