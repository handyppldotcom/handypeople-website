(() => {
  const CSS_ID = "ah-styles-v3";
  const DEFAULT_LINKS = [
  { label: "Home",        href: "adminPortal.html",        sub: "Dashboard + overview" },
  { label: "Add Service", href: "adminQuick.html",         sub: "Create / edit offerings" },
  { label: "Jobs",        href: "adminJobs.html",          sub: "Search + update bookings" },
  { label: "Pros",        href: "professionals.html",      sub: "Manage professionals" },

  // ✅ NEW LINKS
  { label: "Services",     href: "adminCompliance.html",       sub: "Compliance + requirements" },
  { label: "Homeowners",   href: "clientList.html",            sub: "Clients + profiles" },
  { label: "Campaigns",    href: "adminEmailCampaigns.html",   sub: "Email sends + digests" },
  { label: "Transactions", href: "adminPayments.html",         sub: "Payments + history" },

  { label: "Live Chat",   href: "adminChat.html",          sub: "Client support inbox" },
  { label: "Create Job",  href: "sales_create_job.html",   sub: "New job intake flow" },
];


  function injectStyles() {
    if (document.getElementById(CSS_ID)) return;
    const s = document.createElement("style");
    s.id = CSS_ID;
    s.textContent = `
/* =========================================================
   AdminHeader v3 (Handy People)
   - Hamburger LEFT + drawer slides from LEFT
   - Modern emerald/teal styling
   ========================================================= */

.ah-wrap{
  /* scoped tokens (won't overwrite page vars) */
  --ah-bg:#f8fafc;
  --ah-card:#ffffff;
  --ah-card2:#f1f5f9;
  --ah-line:#e2e8f0;
  --ah-text:#0f172a;
  --ah-muted:#64748b;

  --ah-emerald:#10b981;
  --ah-teal:#0f766e;
  --ah-mint:#d1fae5;
  --ah-glow: 0 14px 38px rgba(16,185,129,.18);

  --ah-shadow: 0 10px 30px rgba(2,6,23,.10);
  --ah-radius: 16px;
}

/* Sticky glass header */
.ah-wrap{
  position: sticky;
  top: 0;
  z-index: 1000;
  background: linear-gradient(180deg, rgba(255,255,255,.92), rgba(255,255,255,.86));
  backdrop-filter: blur(10px) saturate(1.2);
  border-bottom: 1px solid var(--ah-line);
}

/* Top bar */
.ah-bar{
  max-width: 1200px;
  margin: 0 auto;
  padding: 10px 16px;
  display: flex;
  align-items: center;
  gap: 12px;
}

.ah-brand{
  display:flex;
  align-items:center;
  gap:10px;
  white-space:nowrap;
}

.ah-logo{
  width:30px;
  height:30px;
  border-radius: 10px;
  background: radial-gradient(circle at 30% 20%, #34d399, var(--ah-emerald) 55%, var(--ah-teal));
  box-shadow: var(--ah-glow);
  position: relative;
}
.ah-logo:after{
  content:"";
  position:absolute;
  inset:2px;
  border-radius: 9px;
  border:1px solid rgba(255,255,255,.45);
}

.ah-title{ margin:0; font-size:16px; font-weight:900; color:var(--ah-text); line-height:1.1; }
.ah-sub{ margin:0; font-size:12px; color:var(--ah-muted); }

.ah-grow{ flex:1; min-width: 0; }

/* Desktop nav */
.ah-nav{
  display:flex;
  gap:6px;
  overflow:auto;
  scrollbar-width:none;
  -webkit-overflow-scrolling: touch;
}
.ah-nav::-webkit-scrollbar{ display:none; }

.ah-link{
  text-decoration:none;
  padding:8px 10px;
  border-radius: 12px;
  font-weight:900;
  font-size:13px;
  color: var(--ah-teal);
  border: 1px solid transparent;
  white-space:nowrap;
  transition: transform .12s ease, background .12s ease, border-color .12s ease;
}
.ah-link:hover{
  background: var(--ah-mint);
  border-color: rgba(16,185,129,.25);
  transform: translateY(-1px);
}
.ah-link.is-active{
  background: linear-gradient(135deg, var(--ah-emerald), var(--ah-teal));
  color:#fff;
  box-shadow: 0 10px 22px rgba(16,185,129,.22);
}

/* User area */
.ah-user{
  display:flex;
  align-items:center;
  gap:8px;
  color: var(--ah-muted);
  font-size:12px;
}

.ah-email{
  max-width: 200px;
  text-overflow: ellipsis;
  overflow: hidden;
  white-space: nowrap;
}

.ah-btn{
  border:0;
  border-radius: 12px;
  padding:8px 12px;
  font-weight: 950;
  font-size:12px;
  cursor:pointer;
  background: linear-gradient(135deg, var(--ah-emerald), var(--ah-teal));
  color:#fff;
  box-shadow: 0 10px 18px rgba(16,185,129,.18);
  transition: transform .12s ease, filter .12s ease;
}
.ah-btn:hover{ filter: brightness(1.03); transform: translateY(-1px); }
.ah-btn:active{ transform: translateY(0); }

.ah-ghost{
  background: rgba(255,255,255,.75);
  color: var(--ah-teal);
  border: 1px solid rgba(16,185,129,.20);
  box-shadow: none;
}
.ah-ghost:hover{ background: var(--ah-mint); }

/* Page row */
.ah-page{
  max-width:1200px;
  margin: 8px auto 0;
  padding: 0 16px 12px;
  display:flex;
  align-items:center;
  gap:10px;
}

.ah-back{
  text-decoration:none;
  font-size:12px;
  padding:6px 10px;
  border-radius: 999px;
  border: 1px solid var(--ah-line);
  color: var(--ah-teal);
  background: rgba(255,255,255,.6);
}
.ah-back:hover{
  background: var(--ah-mint);
  border-color: rgba(16,185,129,.25);
}
.ah-h1{ margin:0; font-size:18px; font-weight:950; color:var(--ah-text); }
.ah-bc{ margin-left:auto; color:var(--ah-muted); font-size:12px; }

/* ---------------------------------------------------------
   Hamburger (LEFT) + Drawer (slides FROM LEFT)
   --------------------------------------------------------- */
.ah-burger{
  display:none;
  width:42px;
  height:42px;
  border-radius: 14px;
  border: 1px solid rgba(226,232,240,.9);
  background: rgba(255,255,255,.85);
  cursor:pointer;
  align-items:center;
  justify-content:center;
  box-shadow: 0 10px 18px rgba(2,6,23,.06);
}
.ah-burger:hover{ background: rgba(209,250,229,.75); border-color: rgba(16,185,129,.22); }
.ah-burger:active{ transform: scale(.98); }

.ah-burger span,
.ah-burger span:before,
.ah-burger span:after{
  content:"";
  display:block;
  width:18px;
  height:2px;
  background: var(--ah-text);
  border-radius:2px;
  position:relative;
}
.ah-burger span:before{ position:absolute; top:-6px; left:0; }
.ah-burger span:after { position:absolute; top: 6px; left:0; }

/* Backdrop */
.ah-drawer-backdrop{
  position:fixed;
  inset:0;
  background: rgba(2,6,23,.58);
  backdrop-filter: blur(10px);
  z-index: 9998;
  opacity:0;
  pointer-events:none;
  transition: opacity .18s ease;
}
.ah-drawer-backdrop.show{
  opacity:1;
  pointer-events:auto;
}

/* Drawer */
.ah-drawer{
  position:fixed;
  top:0;
  left:0;                 /* ✅ left side */
  height:100vh;
  width: min(88vw, 380px);
  z-index: 9999;
  transform: translateX(-100%);   /* ✅ hidden off LEFT */
  transition: transform .24s ease;
  background: linear-gradient(180deg, rgba(255,255,255,.96), rgba(255,255,255,.90));
  border-right: 1px solid rgba(226,232,240,.9);
  box-shadow: 20px 0 60px rgba(2,6,23,.22);
  display:flex;
  flex-direction:column;
}
.ah-drawer.show{ transform: translateX(0); }

.ah-drawer-head{
  padding: 14px 14px 12px;
  display:flex;
  align-items:center;
  justify-content:space-between;
  border-bottom: 1px solid rgba(226,232,240,.9);
}

.ah-drawer-brand{
  display:flex;
  align-items:center;
  gap:10px;
}
.ah-drawer-title{
  font-weight: 950;
  color: var(--ah-text);
  font-size: 14px;
  line-height: 1.1;
}
.ah-drawer-subtitle{
  font-size: 12px;
  color: var(--ah-muted);
}

.ah-drawer-close{
  width:42px;
  height:42px;
  border-radius:14px;
  border:1px solid rgba(226,232,240,.9);
  background: rgba(255,255,255,.85);
  cursor:pointer;
  box-shadow: 0 10px 18px rgba(2,6,23,.06);
}
.ah-drawer-close:hover{ background: var(--ah-mint); border-color: rgba(16,185,129,.22); }

.ah-drawer-body{
  padding: 12px 12px 16px;
  overflow:auto;
}

.ah-drawer-card{
  border-radius: 18px;
  border: 1px solid rgba(226,232,240,.9);
  background: linear-gradient(180deg, #ffffff, #f8fafc);
  box-shadow: var(--ah-shadow);
  padding: 10px;
}

.ah-drawer-link{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:10px;
  padding: 12px 12px;
  border-radius: 14px;
  text-decoration:none;
  color: var(--ah-text);
  font-weight: 950;
  transition: transform .12s ease, background .12s ease;
}
.ah-drawer-link:hover{
  background: rgba(209,250,229,.9);
  transform: translateX(1px);
}
.ah-drawer-link.is-active{
  background: linear-gradient(135deg, var(--ah-emerald), var(--ah-teal));
  color:#fff;
}

.ah-drawer-sub{
  padding: 0 12px 10px 12px;
  color: var(--ah-muted);
  font-size: 12px;
  font-weight: 700;
}

/* Optional footer inside drawer */
.ah-drawer-footer{
  margin-top: 12px;
  padding: 12px;
  border-top: 1px solid rgba(226,232,240,.9);
}
.ah-drawer-footer .ah-mini{
  display:flex; gap:10px; align-items:center;
  padding: 10px 12px;
  border-radius: 16px;
  background: rgba(209,250,229,.55);
  border: 1px solid rgba(16,185,129,.18);
}
.ah-drawer-footer .ah-mini .k{ color: var(--ah-muted); font-size:12px; font-weight:800; }
.ah-drawer-footer .ah-mini .v{ color: var(--ah-text); font-size:12px; font-weight:950; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width: 240px; }

/* Breakpoints */
@media (max-width: 820px){
  .ah-nav{ display:none; }
  .ah-burger{ display:inline-flex; }
  .ah-email{ display:none; }
  .ah-title{ font-size:15px; }
  .ah-h1{ font-size:16px; }
}

/* Dark mode */
@media (prefers-color-scheme: dark){
  .ah-wrap{
    --ah-bg:#0b1220;
    --ah-card:#0f172a;
    --ah-card2:#0b1324;
    --ah-line:#1f2937;
    --ah-text:#e5e7eb;
    --ah-muted:#94a3b8;
    --ah-mint:#064e3b;
    --ah-shadow: 0 14px 44px rgba(0,0,0,.45);
  }
  .ah-wrap{
    background: linear-gradient(180deg, rgba(11,18,32,.92), rgba(11,18,32,.86));
  }
  .ah-ghost{
    background: rgba(15,23,42,.7);
    color: #d1fae5;
    border:1px solid var(--ah-line);
  }
  .ah-burger{ background: rgba(15,23,42,.7); border-color: var(--ah-line); }
  .ah-drawer{
    background: linear-gradient(180deg, rgba(15,23,42,.98), rgba(11,18,32,.92));
    border-right: 1px solid var(--ah-line);
  }
  .ah-drawer-card{
    background: linear-gradient(180deg, rgba(15,23,42,.95), rgba(11,18,32,.9));
    border-color: var(--ah-line);
  }
  .ah-drawer-close{ background: rgba(15,23,42,.7); border-color: var(--ah-line); color: var(--ah-text); }
  .ah-drawer-link{ color: var(--ah-text); }
  .ah-drawer-link:hover{ background: rgba(6,78,59,.65); }
  .ah-drawer-sub{ color: var(--ah-muted); }
  .ah-drawer-footer{ border-top: 1px solid var(--ah-line); }
  .ah-drawer-footer .ah-mini{ background: rgba(6,78,59,.35); border-color: rgba(16,185,129,.20); }
}
`;
    document.head.appendChild(s);
  }

  function buildHeader(opts) {
    const {
      title = "Admin",
      subtitle = "Tools & workflows",
      links = DEFAULT_LINKS,
      activeHref,
      showBack = false,
      breadcrumb = "",
      containerId = "admin-header"
    } = opts || {};

    const mount = document.getElementById(containerId) || (() => {
      const div = document.createElement("div");
      div.id = containerId;
      document.body.prepend(div);
      return div;
    })();

    const current = (activeHref || location.pathname.split("/").pop() || "").toLowerCase();

    const nav = links.map(l => {
      const isActive = current && (current === l.href.toLowerCase());
      return `<a class="ah-link ${isActive ? "is-active" : ""}" href="${l.href}">${l.label}</a>`;
    }).join("");

    const drawerLinks = links.map(l => {
      const isActive = current && (current === l.href.toLowerCase());
      const sub = (l.sub || "").trim();
      return `
        <a class="ah-drawer-link ${isActive ? "is-active" : ""}" href="${l.href}">
          <span>${l.label}</span><span>›</span>
        </a>
        ${sub ? `<div class="ah-drawer-sub">${sub}</div>` : ``}
      `;
    }).join("");

    mount.innerHTML = `
      <div class="ah-wrap">
        <div class="ah-bar">

          <button class="ah-burger" id="ah-burger" type="button" aria-label="Open menu">
            <span></span>
          </button>

          <div class="ah-brand">
            <div class="ah-logo" aria-hidden="true"></div>
            <div>
              <div class="ah-title">Handy People • Admin</div>
              <div class="ah-sub">${subtitle}</div>
            </div>
          </div>

          <div class="ah-grow"></div>

          <nav class="ah-nav" aria-label="Admin navigation">
            ${nav}
          </nav>

          <div class="ah-grow"></div>

          <div class="ah-user">
            <span class="ah-email" id="ah-email">Checking…</span>
            <button class="ah-btn ah-ghost" id="ah-signout" type="button">Sign Out</button>
          </div>
        </div>

        <div class="ah-page">
          ${showBack ? `<a class="ah-back" href="javascript:history.back()">&larr; Back</a>` : ""}
          <h1 class="ah-h1">${title}</h1>
          ${breadcrumb ? `<div class="ah-bc">${breadcrumb}</div>` : ""}
        </div>
      </div>
    `;

    // Drawer DOM (one per page)
    if (!document.getElementById("ah-drawer")) {
      const backdrop = document.createElement("div");
      backdrop.className = "ah-drawer-backdrop";
      backdrop.id = "ah-drawer-backdrop";

      const drawer = document.createElement("div");
      drawer.className = "ah-drawer";
      drawer.id = "ah-drawer";

      drawer.innerHTML = `
        <div class="ah-drawer-head">
          <div class="ah-drawer-brand">
            <div class="ah-logo" aria-hidden="true"></div>
            <div>
              <div class="ah-drawer-title">Admin Menu</div>
              <div class="ah-drawer-subtitle">Handy People tools</div>
            </div>
          </div>
          <button class="ah-drawer-close" id="ah-drawer-close" type="button" aria-label="Close menu">✕</button>
        </div>

        <div class="ah-drawer-body">
          <div class="ah-drawer-card">
            ${drawerLinks}
          </div>

          <div class="ah-drawer-footer">
            <div class="ah-mini">
              <div style="flex:1; min-width:0;">
                <div class="k">Signed in as</div>
                <div class="v" id="ah-drawer-email">Checking…</div>
              </div>
              <button class="ah-btn ah-ghost" id="ah-drawer-signout" type="button">Sign Out</button>
            </div>
          </div>
        </div>
      `;

      document.body.appendChild(backdrop);
      document.body.appendChild(drawer);
    }

    const drawer = document.getElementById("ah-drawer");
    const backdrop = document.getElementById("ah-drawer-backdrop");
    const burger = mount.querySelector("#ah-burger");
    const closeBtn = document.getElementById("ah-drawer-close");

    function lockScroll(on){
      document.documentElement.style.overflow = on ? "hidden" : "";
      document.body.style.overflow = on ? "hidden" : "";
    }
    function openDrawer(){
      drawer?.classList.add("show");
      backdrop?.classList.add("show");
      lockScroll(true);
    }
    function closeDrawer(){
      drawer?.classList.remove("show");
      backdrop?.classList.remove("show");
      lockScroll(false);
    }

    burger?.addEventListener("click", openDrawer);
    closeBtn?.addEventListener("click", closeDrawer);
    backdrop?.addEventListener("click", closeDrawer);

    // ESC closes
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeDrawer();
    });

    // close if resizing up to desktop
    window.addEventListener("resize", () => {
      if (window.innerWidth > 820) closeDrawer();
    });

    // close drawer when clicking a link
    drawer?.addEventListener("click", (e) => {
      const a = e.target.closest("a");
      if (a) closeDrawer();
    });

    // Wire signout (Firebase compat)
    async function doSignOut(){
      try {
        const auth = (window.firebase && firebase.auth) ? firebase.auth() : null;
        if (auth) await auth.signOut();
        location.href = "adminLogin.html";
      } catch (e) {
        console.error("Sign out failed", e);
        alert("Couldn't sign out. Try again.");
      }
    }

    mount.querySelector("#ah-signout")?.addEventListener("click", doSignOut);
    document.getElementById("ah-drawer-signout")?.addEventListener("click", doSignOut);

    // Populate user email from Firebase auth (header + drawer)
    const emailEl = mount.querySelector("#ah-email");
    const drawerEmailEl = document.getElementById("ah-drawer-email");

    const showUser = (user) => {
      const val = user?.email || user?.phoneNumber || "Signed in";
      if (emailEl) emailEl.textContent = val;
      if (drawerEmailEl) drawerEmailEl.textContent = val;
    };

    try {
      const auth = (window.firebase && firebase.auth) ? firebase.auth() : null;
      if (auth) {
        const u = auth.currentUser;
        if (u) showUser(u);
        auth.onAuthStateChanged((user) => showUser(user));
      } else {
        if (emailEl) emailEl.textContent = "Admin";
        if (drawerEmailEl) drawerEmailEl.textContent = "Admin";
      }
    } catch {
      if (emailEl) emailEl.textContent = "Admin";
      if (drawerEmailEl) drawerEmailEl.textContent = "Admin";
    }
  }

  window.AdminHeader = {
    init(opts){ injectStyles(); buildHeader(opts || {}); }
  };
})();
