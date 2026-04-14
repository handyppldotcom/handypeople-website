// /widgets/paymentSetup/cryptoSetup.js
import { openSheet } from "../uiSheet.js";

export async function openCryptoSetup({
  defaultAddress = "",
  defaultNetwork = "polygon",
  defaultAsset = "USDC",
} = {}) {
  const networks = [
    { key: "polygon", label: "Polygon" },
    { key: "ethereum", label: "Ethereum" },
    { key: "bitcoin", label: "Bitcoin" },
    { key: "solana", label: "Solana" },
  ];

  const assets = ["USDC", "ETH", "BTC", "POL", "XRP"];

  const html = `
    <div class="hpHead">
      <div class="hpH1">Set up Crypto</div>
      <div class="hpSub">Add a wallet address so you’re ready for crypto checkout.</div>
    </div>

    <label class="hpLabel">Wallet address</label>
    <input id="hpAddr" class="hpInput" type="text" placeholder="0x… or bc1… etc" value="${esc(defaultAddress)}" autocapitalize="off" />

    <label class="hpLabel">Network</label>
    <select id="hpNet" class="hpInput">
      ${networks.map(n => `<option value="${n.key}" ${n.key===defaultNetwork ? "selected":""}>${n.label}</option>`).join("")}
    </select>

    <label class="hpLabel">Preferred asset</label>
    <select id="hpAsset" class="hpInput">
      ${assets.map(a => `<option value="${a}" ${a===defaultAsset ? "selected":""}>${a}</option>`).join("")}
    </select>

    <div class="hpCard" style="margin-top:12px;">
      <div style="color:rgba(15,23,42,.65); font-size:13px; line-height:1.35;">
        Tip: We’ll verify addresses later. For now, just enter the wallet you want to use.
      </div>
    </div>

    <div class="hpRow">
      <button id="hpContinue" class="hpBtn hpBtnPrimary">Continue</button>
      <button id="hpBack" class="hpBtn">Back</button>
    </div>

    <div id="hpHint" class="hpHint"></div>
  `;

  const sheet = openSheet({ title: "Crypto Setup", html, fullscreen: true, canClose: true });
  const addrEl = sheet.el.querySelector("#hpAddr");
  const netEl = sheet.el.querySelector("#hpNet");
  const assetEl = sheet.el.querySelector("#hpAsset");
  const hint = sheet.el.querySelector("#hpHint");

  sheet.el.querySelector("#hpContinue").onclick = () => {
    const address = String(addrEl.value || "").trim();
    const network = String(netEl.value || "").trim();
    const asset = String(assetEl.value || "").trim();

    if (!address || address.length < 10) {
      hint.textContent = "Enter a valid wallet address.";
      return;
    }

    sheet.close({
      ok: true,
      setup: {
        type: "crypto",
        cryptoWalletAddress: address,
        cryptoNetwork: network,
        cryptoPreferredAsset: asset,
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
