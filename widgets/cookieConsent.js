// /scripts/cookieConsent.js
(function () {
  // ==============================
  // 🔧 CONFIG — SET YOUR IDS HERE
  // ==============================
  const GA_MEASUREMENT_ID = "G-LK3WNDDVZG";
  const META_PIXEL_ID = "842102768223363";
  const TIKTOK_PIXEL_ID = "D49L5EBC77U2U4VHOMJ0";
  const GOOGLE_ADS_ID = "AW-17721869190";
  const STORAGE_KEY = "hp_cookie_consent_v1";

  // =========================
  // Helpers
  // =========================
  function loadScript(src, id) {
    if (id && document.getElementById(id)) return;
    const s = document.createElement("script");
    s.src = src;
    if (id) s.id = id;
    s.async = true;
    document.head.appendChild(s);
  }

  function ensureGtagBase() {
    if (window.gtagBaseLoaded) return;

    if (!window.dataLayer) {
      window.dataLayer = [];
    }

    if (!window.gtag) {
      window.gtag = function () {
        window.dataLayer.push(arguments);
      };
    }

    // Only load gtag.js if we actually need it
    if (!document.getElementById("gtag-js") && (GA_MEASUREMENT_ID || GOOGLE_ADS_ID)) {
      loadScript(
        "https://www.googletagmanager.com/gtag/js?id=" + (GA_MEASUREMENT_ID || GOOGLE_ADS_ID),
        "gtag-js"
      );
    }

    window.gtag("js", new Date());
    window.gtagBaseLoaded = true;
  }

  // =========================
  // Analytics (Google Analytics 4)
  // =========================
  function initAnalytics() {
    if (!GA_MEASUREMENT_ID || window.hpAnalyticsEnabled) return;

    ensureGtagBase();
    window.gtag("config", GA_MEASUREMENT_ID, {
      anonymize_ip: true
    });

    window.hpAnalyticsEnabled = true;
  }

  // =========================
  // Marketing (Meta / TikTok / Google Ads)
  // =========================
  function initMarketing() {
    // ---- Meta Pixel ----
if (META_PIXEL_ID && !window.metaPixelLoaded) {
  (function (w, d) {
    if (w.fbq) return; // guard: don't re-init
    var fbq = w.fbq = function(){ fbq.callMethod ?
      fbq.callMethod.apply(fbq, arguments) : fbq.queue.push(arguments); };
    if (!w._fbq) w._fbq = fbq;
    fbq.push = fbq; fbq.loaded = true; fbq.version = '2.0';
    fbq.queue = [];
    if (!d.getElementById('fb-pixel-js')) {
      var s = d.createElement('script');
      s.async = true; s.id = 'fb-pixel-js';
      s.src = 'https://connect.facebook.net/en_US/fbevents.js';
      var x = d.getElementsByTagName('script')[0];
      x.parentNode.insertBefore(s, x);
    }
  })(window, document);

  window.fbq('init', META_PIXEL_ID);
  window.fbq('track', 'PageView');
  window.metaPixelLoaded = true;
}


  // ---- TikTok Pixel (consent-gated, single loader) ----
if (TIKTOK_PIXEL_ID && !window.tiktokPixelLoaded) {
  // If some incompatible stub exists, clear it
  if (window.ttq && typeof window.ttq.load !== 'function') {
    try { delete window.ttq; } catch(_) { window.ttq = undefined; }
  }

  (function (w, d, t) {
    if (w[t]) return;            // don't re-bootstrap
    var ttq = w[t] = [];
    ttq.methods = 'page track identify instances debug on off once ready alias group enableCookie disableCookie holdConsent revokeConsent grantConsent setUserProperties'.split(' ');
    ttq.setAndDefer = function (obj, method) {
      obj[method] = function () { obj.push([method].concat([].slice.call(arguments, 0))); };
    };
    for (var i = 0; i < ttq.methods.length; i++) ttq.setAndDefer(ttq, ttq.methods[i]);

    ttq.load = function (pixelId) {
      var s = d.createElement('script');
      s.async = true;
      s.src = 'https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=' + pixelId + '&lib=' + t; // lib=ttq
      var x = d.getElementsByTagName('script')[0];
      x.parentNode.insertBefore(s, x);
      ttq._i = ttq._i || {}; ttq._i[pixelId] = [];
      ttq._t = ttq._t || {}; ttq._t[pixelId] = +new Date();
      ttq._o = ttq._o || {}; ttq._o[pixelId] = {};
    };
  })(window, document, 'ttq');

  window.ttq.load(TIKTOK_PIXEL_ID);
  window.ttq.page();

  window.tiktokPixelLoaded = true;
}

    // ---- Google Ads (via gtag) ----
    if (GOOGLE_ADS_ID && !window.googleAdsLoaded) {
      ensureGtagBase();
      window.gtag("config", GOOGLE_ADS_ID);
      window.googleAdsLoaded = true;
    }
  }

  // =========================
  // Consent handling
  // =========================
  function applyConsent(prefs) {
    // Essential are always allowed (handled by your app normally)

    if (prefs.analytics) {
      initAnalytics();
    }

    if (prefs.marketing) {
      initMarketing();
    }
  }

  function getSavedPreferences() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function savePreferences(prefs) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch (e) {
      // ignore
    }
  }

  // =========================
  // Banner UI
  // =========================
  function createBanner() {
    if (document.getElementById("hp-cookie-banner")) return;

    const wrapper = document.createElement("div");
    wrapper.id = "hp-cookie-banner";
    wrapper.style.position = "fixed";
    wrapper.style.bottom = "20px";
    wrapper.style.left = "50%";
    wrapper.style.transform = "translateX(-50%)";
    wrapper.style.zIndex = "9999";
    wrapper.style.maxWidth = "420px";
    wrapper.style.width = "92%";
    wrapper.style.background = "#111827";
    wrapper.style.color = "#F9FAFB";
    wrapper.style.padding = "16px 18px 12px";
    wrapper.style.borderRadius = "18px";
    wrapper.style.boxShadow = "0 14px 40px rgba(0,0,0,0.45)";
    wrapper.style.fontFamily =
      'system-ui, -apple-system, BlinkMacSystemFont, "Inter", sans-serif';
    wrapper.style.fontSize = "13px";
    wrapper.style.lineHeight = "1.5";

    wrapper.innerHTML = `
      <div style="font-weight:600; font-size:14px; margin-bottom:4px;">
        Cookies & privacy
      </div>
      <div style="margin-bottom:8px; opacity:0.9;">
        We use essential cookies to run the site. We’d also like to use analytics and marketing tools to improve Handy People and our ads.
      </div>

      <div style="display:flex; flex-direction:column; gap:4px; margin-bottom:8px; font-size:12px;">
        <label style="display:flex; align-items:flex-start; gap:6px; opacity:0.9;">
          <input type="checkbox" checked disabled />
          <span><strong>Essential</strong> – security, core features, forms. Always on.</span>
        </label>

        <label style="display:flex; align-items:flex-start; gap:6px; opacity:0.95;">
          <input id="hp-cc-analytics" type="checkbox" checked />
          <span><strong>Analytics</strong> – Google Analytics to understand what pages and features are used.</span>
        </label>

        <label style="display:flex; align-items:flex-start; gap:6px; opacity:0.95;">
          <input id="hp-cc-marketing" type="checkbox" />
          <span><strong>Marketing</strong> – ad pixels (Meta, TikTok, Google Ads) to measure campaigns & retarget.</span>
        </label>
      </div>

      <div style="display:flex; gap:6px; justify-content:flex-end; flex-wrap:wrap; margin-top:2px;">
        <button id="hp-cc-reject"
          style="flex:1; min-width:90px; padding:6px 10px; border-radius:999px; border:1px solid #6B7280;
          background:transparent; color:#E5E7EB; cursor:pointer; font-size:12px;">
          Reject non-essential
        </button>

        <button id="hp-cc-save"
          style="flex:1; min-width:90px; padding:6px 10px; border-radius:999px; border:none;
          background:#374151; color:#E5E7EB; cursor:pointer; font-size:12px;">
          Save choices
        </button>

        <button id="hp-cc-accept"
          style="flex:1; min-width:90px; padding:6px 10px; border-radius:999px; border:none;
          background:#10B981; color:#111827; cursor:pointer; font-size:12px; font-weight:600;">
          Accept all
        </button>
      </div>

      <div style="margin-top:4px; font-size:10px; opacity:0.6;">
        Change this anytime via “Cookie Settings” in the footer.
      </div>
    `;

    document.body.appendChild(wrapper);

    const analyticsCheckbox = document.getElementById("hp-cc-analytics");
    const marketingCheckbox = document.getElementById("hp-cc-marketing");
    const btnReject = document.getElementById("hp-cc-reject");
    const btnSave = document.getElementById("hp-cc-save");
    const btnAccept = document.getElementById("hp-cc-accept");

    btnAccept.addEventListener("click", function () {
      const prefs = { essential: true, analytics: true, marketing: true };
      savePreferences(prefs);
      applyConsent(prefs);
      wrapper.remove();
    });

    btnReject.addEventListener("click", function () {
      const prefs = { essential: true, analytics: false, marketing: false };
      savePreferences(prefs);
      applyConsent(prefs);
      wrapper.remove();
    });

    btnSave.addEventListener("click", function () {
      const prefs = {
        essential: true,
        analytics: !!analyticsCheckbox.checked,
        marketing: !!marketingCheckbox.checked,
      };
      savePreferences(prefs);
      applyConsent(prefs);
      wrapper.remove();
    });
  }

  function init() {
    const prefs = getSavedPreferences();
    if (prefs) {
      applyConsent(prefs);
    } else {
      createBanner();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  // Public function for "Cookie Settings" link in footer
  window.showHPCookieSettings = function () {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) {}
    createBanner();
  };
})();