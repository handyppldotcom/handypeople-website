// /widgets/paymentSetup/venmoSetup.js
import { openSheet } from "../uiSheet.js";

export async function openVenmoSetup({ defaultHandle = "" } = {}) {
  const html = `
    <div class="hpHead">
      <div class="hpH1">Set up Venmo</div>
      <div class="hpSub">Add your Venmo handle so checkout is smoother.</div>
    </div>

    <label class="hpLabel">Venmo handle</label>
    <input id="hpVenmo" class="hpInput" type="text" placeholder="@yourhandle" value="${esc(defaultHandle)}" autocapitalize="off" />

    <div class="hpCard" style="margin-top:12px;">
      <div style="color:rgba(15,23,42,.65); font-size:13px; line-height:1.35;">
        Tip: Enter with or without <b>@</b>. We’ll normalize it.
      </div>
    </div>

    <div class="hpRow">
      <button id="hpContinue" class="hpBtn hpBtnPrimary">Continue</button>
      <button id="hpBack" class="hpBtn">Back</button>
    </div>

    <div id="hpHint" class="hpHint"></div>
  `;

  const sheet = openSheet({ title: "Venmo Setup", html, fullscreen: true, canClose: true });
  const venmoEl = sheet.el.querySelector("#hpVenmo");
  const hint = sheet.el.querySelector("#hpHint");

  sheet.el.querySelector("#hpContinue").onclick = () => {
    let handle = String(venmoEl.value || "").trim();
    if (!handle) {
      hint.textContent = "Enter your Venmo handle.";
      return;
    }
    if (!handle.startsWith("@")) handle = "@" + handle;
    handle = "@" + handle.slice(1).replace(/[^\w]/g, "").slice(0, 20);

    if (handle.length < 2) {
      hint.textContent = "Enter a valid Venmo handle.";
      return;
    }

    sheet.close({
      ok: true,
      setup: {
        type: "venmo",
        venmoHandle: handle,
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
    .replaceAll("'", "&quot;")
    .replaceAll("'", "&#039;");
}
