/* The Buildstruct — admin-embed.js
   Auth-guarded admin workspace that shows a tool in a frame:
   the Codebook (CDA bye laws, GitHub Pages) or the Lead finder (lead-finder/).
   The page sets <body data-embed-base="..."> to choose the tool. */
(function (global) {
  "use strict";
  const BASE = document.body.dataset.embedBase ||
    (global.CKA_CONFIG && global.CKA_CONFIG.codebookUrl) || "https://khazaima-aslam.github.io/BYE-LAWS/";
  const STORE = global.CKAStore;
  const client = STORE && STORE.supabase;
  if (!STORE || !client) { global.location.replace("admin-login.html"); return; }

  const frame = document.getElementById("cb-frame");
  const crumb = document.getElementById("cb-crumb");
  const openLink = document.getElementById("cb-open");
  const links = Array.from(document.querySelectorAll("[data-cb]"));

  function slug(page) { return page.replace(/^index\.html#?/, "").replace(".html", "") || "home"; }

  function show(btn, push) {
    const page = btn.getAttribute("data-cb");
    const url = new URL(page === "index.html" ? "" : page, new URL(BASE, global.location.href)).href;
    links.forEach((b) => b.classList.toggle("is-active", b === btn));
    crumb.textContent = btn.getAttribute("data-label");
    openLink.href = url;
    if (frame.getAttribute("src") !== url) frame.setAttribute("src", url);
    if (push) history.replaceState(null, "", "#" + slug(page));
  }

  async function guard() {
    const { data, error } = await client.auth.getUser();
    if (error || !data || !data.user) { global.location.replace("admin-login.html"); return null; }
    const { data: profile, error: pErr } = await client.from("profiles").select("role").eq("id", data.user.id).single();
    if (pErr || !profile || !["admin", "staff"].includes(profile.role)) {
      await client.auth.signOut();
      global.location.replace("admin-login.html");
      return null;
    }
    return data.user;
  }

  async function boot() {
    try {
      const user = await guard();
      if (!user) return;
      const email = user.email || "Signed in";
      document.getElementById("cb-user").textContent = email;
      document.getElementById("cb-avatar").textContent = email.charAt(0).toUpperCase();
      document.getElementById("admin-signout").addEventListener("click", async () => {
        await client.auth.signOut();
        global.location.replace("admin-login.html");
      });
      document.getElementById("cb-reload").addEventListener("click", () => {
        const src = frame.getAttribute("src"); frame.setAttribute("src", "about:blank");
        setTimeout(() => frame.setAttribute("src", src), 30);
      });
      links.forEach((b) => b.addEventListener("click", () => show(b, true)));
      document.addEventListener("keydown", (e) => {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || "")) return;
        const b = links.find((x) => x.getAttribute("data-key") === e.key);
        if (b) { e.preventDefault(); show(b, true); }
      });
      const start = links.find((b) => "#" + slug(b.getAttribute("data-cb")) === global.location.hash) || links[0];
      show(start, false);
      document.body.style.visibility = "visible";
    } catch (err) {
      console.error("ADMIN EMBED BOOT FAILED", err);
      global.location.replace("admin-login.html");
    }
  }
  boot();
})(window);
