// /widgets/paymentMethodSheet.js
import { openSheet } from "./uiSheet.js";

export async function openPaymentMethodSheet({ defaultMethod = null, direction = "forward" } = {}) {
  const methods = [
    { key: "card", label: "Card", sub: "Visa / Mastercard / Amex" },
    { key: "apple_pay", label: "Apple Pay", sub: "Fast checkout on iPhone" },
    { key: "cash_app", label: "Cash App", sub: "Pay with Cash App" },
    { key: "venmo", label: "Venmo", sub: "Pay with Venmo" },
    { key: "paypal", label: "PayPal", sub: "Pay with PayPal" },
    { key: "crypto", label: "Crypto", sub: "BTC / ETH / USDC" },
  ];

  const html = `
    <div class="pm-wrap">
      <div class="pm-head">
        <div class="pm-title">Preferred payment method</div>
        <div class="pm-sub">Choose one now. You’ll set it up next.</div>
      </div>

      <div class="pm-list" id="pmList">
        ${methods
          .map(
            (m) => `
            <button class="pm-item" data-key="${m.key}" type="button">
              <div class="pm-itemMain">
                <div class="pm-itemTitle">${esc(m.label)}</div>
                <div class="pm-itemSub">${esc(m.sub)}</div>
              </div>

              <div class="pm-itemRight">
                <div class="pm-pill ${defaultMethod === m.key ? "isOn" : ""}">Selected</div>
                <div class="pm-chevron" aria-hidden="true">›</div>
              </div>
            </button>
          `
          )
          .join("")}
      </div>
    </div>
  `;

  const sheet = openSheet({
    title: "",
    html,
    canClose: true,
    fullscreen: true,
    closeOnBackdrop: true,
    showTop: false,
    direction,
  });

  ensureLocalStyles();

  let selected = defaultMethod || null;
  const list = sheet.el.querySelector("#pmList");

  const syncUI = () => {
    if (!list) return;
    [...list.querySelectorAll(".pm-item")].forEach((btn) => {
      const key = btn.dataset.key;
      btn.classList.toggle("isSelected", key === selected);

      const pill = btn.querySelector(".pm-pill");
      if (pill) pill.classList.toggle("isOn", key === selected);
    });
  };

  return await new Promise((resolve) => {
    if (!list) {
      resolve({ ok: false, reason: "missing_dom" });
      return;
    }

    const done = (payload) => resolve(payload);

    const onListClick = (e) => {
      const btn = e.target.closest(".pm-item");
      if (!btn) return;

      const key = btn.dataset.key;
      if (!key) return;

      selected = key;
      syncUI();

      // ✅ Pattern B: choose only
      sheet.finish({ ok: true, method: key });
      done({ ok: true, method: key });
    };

    list.addEventListener("click", onListClick);

    // If anything calls sheet.close(), resolve ok:false too
    const origClose = sheet.close.bind(sheet);
    sheet.close = (payload = { ok: false }) => {
      try {
        origClose(payload);
      } finally {
        done({ ok: false, ...payload });
      }
    };

    syncUI();
  });
}

function ensureLocalStyles() {
  if (document.getElementById("hpPayMethodSheetStyles")) return;

  const s = document.createElement("style");
  s.id = "hpPayMethodSheetStyles";
  s.textContent = `
    .pm-wrap{
      width: min(720px, 100%);
      margin: 0 auto;
      padding: 28px 18px 24px;
      position: relative;
    }

    .pm-head{
      display:flex;
      flex-direction:column;
      gap:8px;
      margin: 6px 0 14px;
    }
    .pm-title{
      font-size: 22px;
      font-weight: 900;
      letter-spacing: -0.02em;
      color: rgba(11,18,32,.98);
      line-height: 1.1;
    }
    .pm-sub{
      font-size: 14px;
      line-height: 1.5;
      color: rgba(11,18,32,.64);
      max-width: 56ch;
    }

    .pm-list{
      display:flex;
      flex-direction:column;
      gap:10px;
      margin-top: 10px;
    }

    .pm-item{
      width:100%;
      border: 1px solid rgba(15,23,42,.10);
      background: rgba(255,255,255,.76);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      border-radius: 16px;
      padding: 14px 14px;
      display:flex;
      align-items:center;
      justify-content:space-between;
      gap:12px;
      text-align:left;
      cursor:pointer;
      transition: transform .10s ease, box-shadow .18s ease, border-color .18s ease, background .18s ease;
      box-shadow: 0 10px 30px rgba(2,6,23,.06);
      position: relative;
      overflow: hidden;
    }

    .pm-item::before{
      content:"";
      position:absolute;
      inset:-2px;
      pointer-events:none;
      background:
        radial-gradient(520px 220px at 20% 0%, rgba(16,185,129,.10), transparent 55%),
        radial-gradient(520px 220px at 85% 10%, rgba(99,102,241,.08), transparent 60%);
      opacity:.9;
    }

    .pm-item:hover{
      border-color: rgba(16,185,129,.22);
      box-shadow: 0 16px 44px rgba(2,6,23,.10);
      transform: translateY(-1px);
      background: rgba(255,255,255,.86);
    }
    .pm-item:active{
      transform: translateY(0px);
      box-shadow: 0 10px 30px rgba(2,6,23,.08);
    }

    .pm-itemMain{
      display:flex;
      flex-direction:column;
      gap:3px;
      min-width:0;
      position: relative;
      z-index: 1;
    }
    .pm-itemTitle{
      font-weight: 900;
      letter-spacing: -0.01em;
      color: rgba(11,18,32,.96);
      line-height: 1.1;
      font-size: 15px;
    }
    .pm-itemSub{
      font-size: 12.5px;
      color: rgba(11,18,32,.58);
      line-height: 1.35;
    }

    .pm-itemRight{
      display:flex;
      align-items:center;
      gap:10px;
      flex-shrink:0;
      position: relative;
      z-index: 1;
    }

    .pm-pill{
      display:none;
      align-items:center;
      justify-content:center;
      padding: 6px 10px;
      border-radius: 999px;
      font-weight: 900;
      font-size: 11px;
      letter-spacing: .01em;
      color: rgba(6,95,70,.98);
      background: rgba(16,185,129,.18);
      border: 1px solid rgba(16,185,129,.22);
      box-shadow: 0 10px 18px rgba(2,6,23,.08);
      user-select:none;
    }
    .pm-pill.isOn{ display:inline-flex; }

    .pm-chevron{
      width: 34px;
      height: 34px;
      border-radius: 12px;
      display:grid;
      place-items:center;
      font-size: 18px;
      line-height: 1;
      color: rgba(11,18,32,.72);
      background: rgba(255,255,255,.65);
      border: 1px solid rgba(15,23,42,.10);
      transition: transform .15s ease, background .18s ease;
      user-select:none;
    }
    .pm-item:hover .pm-chevron{
      transform: translateX(2px);
      background: rgba(255,255,255,.78);
    }

    .pm-item.isSelected{
      border-color: rgba(16,185,129,.32);
      box-shadow: 0 18px 55px rgba(2,6,23,.12);
      background: rgba(255,255,255,.90);
    }
  `;
  document.head.appendChild(s);
}

function esc(s) {
  return String(s || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}