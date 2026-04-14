// /widgets/signupSteps/paymentSetup/applePaySetup.js
import { openSheet } from "../uiSheet.js";

export async function openApplePaySetup() {
  const html = `
    <div class="hpHead">
      <div class="hpH1">Set up Apple Pay</div>
      <div class="hpSub">Apple Pay setup is tied to card processing (Stripe). We’ll prep your account.</div>
    </div>

    <div class="hpCard">
      <div style="font-weight:900; margin-bottom:8px;">Apple Pay readiness</div>
      <div style="color:rgba(15,23,42,.65); font-size:13px; line-height:1.35;">
        In the dashboard, we’ll finalize Apple Pay eligibility and payment methods.
        For now we’ll store your selection and placeholders.
      </div>
    </div>

    <div class="hpRow">
      <button id="hpContinue" class="hpBtn hpBtnPrimary">Continue</button>
      <button id="hpBack" class="hpBtn">Back</button>
    </div>

    <div id="hpHint" class="hpHint"></div>
  `;

  const sheet = openSheet({ title: "Apple Pay Setup", html, fullscreen: true, canClose: true });

  sheet.el.querySelector("#hpContinue").onclick = () => {
    sheet.close({
      ok: true,
      setup: {
        type: "stripe",
        stripeCustomerId: null,
        stripePaymentMethodId: null,
        stripeSetupIntentId: null,
        applePayEligible: null,
        verified: false,
        verifiedAt: null,
      },
    });
  };

  sheet.el.querySelector("#hpBack").onclick = () => sheet.close({ ok: false });
  return sheet.result;
}
