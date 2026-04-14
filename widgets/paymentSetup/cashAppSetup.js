// /widgets/signupSteps/paymentSetup/cashAppSetup.js
import { openSheet } from "../uiSheet.js";

export async function openCashAppSetup({ defaultTag = "" } = {}) {
  const html = `
    <div class="hpHead">
      <div class="hpH1">Set up Cash App</div>
      <div class="hpSub">Add your $Cashtag so checkout is smoother.</div>
    </div>

    <label class="hpLabel">Cash App Cashtag</label>
    <input id="hpCashtag" class="hpInput" type="text" placeholder="$yourtag" value="${esc(defaultTag)}" autocapitalize="off" />

    <div class="hpCard" style="margin-top:12px;">
      <div style="color:rgba(15,23,42,.65); font-size:13px; line-height:1.35;">
        Tip: You can enter with or without the <b>$</b>. We’ll normalize it.
      </div>
    </div>

    <div class="hpRow">
      <button id="hpContinue" class="hpBtn hpBtnPrimary">Continue</button>
      <button id="hpBack" class="hpBtn">Back</button>
    </div>

    <div id="hpHint" class="hpHint"></div>
  `;

  const sheet = openSheet({ title: "Cash App Setup", html, fullscreen: true, canClose: true });
  const cashtagEl = sheet.el.querySelector("#hpCashtag");
  const hint = sheet.el.querySelector("#hpHint");

  sheet.el.querySelector("#hpContinue").onclick = () => {
    let tag = String(cashtagEl.value || "").trim();
    if (!tag) {
      hint.textContent = "Enter your Cash App Cashtag.";
      return;
    }
    if (!tag.startsWith("$")) tag = "$" + tag;
    // basic sanitize
    tag = "$" + tag.slice(1).replace(/[^\w]/g, "").slice(0, 20);

    if (tag.length < 2) {
      hint.textContent = "Enter a valid Cashtag.";
      return;
    }

    sheet.close({
      ok: true,
      setup: {
        type: "cash_app",
        cashAppCashtag: tag,
        providerAccountId: null,
        providerPayerId: null,
        verified: false,
        verifiedAt: null,
      },
    });
  };

  sheet.el.querySelector("#hpBack").onclick = () => sheet.close({ ok: false });
  return sheet.result;
}

function esc(s) {
  return String(s || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
