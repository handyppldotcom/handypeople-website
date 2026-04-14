// /widgets/emailSheet.js
// Email step for post-verify onboarding (uses shared uiSheet.js)
// ✅ Keeps ONE overlay mounted across steps (uiSheet swap animations)
// ✅ Returns: { ok:true, email } or { ok:false, reason:"back" }

import { openSheet } from "./uiSheet.js";

export async function openEmailSheet(opts = {}) {
  const {
    title = "What’s your email?",
    subtitle = "We’ll send receipts and booking updates here.",
    label = "Email",
    placeholder = "you@email.com",
    cta = "Continue",
    defaultEmail = "",
    direction = "forward", // pass "back" when reopening from next step
  } = opts;

  const html = `
    <div class="hpES">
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

        .hpES{
          padding: 28px 18px 24px;
          display:flex;
          justify-content:center;
        }

        .hpES_shell{ width: min(720px, 100%); padding-top: 48px; }
        .hpES_head{ margin: 0 0 18px; }

        /* ✅ Floating chevron only (no box), overlaps "What’s" */
        .hpES_back{
  position: fixed;
  top: max(14px, env(safe-area-inset-top));
  left: max(16px, calc(50% - 360px));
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

        .hpES_back:hover{ opacity: .85; }
        .hpES_back:active{ transform: scale(.96); }
        .hpES_back:focus{
          outline: 2px solid rgba(14,165,233,.55);
          outline-offset: 4px;
          border-radius: 10px;
        }
        .hpES_back .chev{
          font-size: 30px;
          font-weight: 900;
          line-height: 1;
          transform: translateX(-1px);
        }

        @media (max-width: 560px){
          .hpES_back{
            top: 14px;
            left: 12px;
          }
        }

        .hpES_title{
          margin: 12px 0 0;
          font-size: clamp(30px, 3.3vw, 40px);
          letter-spacing: -0.03em;
          line-height: 1.05;
          color: var(--ink);
        }
        .hpES_sub{
          margin: 10px 0 0;
          color: var(--muted);
          font-size: 15px;
          line-height: 1.55;
          max-width: 56ch;
        }

        /* panel */
        .hpES_panel{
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
        .hpES_panel::before{
          content:"";
          position:absolute;
          inset:-2px;
          pointer-events:none;
          background:
            radial-gradient(520px 280px at 30% 0%, rgba(16,185,129,.10), transparent 60%),
            radial-gradient(520px 280px at 80% 10%, rgba(99,102,241,.08), transparent 62%);
          opacity:.9;
        }
        .hpES_inner{ position:relative; padding: 6px; }

        .hpES_field{ position:relative; }
        .hpES_input{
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
        .hpES_input:focus{
          border-color: rgba(16,185,129,.55);
          box-shadow: 0 0 0 4px rgba(16,185,129,.14);
        }

        .hpES_label{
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
        .hpES_field.isFilled .hpES_label,
        .hpES_input:focus + .hpES_label{
          top: -8px;
          transform: none;
          font-size: 11px;
          background: rgba(255,255,255,.92);
          border: 1px solid rgba(15,23,42,.08);
          color: rgba(11,18,32,.62);
        }

        .hpES_helpRow{
          margin-top: 12px;
          display:flex;
          align-items:flex-start;
          gap: 10px;
          color: rgba(11,18,32,.78);
          font-size: 13px;
          line-height: 1.45;
        }
        .hpES_helpIcon{
          width: 22px;
          height: 22px;
          border-radius: 999px;
          display:grid;
          place-items:center;
          flex: 0 0 auto;
          background: rgba(16,185,129,.14);
          border: 1px solid rgba(16,185,129,.18);
          color: rgba(6,95,70,.95);
          font-weight: 900;
          margin-top: 1px;
          user-select:none;
        }

        .hpES_error{
          margin-top: 10px;
          padding: 10px 12px;
          border-radius: 14px;
          border: 1px solid rgba(239,68,68,.18);
          background: rgba(239,68,68,.06);
          color: rgba(153,27,27,.92);
          font-size: 13px;
          display:none;
        }
        .hpES_error.show{ display:block; }

        .hpES_cta{
          margin-top: 14px;
          display:flex;
          justify-content:flex-end;
        }

        .hpES_btn{
          width: 100%;
          height: 52px;
          border: 0;
          border-radius: 999px;
          font-weight: 900;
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
        .hpES_btn:hover{ filter: brightness(1.02); }
        .hpES_btn:active{ transform: translateY(1px); }
        .hpES_btn:disabled{ opacity: .45; cursor: not-allowed; }
        .hpES_btn .arrow{ transform: translateY(1px); opacity:.9; }

        @keyframes hpESshake{
          0%,100%{ transform: translateX(0); }
          20%{ transform: translateX(-6px); }
          40%{ transform: translateX(6px); }
          60%{ transform: translateX(-4px); }
          80%{ transform: translateX(4px); }
        }
        .hpES_panel.shake{ animation: hpESshake .28s ease; }
      </style>

      <div class="hpES_shell">
        <div class="hpES_head">
          <h2 class="hpES_title">${escapeHtml(title)}</h2>
          <p class="hpES_sub">${escapeHtml(subtitle)}</p>
        </div>

        <div class="hpES_panel" id="hpESPanel">
          <div class="hpES_inner">

            <div class="hpES_field" id="hpEmailWrap">
              <input
                id="hpEmail"
                class="hpES_input"
                type="email"
                inputmode="email"
                autocomplete="email"
                autocapitalize="none"
                spellcheck="false"
                placeholder=" "
              />
              <div class="hpES_label">${escapeHtml(label)}</div>
            </div>

            <div class="hpES_helpRow">
              <div class="hpES_helpIcon">i</div>
              <div>Use the email you want receipts and updates sent to.</div>
            </div>

            <div class="hpES_error" id="hpESErr">Enter a valid email address.</div>

            <div class="hpES_cta">
              <button id="hpContinue" class="hpES_btn" type="button" disabled>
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


// ✅ Mount chevron on overlay (NOT inside transformed sheet)
const overlay = document.querySelector(".hpSheetOverlay");
if (overlay) {
  overlay.querySelector("#hpESBack")?.remove();

  const btn = document.createElement("button");
  btn.type = "button";
  btn.id = "hpESBack";
  btn.className = "hpES_back";
  btn.setAttribute("aria-label", "Back");
  btn.innerHTML = `<span class="chev" aria-hidden="true">‹</span>`;

  overlay.appendChild(btn);
}

// ✅ ALWAYS return the promise (outside the overlay block)
return await new Promise((resolve) => {
  const panel = sheet.el.querySelector("#hpESPanel");
  const emailEl = sheet.el.querySelector("#hpEmail");
  const emailWrap = sheet.el.querySelector("#hpEmailWrap");
  const err = sheet.el.querySelector("#hpESErr");
  const btnContinue = sheet.el.querySelector("#hpContinue");
  const backBtn = document.querySelector(".hpSheetOverlay #hpESBack");

  let isSubmitting = false;

  if (backBtn) backBtn.style.pointerEvents = "auto";

  if (!emailEl || !btnContinue || !backBtn) {
    resolve({ ok: false, reason: "missing_dom" });
    return;
  }

  const normalizeEmail = (s) => String(s || "").trim().replace(/\s+/g, "");
  const isValidEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

  const updateUI = () => {
    const email = normalizeEmail(emailEl.value);
    const filled = !!email;

    if (emailWrap) emailWrap.classList.toggle("isFilled", filled);
    if (err) err.classList.remove("show");

    // ✅ Don't let typing re-enable while submitting
    if (isSubmitting) return;

    btnContinue.disabled = !isValidEmail(email);
  };

  const shake = () => {
    if (!panel) return;
    panel.classList.remove("shake");
    void panel.offsetWidth;
    panel.classList.add("shake");
    setTimeout(() => panel.classList.remove("shake"), 320);
  };

  const cleanup = () => {
    emailEl.removeEventListener("input", updateUI);
    emailEl.removeEventListener("keydown", onKey);
    btnContinue.removeEventListener("click", onContinue);
    backBtn?.removeEventListener("click", onBack);
    document.querySelector(".hpSheetOverlay #hpESBack")?.remove();
  };

  const done = (payload) => {
    cleanup();
    resolve(payload);
  };

  const onKey = (e) => {
    if (e.key === "Enter") {
      if (!btnContinue.disabled && !isSubmitting) btnContinue.click();
      else {
        if (err) err.classList.add("show");
        shake();
      }
    }
  };

  const onContinue = () => {
    if (isSubmitting) return;
    isSubmitting = true;

    btnContinue.disabled = true;
    btnContinue.style.pointerEvents = "none";

    const email = normalizeEmail(emailEl.value);

    if (!isValidEmail(email)) {
      // ❌ unlock
      isSubmitting = false;
      btnContinue.style.pointerEvents = "auto";
      updateUI();

      if (err) err.classList.add("show");
      shake();
      emailEl.focus();
      return;
    }

    sheet.finish({ ok: true, email });
    done({ ok: true, email });
  };

  const onBack = () => {
    // ✅ unlock just in case
    isSubmitting = false;
    btnContinue.style.pointerEvents = "auto";

    sheet.finish({ ok: false, reason: "back" });
    done({ ok: false, reason: "back" });
  };

  // Prefill
  emailEl.value = defaultEmail || "";

  emailEl.addEventListener("input", updateUI);
  emailEl.addEventListener("keydown", onKey);
  btnContinue.addEventListener("click", onContinue);
  backBtn.addEventListener("click", onBack);

  setTimeout(() => {
    emailEl.focus();
    emailEl.select?.();
    updateUI();
    const root = sheet.el.querySelector(".hpSheetBody");
    if (root) root.scrollTop = 0;
  }, 0);
});

function escapeHtml(str) {
  return String(str || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
}