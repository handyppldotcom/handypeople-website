// /widgets/nameSheet.js
// Name step for post-verify onboarding (uses shared uiSheet.js)
// ✅ Keeps ONE overlay mounted across steps (uiSheet swap animations)
// ✅ Returns: { ok:true, firstName, lastName, name } or { ok:false }

import { openSheet } from "./uiSheet.js";

export async function openNameSheet(opts = {}) {
  const {
    title = "What’s your name?",
    // removed pro language
    subtitle = "This will be used for your account.",
    firstLabel = "First name",
    lastLabel = "Last name",
    cta = "Continue",
    prefillFirst = "",
    prefillLast = "",

    // still accepted (just not shown)
    stepText = "Step 1 of 3",

    // NEW: pass "back" when reopening this step from Email->Back
    direction = "forward",
  } = opts;

  const normalize = (s) =>
    String(s || "")
      .trim()
      .replace(/\s+/g, " ")
      .replace(/^\w/, (c) => c.toUpperCase());

  const html = `
    <div class="hpNS">
      <style>
        :root{
          --hp: var(--hp, #10b981);
          --ink: var(--ink, #0b1220);
          --muted: var(--muted, #64748b);
          --line: var(--line, rgba(15,23,42,.12));
          --soft: var(--soft, #f6f7fb);
          --shadow: var(--shadow, 0 18px 55px rgba(2,6,23,.10));
          --r: var(--r, 18px);
        }

        .hpNS{
          padding: 28px 18px 24px;
          display:flex;
          justify-content:center;
        }

        .hpNS_shell{
          width: min(720px, 100%);
          padding-top: 48px;
        }

        /* ✅ Floating chevron that overlaps the title like signup */
        .hpNS_back{
  position: fixed;
  top: 22px;
  left: max(18px, calc(50% - 360px)); /* 720px shell => 360 */
  z-index: 10050;
  width: 44px;
  height: 44px;
  display: grid;
  place-items: center;
  background: transparent;
  border: 0;
  box-shadow: none;
  font-size: 30px;
  font-weight: 900;
  line-height: 1;
  cursor: pointer;
}

@media (max-width: 640px){
  .hpNS_back{ top: 14px; left: 14px; }
}



        .hpNS_back:hover{ opacity: .85; }
        .hpNS_back:active{ transform: scale(.96); }

        .hpNS_back:focus{
          outline: 2px solid rgba(14,165,233,.55);
          outline-offset: 4px;
          border-radius: 10px;
        }

        .hpNS_back .chev{
          font-size: 30px;
          font-weight: 900;
          line-height: 1;
          transform: translateX(-1px);
        }

        .hpNS_head{ margin: 0 0 18px; }

        .hpNS_title{
          margin: 12px 0 0;
          font-size: clamp(30px, 3.3vw, 40px);
          letter-spacing: -0.03em;
          line-height: 1.05;
          color: var(--ink);
        }
        .hpNS_sub{
          margin: 10px 0 0;
          color: var(--muted);
          font-size: 15px;
          line-height: 1.55;
          max-width: 56ch;
        }

        /* panel */
        .hpNS_panel{
          border-radius: var(--r);
          border: 1px solid var(--line);
          background:
            radial-gradient(900px 420px at 10% 18%, rgba(16,185,129,.10), transparent 55%),
            radial-gradient(800px 360px at 92% 16%, rgba(99,102,241,.08), transparent 58%),
            linear-gradient(180deg, rgba(255,255,255,.92) 0%, rgba(246,247,251,.72) 100%);
          box-shadow: var(--shadow);
          padding: 16px;
          position: relative;
          overflow: hidden;
        }
        .hpNS_panel::before{
          content:"";
          position:absolute;
          inset:-2px;
          pointer-events:none;
          background:
            radial-gradient(520px 280px at 30% 0%, rgba(16,185,129,.10), transparent 60%),
            radial-gradient(520px 280px at 80% 10%, rgba(99,102,241,.08), transparent 62%);
          opacity:.9;
        }
        .hpNS_inner{ position:relative; padding: 6px; }

        .hpNS_grid{
          display:grid;
          grid-template-columns: 1fr 1fr;
          gap: 12px;
        }
        @media (max-width: 560px){ .hpNS_grid{ grid-template-columns: 1fr; } }

        .hpNS_field{ position:relative; }
        .hpNS_input{
          width: 100%;
          height: 52px;
          padding: 0 14px;
          border-radius: 14px;
          border: 1px solid var(--line);
          background: rgba(255,255,255,.96);
          outline: none;
          font-size: 15px;
          color: var(--ink);
          transition: box-shadow .15s ease, border-color .15s ease, transform .10s ease;
        }
        .hpNS_input:focus{
          border-color: rgba(16,185,129,.55);
          box-shadow: 0 0 0 4px rgba(16,185,129,.14);
        }

        .hpNS_label{
          position:absolute;
          left: 12px;
          top: 50%;
          transform: translateY(-50%);
          padding: 0 6px;
          border-radius: 999px;
          font-size: 13px;
          color: rgba(11,18,32,.64);
          background: transparent;
          pointer-events:none;
          transition: all .14s ease;
        }
        .hpNS_field.isFilled .hpNS_label,
        .hpNS_input:focus + .hpNS_label{
          top: -8px;
          transform: none;
          font-size: 11px;
          background: rgba(255,255,255,.92);
          border: 1px solid rgba(15,23,42,.08);
          color: rgba(11,18,32,.62);
        }

        .hpNS_error{
          margin-top: 10px;
          padding: 10px 12px;
          border-radius: 14px;
          border: 1px solid rgba(239,68,68,.18);
          background: rgba(239,68,68,.06);
          color: rgba(153,27,27,.92);
          font-size: 13px;
          display:none;
        }
        .hpNS_error.show{ display:block; }

        .hpNS_cta{ margin-top: 14px; display:flex; justify-content:flex-end; }
        .hpNS_btn{
          width: 100%;
          height: 52px;
          border: 0;
          border-radius: 999px;
          font-weight: 800;
          font-size: 15px;
          cursor: pointer;
          background: #111827;
          color: #fff;
          transition: transform .06s ease, filter .15s ease, opacity .15s ease;
          display:inline-flex;
          align-items:center;
          justify-content:center;
          gap: 10px;
          user-select:none;
        }
        .hpNS_btn:hover{ filter: brightness(1.02); }
        .hpNS_btn:active{ transform: translateY(1px); }
        .hpNS_btn:disabled{ opacity: .45; cursor: not-allowed; }
        .hpNS_btn .arrow{ transform: translateY(1px); opacity:.9; }

        @keyframes hpNSshake{
          0%,100%{ transform: translateX(0); }
          20%{ transform: translateX(-6px); }
          40%{ transform: translateX(6px); }
          60%{ transform: translateX(-4px); }
          80%{ transform: translateX(4px); }
        }
        .hpNS_panel.shake{ animation: hpNSshake .28s ease; }
      </style>

      <div class="hpNS_shell">
        <div class="hpNS_head">
          <h2 class="hpNS_title">${escapeHtml(title)}</h2>
          <p class="hpNS_sub">${escapeHtml(subtitle)}</p>
        </div>

        <div class="hpNS_panel" id="hpNSPanel">
          <div class="hpNS_inner">

            <div class="hpNS_grid">
              <div class="hpNS_field" id="hpFirstWrap">
                <input id="hpFirstName" class="hpNS_input" type="text" autocomplete="given-name" placeholder=" " />
                <div class="hpNS_label">${escapeHtml(firstLabel)}</div>
              </div>

              <div class="hpNS_field" id="hpLastWrap">
                <input id="hpLastName" class="hpNS_input" type="text" autocomplete="family-name" placeholder=" " />
                <div class="hpNS_label">${escapeHtml(lastLabel)}</div>
              </div>
            </div>

            <div class="hpNS_error" id="hpNSErr">Please enter both a first and last name.</div>

            <div class="hpNS_cta">
              <button id="hpNameContinue" class="hpNS_btn" type="button" disabled>
                ${escapeHtml(cta)} <span class="arrow">→</span>
              </button>
            </div>

          </div>
        </div>
      </div>
    </div>
  `;

  const sheet = openSheet({
  title: "",              // ✅ no title
  html,
  canClose: false,        // ✅ no X button
  fullscreen: true,
  closeOnBackdrop: false, // ✅ no tap-to-close
  showTop: false,         // ✅ removes the green header area completely
  direction,
});

// After openSheet(...) renders the overlay:
const overlay = document.querySelector(".hpSheetOverlay");
if (overlay) {
  overlay.querySelector("#hpNSBack")?.remove();

  const btn = document.createElement("button");
  btn.type = "button";
  btn.id = "hpNSBack";
  btn.className = "hpNS_back";
  btn.setAttribute("aria-label", "Back");
  btn.innerHTML = `<span class="chev" aria-hidden="true">‹</span>`;

  overlay.appendChild(btn);
}




  return await new Promise((resolve) => {
  const root = sheet.el.querySelector(".hpSheetBody");

  const panel = sheet.el.querySelector("#hpNSPanel");
  const firstEl = sheet.el.querySelector("#hpFirstName");
  const lastEl = sheet.el.querySelector("#hpLastName");
  const btnContinue = sheet.el.querySelector("#hpNameContinue");
  const err = sheet.el.querySelector("#hpNSErr");

  // ✅ ADD THIS HERE (NOT in cleanup)
  let isSubmitting = false;

  const firstWrap = sheet.el.querySelector("#hpFirstWrap");
  const lastWrap = sheet.el.querySelector("#hpLastWrap");

  const backBtn = document.querySelector(".hpSheetOverlay #hpNSBack");
  if (backBtn) backBtn.style.pointerEvents = "auto";





    if (!firstEl || !lastEl || !btnContinue) {
      resolve({ ok: false, reason: "missing_dom" });
      return;
    }

    // Prefill
    firstEl.value = prefillFirst || "";
    lastEl.value = prefillLast || "";

    const setFilled = () => {
      if (firstWrap) firstWrap.classList.toggle("isFilled", !!String(firstEl.value || "").trim());
      if (lastWrap) lastWrap.classList.toggle("isFilled", !!String(lastEl.value || "").trim());
    };

    const updateState = () => {
  setFilled();
  if (err) err.classList.remove("show");

  // ✅ don’t re-enable once we locked
  if (isSubmitting) return;

  const f = normalize(firstEl.value);
  const l = normalize(lastEl.value);
  btnContinue.disabled = !(f.length >= 1 && l.length >= 1);
};


    const shake = () => {
      if (!panel) return;
      panel.classList.remove("shake");
      void panel.offsetWidth;
      panel.classList.add("shake");
      setTimeout(() => panel.classList.remove("shake"), 320);
    };

    const cleanupListeners = () => {
  firstEl.removeEventListener("input", updateState);
  lastEl.removeEventListener("input", updateState);
  firstEl.removeEventListener("keydown", onFirstKey);
  lastEl.removeEventListener("keydown", onLastKey);
  btnContinue.removeEventListener("click", onContinue);
  backBtn?.removeEventListener("click", onBack);


  // ✅ remove overlay-mounted chevron when leaving this step
  document.querySelector(".hpSheetOverlay #hpNSBack")?.remove();
};


    const done = (payload) => {
      cleanupListeners();
      resolve(payload);
    };

    const onBack = () => {
  isSubmitting = false;
  btnContinue.style.pointerEvents = "auto";

  sheet.finish({ ok: false, reason: "back" });
  done({ ok: false, reason: "back" });
};





    const onFirstKey = (e) => {
      if (e.key === "Enter") lastEl.focus();
    };

    const onLastKey = (e) => {
  if (e.key === "Enter") {
    if (!btnContinue.disabled && !isSubmitting) {
      btnContinue.click();
    } else {
      if (err) err.classList.add("show");
      shake();
    }
  }
};


    const onContinue = () => {
  // ✅ HARD STOP if already pressed
  if (isSubmitting) return;
  isSubmitting = true;

  // ✅ Disable instantly (no delay, no await)
  btnContinue.disabled = true;
  btnContinue.style.pointerEvents = "none";

  const firstName = normalize(firstEl.value);
  const lastName = normalize(lastEl.value);
  const name = `${firstName} ${lastName}`.trim();

  if (!firstName || !lastName) {
    // ❌ Validation failed → unlock
    isSubmitting = false;
    btnContinue.disabled = false;
    btnContinue.style.pointerEvents = "auto";

    if (err) err.classList.add("show");
    shake();
    return;
  }

  // ✅ SUCCESS → finish only once
  sheet.finish({ ok: true, firstName, lastName, name });
  done({ ok: true, firstName, lastName, name });
};


    firstEl.addEventListener("input", updateState);
    lastEl.addEventListener("input", updateState);
    firstEl.addEventListener("keydown", onFirstKey);
    lastEl.addEventListener("keydown", onLastKey);
    btnContinue.addEventListener("click", onContinue);
    backBtn?.addEventListener("click", onBack);

    // close hook -> ok:false
    const origClose = sheet.close.bind(sheet);
    sheet.close = (payload = { ok: false }) => {
      try { origClose(payload); } finally { done({ ok: false, ...payload }); }
    };

    setTimeout(() => {
      firstEl.focus();
      updateState();
      if (root) root.scrollTop = 0;
    }, 0);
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
