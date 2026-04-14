// bookingFlowSheet.js
// Lyft-style Booking Flow overlay:
// - Map stays behind (your existing map instance)
// - Full-screen overlay sheet with snap states
// - Step 1: Schedule (tiers)
// - Step 2: Job scope (for the pro)
// - Step 3: Hours + payment
//
// IMPORTANT: Classic script (NO export). Uses window.initBookingFlowSheet.

(function () {
  function initBookingFlowSheet({ mount, map, onCategoryChange, onCreateRequest }) {
    injectStylesOnce();

    // ---------- DOM ----------
    const root = document.createElement("div");
    root.className = "hp-bfs-root";
    root.innerHTML = `
      <div class="hp-bfs-scrim" data-role="scrim"></div>

      <div class="hp-bfs-shell" data-role="shell">
        <section class="hp-bfs-sheet hp-bfs-collapsed" data-role="sheet" style="--bfsY: 62vh;">
          <div class="hp-bfs-handle" data-role="handle"></div>

          <header class="hp-bfs-head">
            <div class="hp-bfs-title">
              <div style="min-width:0;">
                <h3 data-role="title">Booking</h3>
                <p data-role="sub">Choose urgency + hourly tier</p>
              </div>
              <button class="hp-bfs-close" data-role="close" aria-label="Close">✕</button>
            </div>
          </header>

          <div class="hp-bfs-stepwrap">
            <!-- STEP 1 -->
            <div class="hp-bfs-step active" data-step="1">
              <div class="hp-bfs-body" data-role="body1"></div>
            </div>

            <!-- STEP 2 -->
            <div class="hp-bfs-step" data-step="2">
              <div class="hp-bfs-body" data-role="body2"></div>
            </div>

            <!-- STEP 3 -->
            <div class="hp-bfs-step" data-step="3">
              <div class="hp-bfs-body" data-role="body3"></div>
            </div>
          </div>

          <div class="hp-bfs-bar">
            <button class="hp-bfs-primary" data-role="primary" disabled>Select</button>
          </div>
        </section>
      </div>
    `;
    mount.appendChild(root);

    const scrim = root.querySelector('[data-role="scrim"]');
    const sheet = root.querySelector('[data-role="sheet"]');
    const handle = root.querySelector('[data-role="handle"]');
    const btnClose = root.querySelector('[data-role="close"]');
    const titleEl = root.querySelector('[data-role="title"]');
    const subEl = root.querySelector('[data-role="sub"]');
    const btnPrimary = root.querySelector('[data-role="primary"]');

    const stepEls = {
      1: root.querySelector('[data-step="1"]'),
      2: root.querySelector('[data-step="2"]'),
      3: root.querySelector('[data-step="3"]'),
    };

    const body1 = root.querySelector('[data-role="body1"]');
    const body2 = root.querySelector('[data-role="body2"]');
    const body3 = root.querySelector('[data-role="body3"]');

    // ---------- DATA ----------
    const TIERS = [
      { key: "super", name: "Super Express", eta: "~5–60 min", hr: 85, icon: "⚡", note: "Fastest" },
      { key: "next", name: "Express Booking", eta: "Next day", hr: 70, icon: "⚡", note: "Priority" },
      { key: "std", name: "Standard Booking", eta: "2–4 days", hr: 60, icon: "⭐", note: "Most popular" },
      { key: "sched", name: "Scheduled Booking", eta: "5–13 days", hr: 58, icon: "🗓️", note: "Planned" },
      { key: "save", name: "Wait & Save", eta: "14+ days", hr: 52, icon: "🕒", note: "Cheapest" },
    ];

    const QUAL = {
      jobType: ["Diagnose", "Repair", "Install", "Emergency"],
      symptom: ["Leak", "No power / outage", "Not working", "Not sure"],
      property: ["House", "Apartment", "Condo", "Commercial"],
    };

    const SNAP = {
      collapsed: 62, // show only selected tier + big button
      expanded: 28,  // show all options
      full: 6,       // step2/3 full height
    };

    const state = {
      open: false,

      category: null,
      proTitle: "",
      address: "",
      promoText: "10% off (max $10) until 1:07PM",

      step: 1,
      snap: "collapsed",

      tierKey: "std",

      jobType: null,
      symptom: null,
      property: null,
      note: "",

      hours: 1,
    };

    // ---------- HELPERS ----------
    function esc(s = "") {
      return String(s).replace(/[&<>"']/g, (m) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;",
      }[m]));
    }

    function money(n) {
      return "$" + Number(n || 0).toFixed(0);
    }

    function currentTier() {
      return TIERS.find((t) => t.key === state.tierKey) || null;
    }

    function totalUpfront() {
      const t = currentTier();
      return t ? t.hr * state.hours : 0;
    }

    function lockPageScroll(on) {
      document.documentElement.classList.toggle("hp-bfs-lock", !!on);
      document.body.classList.toggle("hp-bfs-lock", !!on);
    }

    function setSnap(mode) {
      state.snap = mode;
      sheet.style.setProperty("--bfsY", `${SNAP[mode]}vh`);
      sheet.classList.toggle("hp-bfs-collapsed", mode === "collapsed");
      // In step 2/3 we always want full height
      if (state.step >= 2) sheet.style.setProperty("--bfsY", `${SNAP.full}vh`);
    }

    function showOverlay(on) {
      scrim.classList.toggle("show", !!on);
      sheet.classList.toggle("open", !!on);
      lockPageScroll(!!on);
      state.open = !!on;
      if (!on) {
        // reset snap class for next open
        sheet.classList.add("hp-bfs-collapsed");
        sheet.style.setProperty("--bfsY", `${SNAP.collapsed}vh`);
      }
    }

    function goStep(n) {
      state.step = n;

      // step slide classes
      stepEls[1].classList.toggle("active", n === 1);
      stepEls[2].classList.toggle("active", n === 2);
      stepEls[3].classList.toggle("active", n === 3);

      stepEls[1].classList.toggle("prev", n > 1);
      stepEls[2].classList.toggle("prev", n > 2);

      // header copy
      if (n === 1) {
        titleEl.textContent = `${(state.proTitle || state.category || "Booking")} • options`;
        subEl.textContent = "Choose urgency + hourly tier";
        // snap back to collapsed or expanded (don’t force full)
        setSnap(state.snap || "collapsed");
      } else if (n === 2) {
        titleEl.textContent = "Job details";
        subEl.textContent = "These answers are for the pro only";
        setSnap("full");
      } else {
        titleEl.textContent = "Confirm & pay";
        subEl.textContent = "Pay upfront for starting time";
        setSnap("full");
      }

      render();
    }

    function validatePrimary() {
      if (state.step === 1) {
        btnPrimary.disabled = !state.tierKey;
        const t = currentTier();
        btnPrimary.textContent = t ? `Select ${t.name}` : "Select";
        return;
      }
      if (state.step === 2) {
        const ok = !!(state.jobType && state.symptom && state.property);
        btnPrimary.disabled = !ok;
        btnPrimary.textContent = "Continue";
        return;
      }
      if (state.step === 3) {
        btnPrimary.disabled = !(state.tierKey && state.hours >= 1);
        btnPrimary.textContent = `Book ${money(totalUpfront())}`;
      }
    }

    // ---------- RENDER ----------
    function renderStep1() {
      const t = currentTier();

      body1.innerHTML = `
        <div class="hp-bfs-promo">
          <span class="hp-bfs-dot"></span>
          <span class="hp-bfs-promoText">${esc(state.promoText)}</span>
        </div>

        <div style="height:10px;"></div>

        <div data-role="tierList">
          ${TIERS.map((x) => {
            const active = x.key === state.tierKey;
            return `
              <button class="hp-tier ${active ? "active" : ""}" data-tier="${esc(x.key)}">
                <div class="hp-tier-left">
                  <div class="hp-tier-ico">${esc(x.icon)}</div>
                  <div>
                    <div class="hp-tier-name">${esc(x.name)}</div>
                    <div class="hp-tier-sub">${esc(x.note)} • ${esc(x.eta)}</div>
                  </div>
                </div>
                <div class="hp-tier-right">
                  <div class="hp-tier-price">${money(x.hr)}/hr</div>
                  <div class="hp-tier-eta">first hour</div>
                </div>
              </button>
            `;
          }).join("")}
        </div>

        <div style="height:120px;"></div>
      `;

      body1.querySelectorAll("button[data-tier]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.tierKey = btn.getAttribute("data-tier");
          renderStep1();
          validatePrimary();
        });
      });
    }

    function choiceBlock(label, key, items) {
      const cur = state[key];
      return `
        <div class="hp-bfs-block">
          <div class="hp-bfs-label">${esc(label)}</div>
          <div class="hp-bfs-chips">
            ${items.map((v) => `
              <button class="hp-bfs-chip ${cur === v ? "active" : ""}" data-k="${esc(key)}" data-v="${esc(v)}">${esc(v)}</button>
            `).join("")}
          </div>
        </div>
      `;
    }

    function renderStep2() {
      body2.innerHTML = `
        <div class="hp-bfs-block">
          <div class="hp-bfs-label" style="margin-bottom:6px;">Request</div>
          <div style="font-weight:950;color:#0f172a;">${esc(state.proTitle || state.category || "Professional")}</div>
          <div style="margin-top:6px;font-size:12px;font-weight:850;color:#64748b;">${esc(state.address || "—")}</div>
        </div>

        <div style="height:10px;"></div>

        ${choiceBlock("What are you starting with?", "jobType", QUAL.jobType)}
        ${choiceBlock("What best describes it?", "symptom", QUAL.symptom)}
        ${choiceBlock("Property type", "property", QUAL.property)}

        <div class="hp-bfs-block">
          <div class="hp-bfs-label">Optional note for the professional</div>
          <textarea class="hp-bfs-textarea" data-note placeholder="Important note for the professional…"></textarea>
        </div>

        <div style="height:140px;"></div>
      `;

      body2.querySelectorAll("button[data-k]").forEach((b) => {
        b.addEventListener("click", () => {
          const k = b.getAttribute("data-k");
          const v = b.getAttribute("data-v");
          state[k] = v;
          renderStep2();
          validatePrimary();
        });
      });

      const ta = body2.querySelector("textarea[data-note]");
      ta.value = state.note || "";
      ta.addEventListener("input", () => (state.note = ta.value));
    }

    function summaryRow(k, v) {
      return `
        <div class="hp-bfs-sumRow">
          <small>${esc(k)}</small>
          <span>${esc(v)}</span>
        </div>
      `;
    }

    function renderStep3() {
      const t = currentTier();
      const note = (state.note || "").trim();

      body3.innerHTML = `
        <div class="hp-bfs-block">
          <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;">
            <div>
              <div class="hp-bfs-label" style="margin:0 0 4px;">Start with how many hours?</div>
              <div style="font-size:12px;font-weight:850;color:#64748b;">You can add time later if needed.</div>
            </div>
            <div class="hp-bfs-hours">
              ${[1,2,3,4].map((h) => `
                <button class="hp-bfs-hourBtn ${state.hours === h ? "active" : ""}" data-hr="${h}">${h} hr</button>
              `).join("")}
            </div>
          </div>

          <div style="margin-top:12px;display:flex;flex-direction:column;gap:8px;">
            ${summaryRow("Pro", state.proTitle || state.category || "—")}
            ${summaryRow("Address", state.address || "—")}
            ${summaryRow("Speed", t ? t.name : "—")}
            ${summaryRow("Rate", t ? `${money(t.hr)}/hr` : "—")}
            ${summaryRow("Starting hours", `${state.hours} hr`)}

            <div class="hp-bfs-totalRow">
              <small>Total (upfront)</small>
              <span>${money(totalUpfront())}</span>
            </div>
          </div>
        </div>

        <div class="hp-bfs-block" style="margin-top:10px;">
          <div class="hp-bfs-label" style="margin:0 0 8px;">What the pro will see</div>
          <div class="hp-bfs-proView">
• Pro: ${esc(state.proTitle || state.category || "—")}
• Address: ${esc(state.address || "—")}
• Speed: ${esc(t ? `${t.name} (${money(t.hr)}/hr)` : "—")}
• Starting hours: ${state.hours} hr (upfront ${money(totalUpfront())})
${state.jobType ? `• Intent: ${esc(state.jobType)}` : ""}
${state.symptom ? `• Issue: ${esc(state.symptom)}` : ""}
${state.property ? `• Property: ${esc(state.property)}` : ""}
${note ? `• Note: ${esc(note)}` : ""}
          </div>
        </div>

        <div style="height:140px;"></div>
      `;

      body3.querySelectorAll("button[data-hr]").forEach((b) => {
        b.addEventListener("click", () => {
          state.hours = Number(b.getAttribute("data-hr"));
          renderStep3();
          validatePrimary();
        });
      });
    }

    function render() {
      if (state.step === 1) renderStep1();
      if (state.step === 2) renderStep2();
      if (state.step === 3) renderStep3();
      validatePrimary();
    }

    // ---------- SCROLL BEHAVIOR (Lyft-ish) ----------
    // Only affects Step 1 (schedule list).
    let lastTop = 0;
    body1.addEventListener(
      "scroll",
      () => {
        if (state.step !== 1) return;

        const top = body1.scrollTop;
        const goingUp = top < lastTop;
        const goingDown = top > lastTop;

        // near top, collapse (show only selected)
        if (goingUp && top < 12) {
          setSnap("collapsed");
        }

        // scrolling down into list expands
        if (goingDown && top > 24) {
          setSnap("expanded");
        }

        lastTop = top;
      },
      { passive: true }
    );

    // ---------- DRAG HANDLE SNAP ----------
    let dragStartY = null;
    let startYvh = null;

    function pxToVh(px) {
      return (px / window.innerHeight) * 100;
    }

    function nearestSnap(vh) {
      const modes = ["full", "expanded", "collapsed"];
      let best = "expanded";
      let bestDist = Infinity;
      for (const m of modes) {
        const d = Math.abs(vh - SNAP[m]);
        if (d < bestDist) {
          bestDist = d;
          best = m;
        }
      }
      return best;
    }

    handle.addEventListener("pointerdown", (e) => {
      if (!state.open) return;
      if (state.step !== 1) return; // only drag in step 1

      dragStartY = e.clientY;
      const cur = parseFloat(getComputedStyle(sheet).getPropertyValue("--bfsY")) || SNAP[state.snap];
      startYvh = cur;
      sheet.style.transition = "none";
      handle.setPointerCapture(e.pointerId);
    });

    handle.addEventListener("pointermove", (e) => {
      if (dragStartY == null) return;
      const dy = e.clientY - dragStartY;
      const next = Math.min(86, Math.max(4, startYvh + pxToVh(dy)));
      sheet.style.setProperty("--bfsY", `${next}vh`);
    });

    handle.addEventListener("pointerup", () => {
      if (dragStartY == null) return;
      dragStartY = null;
      sheet.style.transition = "";
      const cur = parseFloat(getComputedStyle(sheet).getPropertyValue("--bfsY")) || SNAP[state.snap];
      const m = nearestSnap(cur);
      setSnap(m);
    });

    // ---------- EVENTS ----------
    function close() {
      showOverlay(false);
    }

    scrim.addEventListener("click", close);
    btnClose.addEventListener("click", close);

    btnPrimary.addEventListener("click", async () => {
      if (state.step === 1) return goStep(2);
      if (state.step === 2) return goStep(3);

      // step 3: create request + close
      const t = currentTier();
      const payload = {
        category: state.category || state.proTitle || null,
        proTitle: state.proTitle || null,
        address: state.address || null,

        tier: t ? { key: t.key, name: t.name, hourly: t.hr, eta: t.eta } : null,
        startHours: state.hours,
        totalUpfront: totalUpfront(),

        // pro context only
        jobType: state.jobType,
        symptom: state.symptom,
        property: state.property,
        note: (state.note || "").trim(),

        createdAt: new Date().toISOString(),
      };

      await onCreateRequest?.(payload);
      close();
    });

    // ---------- OPEN ----------
    function open({ category, proTitle = "", address = "", promoText = "" } = {}) {
      state.category = category || state.category || null;
      state.proTitle = proTitle || "";
      state.address = address || "";
      if (promoText) state.promoText = promoText;

      // defaults per open
      state.step = 1;
      state.snap = "collapsed";
      state.tierKey = "std";

      state.jobType = null;
      state.symptom = null;
      state.property = null;
      state.note = "";
      state.hours = 1;

      // Tell your map logic to filter/update for this category/proTitle
      onCategoryChange?.(state.category || state.proTitle);

      // reset scroll
      body1.scrollTop = 0;
      lastTop = 0;

      // show overlay
      showOverlay(true);
      setSnap("collapsed");
      goStep(1);
      render();
    }

    // start closed
    showOverlay(false);

    return { open, close };
  }

  // --------- styles injection ----------
  function injectStylesOnce() {
    if (document.getElementById("hpBookingFlowSheetStyles")) return;

    const css = `
      .hp-bfs-lock{ overflow:hidden !important; height:100% !important; }
      .hp-bfs-root{ position:relative; z-index:99990; }

      .hp-bfs-scrim{
        position:fixed; inset:0;
        background: rgba(2,6,23,.28);
        opacity:0; pointer-events:none;
        transition: opacity .18s ease;
        z-index: 99990;
      }
      .hp-bfs-scrim.show{ opacity:1; pointer-events:auto; }

      .hp-bfs-shell{
        position:fixed; inset:0;
        z-index: 99991;
        pointer-events:none;
      }

      .hp-bfs-sheet{
        position:absolute;
        left:0; right:0; bottom:0;
        height: 92vh;
        max-height: 92vh;
        background:#fff;
        border-top-left-radius: 26px;
        border-top-right-radius: 26px;
        box-shadow: 0 -18px 40px rgba(2,6,23,.28);
        transform: translateY(var(--bfsY, 62vh));
        transition: transform .22s cubic-bezier(.2,.8,.2,1);
        pointer-events:auto;
        display:flex;
        flex-direction:column;
        overflow:hidden;
      }


      /* Hide completely unless opened */
.hp-bfs-sheet:not(.open){
  transform: translateY(110vh) !important;
  pointer-events: none !important;
}
.hp-bfs-sheet.open{
  transform: translateY(var(--bfsY, 62vh)) !important;
  pointer-events: auto !important;
}

      .hp-bfs-handle{
        height: 22px;
        display:grid;
        place-items:center;
        flex: 0 0 auto;
      }
      .hp-bfs-handle::before{
        content:"";
        width: 46px;
        height: 5px;
        border-radius: 999px;
        background: #e5e7eb;
      }

      .hp-bfs-head{
        padding: 10px 16px 12px;
        border-bottom: 1px solid #eef2f7;
        flex: 0 0 auto;
      }
      .hp-bfs-title{
        display:flex; align-items:flex-start; justify-content:space-between; gap:12px;
      }
      .hp-bfs-title h3{ margin:0; font-size:18px; font-weight:900; color:#0f172a; letter-spacing:-.01em; }
      .hp-bfs-title p{ margin:3px 0 0; font-size:12px; color:#64748b; font-weight:800; }

      .hp-bfs-close{
        width:40px; height:40px;
        border-radius: 999px;
        border: 1px solid #e5e7eb;
        background:#fff;
        display:grid; place-items:center;
        cursor:pointer;
        font-weight:900;
      }

      .hp-bfs-stepwrap{
        position:relative;
        flex: 1 1 auto;
        overflow:hidden;
      }
      .hp-bfs-step{
        position:absolute; inset:0;
        background:#fff;
        transform: translateX(105%);
        transition: transform .22s cubic-bezier(.2,.8,.2,1);
        display:flex; flex-direction:column;
      }
      .hp-bfs-step.active{ transform: translateX(0); }
      .hp-bfs-step.prev{ transform: translateX(-105%); }

      .hp-bfs-body{
        flex: 1 1 auto;
        overflow:auto;
        padding: 12px 14px 110px;
        -webkit-overflow-scrolling: touch;
      }

      .hp-bfs-bar{
        position:absolute;
        left:0; right:0; bottom:0;
        padding: 12px 14px calc(12px + env(safe-area-inset-bottom,0px));
        border-top: 1px solid #eef2f7;
        background: rgba(255,255,255,.92);
        backdrop-filter: blur(10px);
      }
      .hp-bfs-primary{
        width:100%;
        height: 54px;
        border-radius: 16px;
        border: 0;
        background: #6d28d9;
        color:#fff;
        font-weight: 950;
        font-size: 16px;
        cursor:pointer;
      }
      .hp-bfs-primary:disabled{
        opacity:.55;
        cursor:not-allowed;
      }

      .hp-bfs-promo{
        display:flex; align-items:center; gap:10px;
        padding:10px 12px;
        border-radius:16px;
        border:1px solid rgba(15,23,42,.08);
        background:rgba(255,255,255,.92);
        box-shadow: 0 10px 18px rgba(2,6,23,.05);
      }
      .hp-bfs-dot{
        width:10px;height:10px;border-radius:999px;
        background:#10b981;
        box-shadow:0 6px 14px rgba(16,185,129,.25);
      }
      .hp-bfs-promoText{
        font-weight:900; color:#0f172a;
      }

      .hp-tier{
        width:100%;
        border:1px solid #eef2f7;
        border-radius: 18px;
        padding: 12px;
        display:flex;
        align-items:center;
        justify-content:space-between;
        gap:10px;
        margin-bottom: 10px;
        box-shadow: 0 10px 20px rgba(2,6,23,.06);
        background:#fff;
        cursor:pointer;
        text-align:left;
      }
      .hp-tier.active{
        border-color: rgba(109,40,217,.35);
        box-shadow: 0 0 0 3px rgba(109,40,217,.16), 0 12px 26px rgba(2,6,23,.08);
      }
      .hp-tier-left{
        display:flex; align-items:center; gap:10px;
        min-width:0;
      }
      .hp-tier-ico{
        width:42px;height:42px;border-radius:14px;
        background: #f1f5f9;
        display:grid;place-items:center;
        font-weight:900;
        flex:0 0 auto;
      }
      .hp-tier-name{
        font-weight:950; color:#0f172a;
        white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
      }
      .hp-tier-sub{
        font-size:12px; font-weight:800; color:#64748b; margin-top:2px;
        white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
        max-width: 52vw;
      }
      .hp-tier-right{ text-align:right; flex:0 0 auto; }
      .hp-tier-price{ font-weight:950; color:#0f172a; }
      .hp-tier-eta{ font-size:12px; font-weight:800; color:#64748b; }

      /* COLLAPSED MODE: show only selected tier */
      .hp-bfs-collapsed .hp-tier{ display:none; }
      .hp-bfs-collapsed .hp-tier.active{ display:flex; }

      .hp-bfs-block{
        background:#fff;
        border:1px solid rgba(15,23,42,.10);
        border-radius:18px;
        padding:12px;
        box-shadow:0 8px 16px rgba(2,6,23,.05);
      }
      .hp-bfs-label{
        font-size:12px;
        font-weight:950;
        color:rgba(100,116,139,.95);
        margin:0 0 8px;
      }
      .hp-bfs-chips{
        display:flex;
        flex-wrap:wrap;
        gap:8px;
      }
      .hp-bfs-chip{
        border-radius:999px;
        padding:10px 12px;
        border:1px solid rgba(15,23,42,.12);
        background:#fff;
        cursor:pointer;
        user-select:none;
        font-weight:950;
        font-size:12px;
        box-shadow:0 10px 18px rgba(2,6,23,.04);
      }
      .hp-bfs-chip.active{
        border-color: rgba(124,58,237,.30);
        outline:2px solid rgba(124,58,237,.22);
        box-shadow:0 10px 16px rgba(124,58,237,.10);
      }

      .hp-bfs-textarea{
        width:100%;
        min-height:72px;
        resize:none;
        border-radius:14px;
        border:1px solid rgba(15,23,42,.12);
        padding:10px 12px;
        font-weight:800;
        font-size:13px;
        outline:none;
      }

      .hp-bfs-hours{
        display:flex;
        gap:8px;
        flex-wrap:wrap;
        justify-content:flex-end;
      }
      .hp-bfs-hourBtn{
        border-radius:14px;
        padding:10px 12px;
        min-width:64px;
        text-align:center;
        border:1px solid rgba(15,23,42,.12);
        background:#fff;
        cursor:pointer;
        user-select:none;
        font-weight:950;
        font-size:13px;
        box-shadow:0 10px 18px rgba(2,6,23,.04);
      }
      .hp-bfs-hourBtn.active{
        border-color: rgba(124,58,237,.30);
        outline:2px solid rgba(124,58,237,.22);
        box-shadow:0 10px 16px rgba(124,58,237,.10);
      }

      .hp-bfs-sumRow{
        display:flex;
        align-items:center;
        justify-content:space-between;
        gap:10px;
        font-weight:950;
        font-size:13px;
      }
      .hp-bfs-sumRow small{
        font-weight:950;
        color:#64748b;
        min-width:110px;
      }
      .hp-bfs-sumRow span{
        text-align:right;
        white-space:nowrap;
        overflow:hidden;
        text-overflow:ellipsis;
        max-width:56%;
      }

      .hp-bfs-totalRow{
        padding-top:12px;
        border-top:1px solid rgba(15,23,42,.10);
        display:flex;
        justify-content:space-between;
        font-weight:950;
        font-size:15px;
      }
      .hp-bfs-totalRow small{
        font-weight:950;
        color:#64748b;
      }

      .hp-bfs-proView{
        white-space:pre-line;
        font-weight:900;
        font-size:13px;
        line-height:1.35;
        color:rgba(15,23,42,.92);
      }
    `;

    const style = document.createElement("style");
    style.id = "hpBookingFlowSheetStyles";
    style.textContent = css;
    document.head.appendChild(style);
  }

  // expose
  window.initBookingFlowSheet = initBookingFlowSheet;
})();
