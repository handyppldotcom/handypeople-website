// /widgets/signupSteps/paymentSetupSheet.js
import { openSheet } from "./uiSheet.js";

// method setup modules
import { openCardSetup } from "./paymentSetup/cardSetup.js";
import { openApplePaySetup } from "./paymentSetup/applePaySetup.js";
import { openCashAppSetup } from "./paymentSetup/cashAppSetup.js";
import { openVenmoSetup } from "./paymentSetup/venmoSetup.js";
import { openPayPalSetup } from "./paymentSetup/paypalSetup.js";
import { openCryptoSetup } from "./paymentSetup/cryptoSetup.js";

export async function openPaymentSetupSheet({ methodKey }) {
  if (!methodKey) return { ok: false };

  switch (methodKey) {
    case "card":
      return await openCardSetup();
    case "apple_pay":
      return await openApplePaySetup();
    case "cash_app":
      return await openCashAppSetup();
    case "venmo":
      return await openVenmoSetup();
    case "paypal":
      return await openPayPalSetup();
    case "crypto":
      return await openCryptoSetup();
    default:
      return { ok: false };
  }
}

/**
 * Optional generic "coming soon" setup screen
 * (use this if you haven't built a setup module yet)
 */
export async function openComingSoonSetup({ title, message }) {
  const html = `
    <div class="hpHead">
      <div class="hpH1">${esc(title || "Setup")}</div>
      <div class="hpSub">${esc(message || "Setup will be available soon.")}</div>
    </div>
    <div class="hpRow">
      <button id="hpBack" class="hpBtn">Back</button>
    </div>
  `;
  const sheet = openSheet({ title: title || "Setup", html, fullscreen: true, canClose: true });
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
