// /widgets/uiSheet.js
// Fullscreen-first sheet overlay (covers entire signup.html)
// - Keeps ONE overlay mounted across steps (no flash of base signup page)
// - openSheet() swaps content with horizontal glide animation if already open
// - api.finish(payload) resolves without closing (use for Next buttons)
// - api.close(payload) closes + destroys (use for cancel/backdrop/X)
// - direction: "forward" (right -> left) | "back" (left -> right)
// - ✅ showTop: false removes the green header entirely

let active = null;

export function openSheet({
  title = "",
  html = "",
  canClose = true,
  fullscreen = true,
  closeOnBackdrop = true,

  // ✅ NEW: hide the green header/top area completely
  // If omitted, top auto-hides when title=="" and canClose==false
  showTop = true,

  // ✅ NEW: swap direction when reusing overlay
  // "forward" = new slides in from right, old slides left
  // "back"    = new slides in from left,  old slides right
  direction = "forward",
} = {}) {
  ensureStyles();

  // Auto-hide top if there's no title and no close button (even if showTop not passed)
  const hasTop = !!showTop && (String(title || "").trim().length > 0 || !!canClose);

  // If we already have a mounted sheet, swap content (no destroy)
  if (active && active.el && document.body.contains(active.el)) {
  // ✅ NEW: each step needs a fresh Promise
  if (typeof active._resetResult === "function") active._resetResult();

  active.setCanClose({ canClose, closeOnBackdrop });
  active.setFullscreen(fullscreen);
  active.setTop({ hasTop, title });
  active.swap({ title, html, direction });
  active.open();
  return active;
}


  // Otherwise mount once
  const overlay = document.createElement("div");
  overlay.className = "hpSheetOverlay";

  overlay.innerHTML = `
    <div class="hpSheet ${fullscreen ? "isFull" : ""} ${hasTop ? "" : "noTop"}" role="dialog" aria-modal="true">
      ${fullscreen ? "" : `<div class="hpSheetGrab"></div>`}

      ${
        hasTop
          ? `
        <div class="hpSheetTop">
          <div class="hpSheetTitle">${escapeHtml(title)}</div>
          ${
            canClose
              ? `<button class="hpSheetX" type="button" aria-label="Close">✕</button>`
              : ``
          }
        </div>
      `
          : ``
      }

      <div class="hpSheetBody">
        <div class="hpSheetInner hpSwap isIn">
          ${html}
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  const sheet = overlay.querySelector(".hpSheet");
  const bodyEl = overlay.querySelector(".hpSheetBody");

  // May not exist when hasTop=false
  let topEl = overlay.querySelector(".hpSheetTop");
  let titleEl = overlay.querySelector(".hpSheetTitle");
  let xBtn = overlay.querySelector(".hpSheetX");

  // lock scroll behind
  const prevHtmlOverflow = document.documentElement.style.overflow;
  const prevBodyOverflow = document.body.style.overflow;
  document.documentElement.style.overflow = "hidden";
  document.body.style.overflow = "hidden";

  let resolve = null;

function makeResultPromise() {
  return new Promise((r) => (resolve = r));
}

let result = makeResultPromise();


  let state = {
    canClose: !!canClose,
    closeOnBackdrop: !!closeOnBackdrop,
    fullscreen: !!fullscreen,
    hasTop: !!hasTop,
  };

  const SWAP_MS = 180;

  const api = {
    el: overlay,
    get result() { return result; },

   _resetResult() {
  result = makeResultPromise(); // ✅ new promise + new resolve
},




    // ✅ Resolve WITHOUT closing overlay (use for Next buttons)
    // Optional exit animation (rarely needed; usually you just open the next step)
    finish(payload = { ok: true }, { exit = false, direction = "forward" } = {}) {
  const r = resolve; // ✅ capture resolver for THIS step's promise
  if (typeof r !== "function") return;

  if (!exit) {
    r(payload);
    return;
  }

  api.exit({ direction, ms: SWAP_MS }, () => r(payload));
},

close(payload = { ok: false }, { exit = false, direction = "forward" } = {}) {
  const r = resolve; // ✅ capture resolver for THIS step's promise
  if (typeof r !== "function") return;

  if (exit) {
    api.exit({ direction, ms: SWAP_MS }, () => {
      overlay.classList.remove("isOpen");
      sheet.classList.remove("isOpen");
      setTimeout(() => {
        api.destroy();
        r(payload);
      }, SWAP_MS);
    });
    return;
  }

  overlay.classList.remove("isOpen");
  sheet.classList.remove("isOpen");
  setTimeout(() => {
    api.destroy();
    r(payload);
  }, SWAP_MS);
},


    destroy() {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      overlay.remove();
      active = null;
    },

    open() {
      requestAnimationFrame(() => {
        overlay.classList.add("isOpen");
        sheet.classList.add("isOpen");
      });
    },

    setFullscreen(fullscreenFlag) {
      state.fullscreen = !!fullscreenFlag;
      sheet.classList.toggle("isFull", state.fullscreen);
    },

    setCanClose({ canClose: cc, closeOnBackdrop: cob } = {}) {
      if (typeof cc === "boolean") state.canClose = cc;
      if (typeof cob === "boolean") state.closeOnBackdrop = cob;

      // If top exists, reflect X button visibility
      if (xBtn) xBtn.style.display = state.canClose ? "" : "none";
    },

    // ✅ Create / remove top header on the fly
    setTop({ hasTop: nextHasTop, title: nextTitle = "" } = {}) {
      const shouldHaveTop = !!nextHasTop && (String(nextTitle || "").trim().length > 0 || !!state.canClose);

      state.hasTop = shouldHaveTop;
      sheet.classList.toggle("noTop", !state.hasTop);

      // If we should NOT have top, remove it if present
      if (!state.hasTop) {
        if (topEl) {
          try {
            topEl.remove();
          } catch (_) {}
        }
        topEl = null;
        titleEl = null;
        xBtn = null;
        return;
      }

      // If we should have top and it doesn't exist, create it
      if (!topEl) {
        const newTop = document.createElement("div");
        newTop.className = "hpSheetTop";
        newTop.innerHTML = `
          <div class="hpSheetTitle"></div>
          ${
            state.canClose
              ? `<button class="hpSheetX" type="button" aria-label="Close">✕</button>`
              : ``
          }
        `;
        sheet.insertBefore(newTop, bodyEl);

        topEl = newTop;
        titleEl = newTop.querySelector(".hpSheetTitle");
        xBtn = newTop.querySelector(".hpSheetX");

        if (xBtn) {
          xBtn.onclick = () => {
            if (!state.canClose) return;
            api.close({ ok: false, reason: "close" });
          };
        }
      }

      // Update title + X visibility
      if (titleEl) titleEl.innerHTML = escapeHtml(nextTitle || "");
      if (xBtn) xBtn.style.display = state.canClose ? "" : "none";
    },

    // ✅ Exit animation for current inner (used by finish/close optional exit)
    exit({ direction = "forward", ms = SWAP_MS } = {}, cb) {
      const inner = bodyEl.querySelector(".hpSheetInner.hpSwap");
      if (!inner) return cb?.();

      inner.classList.remove(
        "hpSwapFwdIn",
        "hpSwapFwdOut",
        "hpSwapBackIn",
        "hpSwapBackOut"
      );
      inner.classList.add(direction === "back" ? "hpSwapBackOut" : "hpSwapFwdOut");

      setTimeout(() => cb?.(), ms);
    },

    // ✅ Animated swap (new in + old out)
    swap({ title: nextTitle, html: nextHtml, direction = "forward" } = {}) {
  // Update title if top exists
  if (titleEl) titleEl.innerHTML = escapeHtml(nextTitle || "");

  // ✅ Always reset the overlay scroller when swapping steps
  bodyEl.scrollTop = 0;
  requestAnimationFrame(() => { bodyEl.scrollTop = 0; });

  const oldInner = bodyEl.querySelector(".hpSheetInner");
  const next = document.createElement("div");
  next.className = "hpSheetInner hpSwap";
  next.innerHTML = nextHtml || "";

      // Start next offscreen based on direction
      next.classList.add(direction === "back" ? "hpSwapBackIn" : "hpSwapFwdIn");

      // If no oldInner, just mount
      if (!oldInner) {
        bodyEl.innerHTML = "";
        bodyEl.appendChild(next);
        void next.offsetHeight; // reflow
        next.classList.remove("hpSwapBackIn", "hpSwapFwdIn");
        next.classList.add("isIn");
        return;
      }

      oldInner.classList.add("hpSwap");

      // Kick old out
      oldInner.classList.remove(
        "hpSwapFwdIn",
        "hpSwapBackIn",
        "hpSwapFwdOut",
        "hpSwapBackOut",
        "isIn"
      );
      oldInner.classList.add(direction === "back" ? "hpSwapBackOut" : "hpSwapFwdOut");

      bodyEl.appendChild(next);

      // Force reflow so transitions apply
      void next.offsetHeight;

      // Bring next in
      next.classList.remove("hpSwapBackIn", "hpSwapFwdIn");
      next.classList.add("isIn");

      // Cleanup old after transition
      setTimeout(() => {
        try {
          oldInner.remove();
        } catch (_) {}
      }, SWAP_MS);
    },
  };

  // Backdrop click
  overlay.addEventListener("click", (e) => {
    if (!state.canClose) return;
    if (!state.closeOnBackdrop) return;
    if (e.target === overlay) api.close({ ok: false, reason: "dismiss" });
  });

  // X button (if exists at mount time)
  if (xBtn) {
    xBtn.onclick = () => {
      if (!state.canClose) return;
      api.close({ ok: false, reason: "close" });
    };
  }

  // Escape
  const onKey = (e) => {
    if (!state.canClose) return;
    if (e.key === "Escape") api.close({ ok: false, reason: "escape" });
  };
  window.addEventListener("keydown", onKey);

  // open animation
  api.open();

  // clean key handler when destroyed
  const origDestroy = api.destroy.bind(api);
  api.destroy = () => {
    window.removeEventListener("keydown", onKey);
    origDestroy();
  };

  active = api;
  return api;
}

function ensureStyles() {
  if (document.getElementById("hpSheetStyles")) return;

  const s = document.createElement("style");
  s.id = "hpSheetStyles";
  s.textContent = `
    :root{
      --hpGreen:#00C853;
      --hpGreen2:#00B248;
      --hpGreenDark:#0B3D2E;
      --hpGreenHover:#00B84D;

      --hpText:#0b1220;
      --hpMuted:#52606d;
      --hpLine:rgba(15,23,42,.10);
      --hpCard:#ffffff;

      --hpRadius:16px;
      --hpRadiusSm:12px;
      --hpShadow:0 18px 48px rgba(2,6,23,.20);
    }

    .hpSheetOverlay{
      position:fixed; inset:0; z-index:999999;
      display:flex; justify-content:center; align-items:stretch;
      background:rgba(2, 6, 23, .42);
      opacity:0;
      transition:opacity .18s ease;
      padding:0;
      box-sizing:border-box;
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
    }
    .hpSheetOverlay.isOpen{ opacity:1; }

    .hpSheet{
      width:100%;
      height:100%;
      background:var(--hpCard);
      border-radius:0;
      border:0;
      box-shadow:none;
      transform:translateY(10px);
      transition:transform .18s ease;
      overflow:hidden;
      display:flex;
      flex-direction:column;
      box-sizing:border-box;
      font-family: Inter, system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif;
      color:var(--hpText);
    }
    .hpSheet.isOpen{ transform:translateY(0); }

    .hpSheet:not(.isFull){
      align-self:flex-end;
      height:auto;
      max-height:88vh;
      width:min(560px, 100%);
      border-radius:20px 20px 0 0;
      box-shadow:var(--hpShadow);
      border:1px solid rgba(255,255,255,.18);
      overflow:auto;
      padding:10px 14px 16px;
      transform:translateY(110%);
    }
    .hpSheet:not(.isFull).isOpen{ transform:translateY(0); }

    .hpSheetGrab{
      width:54px; height:6px; border-radius:99px;
      background:rgba(255,255,255,.45);
      margin:8px auto 10px;
      flex:0 0 auto;
    }

    /* ✅ Green top/header (optional; can be removed with showTop:false) */
    .hpSheetTop{
      display:flex; align-items:center; justify-content:space-between;
      gap:12px;
      padding:14px 16px;
      margin:0;
      background:linear-gradient(135deg, var(--hpGreen), var(--hpGreen2));
      color:#fff;
      flex:0 0 auto;
      border-bottom:1px solid rgba(255,255,255,.16);
    }

    .hpSheetTitle{
      font-weight:900;
      font-size:14px;
      letter-spacing:.2px;
      color:#fff;
      display:flex;
      align-items:center;
      gap:10px;
    }

    .hpSheetX{
      border:0;
      cursor:pointer;
      background:rgba(255,255,255,.16);
      color:#fff;
      border-radius:14px;
      width:42px;
      height:42px;
      font-weight:900;
      line-height:42px;
      text-align:center;
      transition:transform .08s ease, background .18s ease;
    }
    .hpSheetX:hover{ background:rgba(255,255,255,.22); }
    .hpSheetX:active{ transform:translateY(1px); }

    .hpSheetBody{
      padding:18px 16px 22px;
      overflow:auto;
      -webkit-overflow-scrolling: touch;
      flex:1 1 auto;
      background:
        radial-gradient(1200px 700px at 20% -10%, rgba(0,200,83,.10), transparent 55%),
        radial-gradient(900px 600px at 90% 0%, rgba(0,178,72,.08), transparent 55%),
        #ffffff;
      box-sizing:border-box;
    }

    /* ✅ When top/header is removed, give content a clean top inset */
    .hpSheet.noTop .hpSheetBody{
      padding-top: 22px;
    }

    .hpSheetInner{
      width:min(560px, 100%);
      margin:0 auto;
    }

    /* ==========================================================
       ✅ Horizontal glide swap animations (directional)
       - forward: next comes from right, old exits left
       - back:    next comes from left,  old exits right
       ========================================================== */

    .hpSwap{
      transition: transform .18s ease, opacity .18s ease;
      will-change: transform, opacity;
    }
    .hpSwap.isIn{
      opacity:1;
      transform: translateX(0);
    }

    /* Starting positions for next */
    .hpSwap.hpSwapFwdIn{
      opacity:0;
      transform: translateX(10px);
    }
    .hpSwap.hpSwapBackIn{
      opacity:0;
      transform: translateX(-10px);
    }

    /* Exit positions for old */
    .hpSwap.hpSwapFwdOut{
      opacity:0;
      transform: translateX(-10px);
      pointer-events:none;
    }
    .hpSwap.hpSwapBackOut{
      opacity:0;
      transform: translateX(10px);
      pointer-events:none;
    }

    @media (prefers-reduced-motion: reduce){
      .hpSheetOverlay,
      .hpSheet,
      .hpSwap{
        transition:none !important;
      }
    }
  `;
  document.head.appendChild(s);
}

function escapeHtml(s) {
  return String(s || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}