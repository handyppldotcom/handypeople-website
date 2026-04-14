// /widgets/signupSteps/paymentSetup/paypalSetup.js
import { openSheet } from "../uiSheet.js";

export async function openPayPalSetup({ defaultEmail = "" } = {}) {
  const html = `
    <div class="hpHead">
      <div class="hpH1">Set up PayPal</div>
      <div class="hpSub">Use the email tied to your PayPal account.</div>
    </div>

    <label class="hpLabel">PayPal email</label>
    <input id="hpPayPalEmail" class="hpInput" type="email" placeholder="you@email.com" value="${esc(defaultEmail)}" autocomplete="email" />

    <div class="hpRow">
      <button id="hpContinue" class="hpBtn hpBtnPrimary">Continue</button>
      <button id="hpBack" class="hpBtn">Back</button>
    </div>

    <div id="hpHint" class="hpHint"></div>
  `;

  const sheet = openSheet({ title: "PayPal Setup", html, fullscreen: true, canClose: true });
  const emailEl = sheet.el.querySelector("#hpPayPalEmail");
  const hint = sheet.el.querySelector("#hpHint");

  sheet.el.querySelector("#hpContinue").onclick = () => {
    const email = String(emailEl.value || "").trim().toLowerCase();
    const ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    if (!ok) {
      hint.textContent = "Enter a valid PayPal email.";
      return;
    }

    sheet.close({
      ok: true,
      setup: {
        type: "paypal",
        paypalEmail: email,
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
