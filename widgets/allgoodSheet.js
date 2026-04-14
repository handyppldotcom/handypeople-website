// /widgets/allgoodSheet.js
// Handy People “All set” screen (no back button)
//
// ✅ Single CTA (no back)
// ✅ Clean animated thumbs-up (HP scheme)
// ✅ PURE UI step (does NOT call finalizeClientOnboarding)
//    -> runPostVerifySignupFlow.js is the single source of truth for finalize
// ✅ Returns { ok:true, go:"dashboard" } to trigger redirect
// ✅ Uses sheet.finish(..., { exit:false }) to avoid timing/race glitches
// ✅ Guards double-run (no click twice)

import { openSheet } from "./uiSheet.js";

export async function openAllGoodSheet({ direction = "forward" } = {}) {
  const html = `
    <div class="hpAG">
      <style>
        :root{
          --hp: var(--hp, #10b981);
          --hp2: var(--hp2, #0f766e);
          --ink: var(--ink, #0b1220);
          --muted: var(--muted, #64748b);
          --line: var(--line, rgba(15,23,42,.12));
          --shadow: var(--shadow, 0 18px 55px rgba(2,6,23,.10));
          --r: var(--r, 18px);
        }

        .hpAG{
          min-height: calc(100vh - 24px);
          padding: 26px 18px 28px;
          display:flex;
          justify-content:center;
        }

        .hpAG_shell{
          width: min(720px, 100%);
          padding-top: 42px;
          position:relative;
        }

        /* HP aura */
        .hpAG_shell::before{
          content:"";
          position:absolute;
          inset:-40px -22px auto -22px;
          height: 340px;
          pointer-events:none;
          background:
            radial-gradient(260px 170px at 50% 64px, rgba(16,185,129,.18), transparent 62%),
            radial-gradient(360px 240px at 18% 44px, rgba(16,185,129,.10), transparent 66%),
            radial-gradient(320px 240px at 82% 44px, rgba(15,118,110,.10), transparent 70%);
          opacity: .95;
        }

        .hpAG_hero{
          position:relative;
          z-index:1;
          display:flex;
          align-items:center;
          justify-content:center;
          padding: 0 0 12px;
        }

        .hpAG_art{
          width: min(520px, 100%);
          border-radius: 22px;
          padding: 18px;
          border: 1px solid rgba(15,23,42,.10);
          background:
            radial-gradient(900px 420px at 10% 18%, rgba(16,185,129,.12), transparent 55%),
            radial-gradient(800px 360px at 92% 16%, rgba(15,118,110,.10), transparent 58%),
            linear-gradient(180deg, rgba(255,255,255,.92) 0%, rgba(246,247,251,.78) 100%);
          box-shadow: var(--shadow);
          overflow:hidden;
          position:relative;
        }

        .hpAG_art::after{
          content:"";
          position:absolute;
          inset:-2px;
          pointer-events:none;
          background:
            radial-gradient(520px 280px at 30% 0%, rgba(16,185,129,.10), transparent 60%),
            radial-gradient(520px 280px at 80% 10%, rgba(15,118,110,.10), transparent 62%);
          opacity:.9;
        }

        .hpAG_thumbWrap{
          position:relative;
          z-index:1;
          display:grid;
          place-items:center;
          padding: 6px 0 10px;
        }

        .hpAG_thumb{
          width: 124px;
          height: 124px;
          border-radius: 999px;
          display:grid;
          place-items:center;
          background:
            radial-gradient(18px 18px at 28% 22%, rgba(255,255,255,.70), transparent 65%),
            linear-gradient(180deg, rgba(16,185,129,.18), rgba(15,118,110,.10));
          border: 1px solid rgba(16,185,129,.22);
          box-shadow: 0 16px 45px rgba(2,6,23,.10);
          transform: translateZ(0);
          position:relative;
        }

        .hpAG_thumb svg{
          width: 64px;
          height: 64px;
          color: rgba(11,18,32,.92);
          filter: drop-shadow(0 10px 18px rgba(2,6,23,.08));
        }

        /* Animation: pop + subtle float + ring pulse */
        @keyframes hpPop {
          0%   { transform: scale(.86); opacity: 0; }
          55%  { transform: scale(1.06); opacity: 1; }
          100% { transform: scale(1); }
        }
        @keyframes hpFloat {
          0%,100% { transform: translateY(0); }
          50%     { transform: translateY(-4px); }
        }
        @keyframes hpPulseRing {
          0%   { transform: scale(.92); opacity: .0; }
          40%  { opacity: .18; }
          100% { transform: scale(1.18); opacity: 0; }
        }

        .hpAG_thumb{
          animation: hpPop .55s cubic-bezier(.2,.8,.2,1) both, hpFloat 2.2s ease-in-out .6s infinite;
        }
        .hpAG_thumb::after{
          content:"";
          position:absolute;
          inset:-10px;
          border-radius:999px;
          border: 2px solid rgba(16,185,129,.30);
          animation: hpPulseRing 1.6s ease-out .6s infinite;
          pointer-events:none;
        }

        .hpAG_h1{
          position:relative;
          z-index:1;
          margin: 12px 0 0;
          font-size: clamp(28px, 3.2vw, 40px);
          letter-spacing: -0.03em;
          line-height: 1.05;
          color: rgba(11,18,32,.96);
          font-weight: 950;
          text-align:left;
        }

        .hpAG_sub{
          position:relative;
          z-index:1;
          margin: 10px 0 0;
          color: rgba(11,18,32,.60);
          font-size: 15px;
          line-height: 1.55;
          max-width: 62ch;
          text-align:left;
        }

        .hpAG_list{
          position:relative;
          z-index:1;
          margin-top: 16px;
          border-radius: 18px;
          border: 1px solid rgba(15,23,42,.10);
          background: rgba(255,255,255,.78);
          box-shadow: 0 10px 30px rgba(2,6,23,.06);
          padding: 14px;
        }

        .hpAG_row{
          display:flex;
          align-items:flex-start;
          gap: 12px;
          padding: 10px 8px;
        }
        .hpAG_row + .hpAG_row{
          border-top: 1px solid rgba(15,23,42,.08);
        }

        .hpAG_dot{
          width: 28px;
          height: 28px;
          border-radius: 10px;
          flex: 0 0 auto;
          display:grid;
          place-items:center;
          background: rgba(16,185,129,.12);
          border: 1px solid rgba(16,185,129,.22);
          color: rgba(16,185,129,.98);
          margin-top: 1px;
          font-weight: 950;
        }

        .hpAG_row b{
          display:block;
          font-weight: 950;
          letter-spacing:-.01em;
          color: rgba(11,18,32,.92);
          font-size: 14px;
        }
        .hpAG_row span{
          display:block;
          margin-top: 2px;
          color: rgba(11,18,32,.60);
          font-size: 13.5px;
          line-height: 1.45;
        }

        .hpAG_ctaWrap{
          position:relative;
          z-index:1;
          margin-top: 18px;
          display:flex;
          justify-content:center;
        }

        .hpAG_btn{
          width: min(520px, 100%);
          height: 56px;
          border: 0;
          border-radius: 999px;
          font-weight: 950;
          font-size: 16px;
          cursor: pointer;
          color: #071018;
          background: linear-gradient(180deg, rgba(16,185,129,.92), rgba(15,118,110,.92));
          box-shadow: 0 18px 50px rgba(16,185,129,.22);
          transition: transform .06s ease, filter .15s ease, opacity .15s ease, box-shadow .15s ease;
          display:inline-flex;
          align-items:center;
          justify-content:center;
          gap: 10px;
          user-select:none;
          position:relative;
        }
        .hpAG_btn:hover{
          filter: brightness(1.02);
          box-shadow: 0 20px 56px rgba(16,185,129,.26);
        }
        .hpAG_btn:active{ transform: translateY(1px); }
        .hpAG_btn:disabled{ opacity: .55; cursor: not-allowed; }

        .hpAG_btn .arrow{
          opacity:.95;
          transform: translateY(1px);
        }

        .hpAG_spin{
          width: 16px; height: 16px;
          border-radius: 999px;
          border: 2px solid rgba(7,16,24,.18);
          border-top-color: rgba(7,16,24,.75);
          animation: hpAGspin .8s linear infinite;
          display:none;
        }
        .hpAG_btn.isLoading .hpAG_spin{ display:inline-block; }
        .hpAG_btn.isLoading .arrow{ display:none; }

        @keyframes hpAGspin { to { transform: rotate(360deg); } }

        .hpAG_err{
          position:relative;
          z-index:1;
          margin-top: 12px;
          width: 100%;
          padding: 10px 12px;
          border-radius: 14px;
          border: 1px solid rgba(239,68,68,.18);
          background: rgba(239,68,68,.06);
          color: rgba(153,27,27,.92);
          font-size: 13px;
          display:none;
        }
        .hpAG_err.show{ display:block; }

        .hpAG_note{
          position:relative;
          z-index:1;
          margin-top: 10px;
          text-align:center;
          color: rgba(11,18,32,.52);
          font-size: 12.5px;
          line-height: 1.35;
        }

        @media (prefers-reduced-motion: reduce){
          .hpAG_thumb,
          .hpAG_thumb::after{ animation: none !important; }
        }
      </style>

      <div class="hpAG_shell">
        <div class="hpAG_hero">
          <div class="hpAG_art">
            <div class="hpAG_thumbWrap" aria-hidden="true">
              <div class="hpAG_thumb">
                ${thumbSvg()}
              </div>
            </div>
          </div>
        </div>

        <div class="hpAG_h1">You’re all set.</div>
        <div class="hpAG_sub">Your account is ready — let’s get your first request started.</div>

        <div class="hpAG_list" role="list" aria-label="What you can do next">
          <div class="hpAG_row" role="listitem">
            <div class="hpAG_dot" aria-hidden="true">✓</div>
            <div>
              <b>Trusted pros</b>
              <span>Background-checked professionals you can feel good about.</span>
            </div>
          </div>

          <div class="hpAG_row" role="listitem">
            <div class="hpAG_dot" aria-hidden="true">✓</div>
            <div>
              <b>Fast matching</b>
              <span>Tell us what you need — we’ll help match you to the right pro.</span>
            </div>
          </div>

          <div class="hpAG_row" role="listitem">
            <div class="hpAG_dot" aria-hidden="true">✓</div>
            <div>
              <b>Support on standby</b>
              <span>Questions? Message us anytime from the dashboard.</span>
            </div>
          </div>
        </div>

        <div class="hpAG_ctaWrap">
          <button id="hpGo" class="hpAG_btn" type="button" aria-label="Go to dashboard">
            <span class="hpAG_spin" aria-hidden="true"></span>
            Get started <span class="arrow">→</span>
          </button>
        </div>

        <div id="hpErr" class="hpAG_err">Couldn’t continue. Please try again.</div>

        <div class="hpAG_note">You can update your profile anytime in Settings.</div>
      </div>
    </div>
  `;

  const sheet = openSheet({
    title: "",
    html,
    fullscreen: true,
    canClose: false,
    closeOnBackdrop: false,
    showTop: false,
    direction,
  });

  const goBtn = sheet.el.querySelector("#hpGo");
  const errEl = sheet.el.querySelector("#hpErr");

  const showErr = (msg) => {
    if (!errEl) return;
    errEl.textContent = msg || "Couldn’t continue. Please try again.";
    errEl.classList.add("show");
    setTimeout(() => errEl.classList.remove("show"), 2600);
  };

  const setLoading = (on) => {
    if (!goBtn) return;
    goBtn.classList.toggle("isLoading", !!on);
  };

  // ✅ Guard: prevents double-click + prevents “click twice to move on”
  let running = false;

  const go = async () => {
    if (!goBtn || running) return;
    running = true;

    goBtn.disabled = true;
    setLoading(true);

    try {
      // ✅ PURE UI: do NOT call finalize here.
      // runPostVerifySignupFlow.js will finalize after this step returns ok:true.

      // ✅ IMPORTANT: exit:false avoids timing/race glitches with the state-machine.
      sheet.finish({ ok: true, go: "dashboard" }, { exit: false, direction: "forward" });
    } catch (e) {
      console.error("[allgood] go failed:", e);
      running = false;
      goBtn.disabled = false;
      setLoading(false);
      showErr("Couldn’t continue. Please try again.");
    }
  };

  if (goBtn) {
    goBtn.addEventListener("pointerdown", (e) => e.preventDefault());
    goBtn.addEventListener("click", (e) => { e.preventDefault(); go(); });
    goBtn.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); }
    });
    setTimeout(() => goBtn.focus?.(), 0);
  } else {
    showErr("Button missing. Please refresh.");
  }

  return sheet.result;
}

/* ---------- icons ---------- */

// Cleaner “thumbs up” (doesn’t look weird)
function thumbSvg() {
  return `
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M10.6 10.4V7.2c0-1.8 1-3.6 2.6-4.3l.2-.1c.6-.3 1.3.2 1.2.9l-.6 3.7h4.2c1.4 0 2.4 1.3 2.1 2.7l-1.4 6.3c-.2 1.1-1.2 1.9-2.4 1.9H9.6c-1.1 0-2-.9-2-2v-7.7c0-1.1.9-2 2-2h1Z"
        stroke="currentColor"
        stroke-width="1.9"
        stroke-linejoin="round"
      />
      <path
        d="M5.8 10.4H4.6c-1 0-1.8.8-1.8 1.8v6.4c0 1 .8 1.8 1.8 1.8h1.2c1 0 1.8-.8 1.8-1.8v-6.4c0-1-.8-1.8-1.8-1.8Z"
        stroke="currentColor"
        stroke-width="1.9"
        stroke-linejoin="round"
        opacity="0.85"
      />
    </svg>
  `;
}
