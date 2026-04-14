// /widgets/tosSheet.js
// Tabbed Policies step (Firestore HTML) — scroll-to-unlock BOTH docs
// ✅ Uses sheet.finish() (keeps overlay mounted)
// ✅ Floating chevron back returns { ok:false, reason:"back" }

import { openSheet } from "./uiSheet.js";

export async function openTosSheet({
  tosHtml = "",
  privacyHtml = "",
  tosTitle = "Terms of Service",
  privacyTitle = "Privacy Policy",
  direction = "forward",
} = {}) {
  const html = `
    <div class="hpPOL">
      <style>
        :root{
          --hp: var(--hp, #10b981);
          --ink: var(--ink, #0b1220);
          --muted: var(--muted, #64748b);
          --line: var(--line, rgba(15,23,42,.12));
          --shadow: var(--shadow, 0 18px 55px rgba(2,6,23,.10));
          --r: var(--r, 18px);
        }

        .hpPOL{
  /* ✅ push the whole view down (since showTop:false removes the header) */
  padding: 88px 18px 28px;
  display:flex;
  justify-content:center;
}

.hpPOL_shell{
  width: min(860px, 100%);
  padding-top: 0; /* ✅ don't double-stack top spacing */
}

@media (max-width: 560px){
  .hpPOL{ padding-top: 76px; } /* slightly less on phones */
}


        /* ✅ Floating chevron only (no box), overlaps title */
        .hpPOL_back{
          position: fixed;
          top: max(14px, env(safe-area-inset-top));
          left: max(16px, calc(50% - 430px)); /* 860/2 = 430 */

          z-index: 9999;
          width: 44px;
          height: 44px;
          display: grid;
          place-items: center;

          background: transparent;
          border: 0;
          box-shadow: none;

          color: var(--ink);
          cursor: pointer;
          user-select: none;

          transition: transform .12s ease, opacity .12s ease;
        }
        .hpPOL_back:hover{ opacity: .85; }
        .hpPOL_back:active{ transform: scale(.96); }
        .hpPOL_back:focus{
          outline: 2px solid rgba(14,165,233,.55);
          outline-offset: 4px;
          border-radius: 10px;
        }
        .hpPOL_back .chev{
          font-size: 30px;
          font-weight: 900;
          line-height: 1;
          transform: translateX(-1px);
        }
        @media (max-width: 560px){
          .hpPOL_back{ top: 14px; left: 12px; }
        }

        .hpPOL_head{ margin: 0 0 16px; }

        .hpPOL_title{
          margin: 12px 0 0;
          font-size: clamp(30px, 3.3vw, 40px);
          letter-spacing: -0.03em;
          line-height: 1.05;
          color: var(--ink);
          font-weight: 950;
        }
        .hpPOL_sub{
          margin: 10px 0 0;
          color: var(--muted);
          font-size: 15px;
          line-height: 1.55;
          max-width: 66ch;
        }

        .hpPOL_card{
          border-radius: var(--r);
          border: 1px solid var(--line);
          background:
            radial-gradient(900px 420px at 10% 18%, rgba(16,185,129,.10), transparent 55%),
            radial-gradient(800px 360px at 92% 16%, rgba(99,102,241,.08), transparent 58%),
            linear-gradient(180deg, rgba(255,255,255,.92) 0%, rgba(246,247,251,.72) 100%);
          box-shadow: var(--shadow);
          padding: 12px;
          position: relative;
          overflow: hidden;
        }
        .hpPOL_card::before{
          content:"";
          position:absolute; inset:-2px;
          pointer-events:none;
          background:
            radial-gradient(520px 280px at 30% 0%, rgba(16,185,129,.10), transparent 60%),
            radial-gradient(520px 280px at 80% 10%, rgba(99,102,241,.08), transparent 62%);
          opacity:.9;
        }
        .hpPOL_inner{ position:relative; }

        .hpPOL_tabs{
          display:flex; gap:10px; padding: 6px 6px 10px;
          flex-wrap: wrap;
        }
        .hpPOL_tab{
          appearance:none;
          border: 1px solid var(--line);
          background: rgba(255,255,255,.90);
          color: rgba(11,18,32,.85);
          font-weight: 950;
          font-size: 13px;
          padding: 10px 14px;
          border-radius: 999px;
          cursor: pointer;
          transition: transform .06s ease, filter .15s ease, border-color .15s ease;
        }
        .hpPOL_tab:hover{ filter: brightness(1.02); border-color: rgba(16,185,129,.30); }
        .hpPOL_tab:active{ transform: translateY(1px); }
        .hpPOL_tab.active{
          background: #111827;
          color:#fff;
          border-color: rgba(17,24,39,.25);
        }

        .hpPOL_panel{
          display:none;
          border-radius: 16px;
          border: 1px solid var(--line);
          background: rgba(255,255,255,.92);
          box-shadow: 0 14px 30px rgba(2,6,23,.06);
          overflow:hidden;
        }
        .hpPOL_panel.active{ display:block; }

        .hpPOL_scroll{
          max-height: min(56vh, 560px);
          overflow:auto;
          padding: 16px 16px 18px;
          color: rgba(11,18,32,.88);
          line-height: 1.65;
          font-size: 14px;
        }

        /* policy HTML defaults */
        .hpPOL_scroll h1,.hpPOL_scroll h2,.hpPOL_scroll h3{
          margin: 12px 0 8px;
          line-height: 1.2;
          color: rgba(11,18,32,.92);
        }
        .hpPOL_scroll p{ margin: 8px 0; }
        .hpPOL_scroll ul{ padding-left: 18px; }
        .hpPOL_scroll a{ color: #0f766e; font-weight: 900; }

        .hpPOL_footer{
          display:flex; gap: 10px;
          padding: 10px 6px 6px;
          align-items:center; justify-content:space-between;
          flex-wrap: wrap;
        }
        .hpPOL_hint{
          font-size: 12px;
          color: rgba(100,116,139,.95);
          line-height: 1.35;
          flex: 1 1 320px;
        }
        .hpPOL_hint strong{ color: rgba(11,18,32,.85); }

        .hpPOL_btns{ display:flex; gap: 10px; flex: 0 0 auto; }
        .hpPOL_btn{
          height: 52px;
          padding: 0 18px;
          border-radius: 999px;
          font-weight: 950;
          font-size: 14px;
          cursor: pointer;
          border: none;
          background: #111827;
          color: #fff;
          transition: transform .06s ease, filter .15s ease, opacity .15s ease;
        }
        .hpPOL_btn:hover{ filter: brightness(1.02); }
        .hpPOL_btn:active{ transform: translateY(1px); }
        .hpPOL_btn:disabled{ opacity: .45; cursor: not-allowed; }

        @keyframes hpPOLshake{
          0%,100%{ transform: translateX(0); }
          20%{ transform: translateX(-6px); }
          40%{ transform: translateX(6px); }
          60%{ transform: translateX(-4px); }
          80%{ transform: translateX(4px); }
        }
        .hpPOL_card.shake{ animation: hpPOLshake .28s ease; }

        .hpPOL_error{
          margin: 8px 6px 0;
          padding: 10px 12px;
          border-radius: 14px;
          border: 1px solid rgba(239,68,68,.18);
          background: rgba(239,68,68,.06);
          color: rgba(153,27,27,.92);
          font-size: 13px;
          display:none;
        }
        .hpPOL_error.show{ display:block; }
      </style>

      <div class="hpPOL_shell">
        <div class="hpPOL_head">
          <h2 class="hpPOL_title">Terms & Privacy</h2>
          <p class="hpPOL_sub">Scroll to the bottom of <strong>both</strong> documents to unlock “Agree & Continue”.</p>
        </div>

        <div class="hpPOL_card" id="hpPOLCard">
          <div class="hpPOL_inner">
            <div class="hpPOL_tabs">
              <button type="button" class="hpPOL_tab active" data-tab="tos">${escapeHtml(tosTitle)}</button>
              <button type="button" class="hpPOL_tab" data-tab="privacy">${escapeHtml(privacyTitle)}</button>
            </div>

            <div class="hpPOL_panel active" data-panel="tos">
              <div id="hpTosScroll" class="hpPOL_scroll" tabindex="0" aria-label="${escapeHtml(tosTitle)}">
                <div id="hpTosContent"></div>
              </div>
            </div>

            <div class="hpPOL_panel" data-panel="privacy">
              <div id="hpPrivacyScroll" class="hpPOL_scroll" tabindex="0" aria-label="${escapeHtml(privacyTitle)}">
                <div id="hpPrivacyContent"></div>
              </div>
            </div>

            <div id="hpPOLerr" class="hpPOL_error">Scroll to the bottom of both documents to continue.</div>

            <div class="hpPOL_footer">
              <div id="hpPOLhint" class="hpPOL_hint">
                Scroll to the bottom of <strong>Terms</strong> and <strong>Privacy</strong>.
              </div>

              <div class="hpPOL_btns">
                <button id="hpAgree" class="hpPOL_btn" type="button" disabled>
                  Agree & Continue →
                </button>
              </div>
            </div>
          </div>
        </div>

      </div>
    </div>
  `;

  const sheet = openSheet({
  title: "",              // ✅ no title (no header text)
  html,
  canClose: false,        // ✅ no X
  fullscreen: true,
  closeOnBackdrop: false,
  showTop: false,         // ✅ removes the green header area completely
  direction,
});

// ✅ Mount chevron on overlay (NOT inside transformed sheet)
const overlay = document.querySelector(".hpSheetOverlay");
if (overlay) {
  overlay.querySelector("#hpPOLBack")?.remove();

  const btn = document.createElement("button");
  btn.type = "button";
  btn.id = "hpPOLBack";
  btn.className = "hpPOL_back";
  btn.setAttribute("aria-label", "Back");
  btn.innerHTML = `<span class="chev" aria-hidden="true">‹</span>`;

  overlay.appendChild(btn);
}

  return await new Promise((resolve) => {
  const tabs = Array.from(sheet.el.querySelectorAll(".hpPOL_tab"));
  const panels = Array.from(sheet.el.querySelectorAll(".hpPOL_panel"));

  const tosScrollEl = sheet.el.querySelector("#hpTosScroll");
  const privScrollEl = sheet.el.querySelector("#hpPrivacyScroll");
  const tosContentEl = sheet.el.querySelector("#hpTosContent");
  const privContentEl = sheet.el.querySelector("#hpPrivacyContent");

  const hintEl = sheet.el.querySelector("#hpPOLhint");
  const errEl = sheet.el.querySelector("#hpPOLerr");
  const card = sheet.el.querySelector("#hpPOLCard");
  const btnAgree = sheet.el.querySelector("#hpAgree");

  const backBtn = document.querySelector(".hpSheetOverlay #hpPOLBack");
  if (backBtn) backBtn.style.pointerEvents = "auto";

  // ✅ safety: if somehow multiple were added, keep only one
document.querySelectorAll(".hpSheetOverlay #hpPOLBack").forEach((b, i) => {
  if (i > 0) b.remove();
});


  if (!tosScrollEl || !privScrollEl || !btnAgree || !backBtn || !tosContentEl || !privContentEl) {
    resolve({ ok: false, reason: "missing_dom" });
    return;
  }

  // ✅ Reset overlay scroller + doc scrollers
  const root = sheet.el.querySelector(".hpSheetBody");
  if (root) root.scrollTop = 0;
  tosScrollEl.scrollTop = 0;
  privScrollEl.scrollTop = 0;

  const flags = { tos: false, privacy: false };
  const atBottom = (el) => (el.scrollTop + el.clientHeight >= el.scrollHeight - 6);

  const shake = () => {
    if (!card) return;
    card.classList.remove("shake");
    void card.offsetWidth;
    card.classList.add("shake");
    setTimeout(() => card.classList.remove("shake"), 320);
  };

  const updateUI = () => {
    const ok = flags.tos && flags.privacy;
    btnAgree.disabled = !ok;
    if (errEl) errEl.classList.remove("show");

    if (!hintEl) return;
    if (ok) {
      hintEl.innerHTML = `✅ All set. You can continue.`;
      return;
    }
    const left = [];
    if (!flags.tos) left.push("Terms");
    if (!flags.privacy) left.push("Privacy");
    hintEl.innerHTML = `Scroll to the bottom of <strong>${left.join(" and ")}</strong> to continue.`;
  };

  const setTab = (key) => {
    tabs.forEach((b) => b.classList.toggle("active", b.dataset.tab === key));
    panels.forEach((p) => p.classList.toggle("active", p.dataset.panel === key));
    if (key === "tos") tosScrollEl.focus();
    else privScrollEl.focus();
  };

  // Render Firestore HTML
  tosContentEl.innerHTML = String(tosHtml || "").trim() || `<p>Terms of Service unavailable.</p>`;
  privContentEl.innerHTML = String(privacyHtml || "").trim() || `<p>Privacy Policy unavailable.</p>`;

  // ✅ reset doc scrollers AFTER content is injected (most important)
  tosScrollEl.scrollTop = 0;
  privScrollEl.scrollTop = 0;
  requestAnimationFrame(() => {
    tosScrollEl.scrollTop = 0;
    privScrollEl.scrollTop = 0;
  });

  const onScrollTos = () => {
    if (!flags.tos && atBottom(tosScrollEl)) {
      flags.tos = true;
      updateUI();
    }
  };

  const onScrollPriv = () => {
    if (!flags.privacy && atBottom(privScrollEl)) {
      flags.privacy = true;
      updateUI();
    }
  };

  tosScrollEl.addEventListener("scroll", onScrollTos);
  privScrollEl.addEventListener("scroll", onScrollPriv);

  const tabHandlers = [];
  tabs.forEach((b) => {
    const fn = () => setTab(b.dataset.tab);
    tabHandlers.push([b, fn]);
    b.addEventListener("click", fn);
  });

  const cleanup = () => {
  tosScrollEl.removeEventListener("scroll", onScrollTos);
  privScrollEl.removeEventListener("scroll", onScrollPriv);
  tabHandlers.forEach(([el, fn]) => el.removeEventListener("click", fn));
  btnAgree.removeEventListener("click", onAgree);
  backBtn.removeEventListener("click", onBack);

  // ✅ remove from overlay even if sheet content already swapped
  document.querySelector(".hpSheetOverlay #hpPOLBack")?.remove();
};


  const done = (payload) => {
    cleanup();
    resolve(payload);
  };

  const onAgree = () => {
    if (btnAgree.disabled) {
      if (errEl) errEl.classList.add("show");
      shake();
      if (!flags.tos) setTab("tos");
      else if (!flags.privacy) setTab("privacy");
      return;
    }
    sheet.finish({ ok: true });
    done({ ok: true });
  };

  const onBack = () => {
    sheet.finish({ ok: false, reason: "back" });
    done({ ok: false, reason: "back" });
  };

  btnAgree.addEventListener("click", onAgree);
  backBtn.addEventListener("click", onBack);

  // If anything calls sheet.close(), resolve ok:false too
  const origClose = sheet.close.bind(sheet);
  sheet.close = (payload = { ok: false }) => {
    try {
      origClose(payload);
    } finally {
      done({ ok: false, ...payload });
    }
  };

  // Init
  updateUI();
  setTab("tos");
  onScrollTos();
  onScrollPriv();
});
}

function escapeHtml(str) {
  return String(str || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
