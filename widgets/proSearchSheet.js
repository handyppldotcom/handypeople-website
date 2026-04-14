// proSearchSheet.js
// Drop-in sheet that mimics Lyft's Destination screen, customized for Handy People.
// ✅ Firestore-backed proTitle autocomplete (services.proTitle)
// ✅ Google Places-backed address suggestions (real addresses while typing)
// ✅ Shows BOTH result lists directly under their respective inputs (dropdown style)
// ✅ Pro title dropdown FLOATS over (covers) the Address row (like you asked)
// ✅ Address suggestions dropdown is TIGHT (touching bottom of address row)
// Usage: ProSearchSheet.mount({ onSubmit: (payload)=>{}, initialPro:"", initialAddress:"" })

(function () {
  const CSS_ID = "hpProSearchSheetStyles";
  const ROOT_ID = "hpProSearchRoot";

  const DEFAULTS = {
    historyKey: "hp_pro_search_history_v1",
    maxHistory: 8,

    // Pro title behavior
    requireKnownProTitle: true,
    maxSuggestedTitles: 10,

    // Address behavior (Google Places)
    placesCountry: "us",
    maxAddressSuggestions: 8,
    minAddressChars: 3,
    addressDebounceMs: 120,

    // Optional: list behavior
    hideRecentWhileTyping: true,
  };

  // -----------------------------
  // Tiny helpers
  // -----------------------------
  function escapeHtml(s) {
    return String(s)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function debounce(fn, ms) {
    let t = null;
    return function (...args) {
      clearTimeout(t);
      t = setTimeout(() => fn.apply(this, args), ms);
    };
  }

  function injectStyles() {
    if (document.getElementById(CSS_ID)) return;

    const style = document.createElement("style");
    style.id = CSS_ID;
    style.textContent = `
:root{
  --ps-bg:#ffffff;
  --ps-ink:#0f172a;
  --ps-muted:#64748b;
  --ps-stroke:rgba(15,23,42,.12);
  --ps-pill:#f1f5f9;

  /* Handy People */
  --ps-accent:#10b981;
  --ps-accent2:#0f766e;

  --ps-shadow: 0 22px 50px rgba(2,6,23,.22);
  --ps-radius: 22px;

  --ps-safeTop: env(safe-area-inset-top, 0px);
  --ps-safeBottom: env(safe-area-inset-bottom, 0px);

  /* ✅ Mobile viewport fix (set by JS below) */
  --ps-vh: 1vh;

  /* ✅ Responsive spacing scale */
  --ps-gutter: clamp(10px, 3.6vw, 18px);
  --ps-gap: clamp(8px, 2.8vw, 12px);
  --ps-r: clamp(18px, 4.2vw, 24px);

  --ps-title: clamp(16px, 4.8vw, 20px);
  --ps-label: clamp(11px, 2.8vw, 12px);
  --ps-input: clamp(15px, 4.1vw, 17px);
  --ps-sub: clamp(12px, 3.2vw, 13px);

  --ps-rowPadY: clamp(10px, 3.2vw, 12px);
  --ps-rowPadX: clamp(10px, 3.2vw, 12px);
}

* { box-sizing:border-box; }
#${ROOT_ID}{ position:fixed; inset:0; z-index:9999; pointer-events:none; }

/* Scrim */
.hp-ps-scrim{
  position:fixed; inset:0;
  background: rgba(2,6,23,.40);
  backdrop-filter: blur(2px);
  opacity:0;
  pointer-events:none;
  transition: opacity .18s ease;
  z-index: 9998;
  touch-action: none;
}
.hp-ps-scrim.show{ opacity:1; pointer-events:auto; }

/* ✅ Sheet container (centers on big screens, full on mobile) */
.hp-ps-sheet{
  position:fixed;
  left:0; right:0;
  top:0;
  height: calc(var(--ps-vh) * 100);
  background: var(--ps-bg);
  z-index: 9999;

  transform: translateY(110%);
  pointer-events:none;
  transition: transform .22s ease;
  display:flex;
  flex-direction:column;

  border-top-left-radius: var(--ps-r);
  border-top-right-radius: var(--ps-r);
  overflow:hidden;
  box-shadow: var(--ps-shadow);

  width: min(760px, 100%);
  margin: 0 auto;
}
.hp-ps-sheet.open{ transform: translateY(0); pointer-events:auto; }

/* If screen is small, go truly edge-to-edge */
@media (max-width: 520px){
  .hp-ps-sheet{
    width:100%;
    margin:0;
    border-top-left-radius: var(--ps-r);
    border-top-right-radius: var(--ps-r);
  }
}

/* Header row */
.hp-ps-top{
  padding: calc(var(--ps-safeTop) + 10px) var(--ps-gutter) 10px;
  display:flex;
  align-items:center;
  gap: var(--ps-gap);
}
.hp-ps-x{
  width: clamp(38px, 10vw, 42px);
  height: clamp(38px, 10vw, 42px);
  border-radius: clamp(12px, 3.5vw, 14px);
  border:1px solid var(--ps-stroke);
  background:#fff;
  display:grid; place-items:center;
  cursor:pointer;
  flex:0 0 auto;
  -webkit-tap-highlight-color: transparent;
}
.hp-ps-title{
  font-weight:900;
  font-size: var(--ps-title);
  color:var(--ps-ink);
  letter-spacing:-.01em;
  flex:1;
  text-align:center;
  margin-right: clamp(38px, 10vw, 42px);
  white-space: nowrap;
  overflow:hidden;
  text-overflow: ellipsis;
  min-width:0;
}

/* Chips */
.hp-ps-chips{
  display:flex;
  gap: var(--ps-gap);
  padding: 0 var(--ps-gutter) 12px;
  overflow:auto;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
}
.hp-ps-chips::-webkit-scrollbar{ display:none; }
.hp-ps-chip{
  flex:0 0 auto;
  padding: clamp(9px, 2.8vw, 10px) clamp(10px, 3.2vw, 12px);
  border-radius:999px;
  background: #fff;
  border:1px solid var(--ps-stroke);
  color:var(--ps-ink);
  font-weight:900;
  font-size: clamp(12px, 3.3vw, 13px);
  display:flex;
  align-items:center;
  gap:8px;
  cursor:pointer;
  user-select:none;
  -webkit-tap-highlight-color: transparent;
  white-space: nowrap;
}
.hp-ps-chip:active{ transform: translateY(1px); }
.hp-ps-chip svg{ opacity:.75; }

/* Fields card */
.hp-ps-card{
  margin: 0 var(--ps-gutter) 10px;
  border: 1px solid var(--ps-stroke);
  border-radius: clamp(16px, 4.5vw, 18px);
  overflow: visible;
  background:#fff;
}

/* ✅ Stacking contexts for overlay behavior */
.hp-ps-fieldRow{
  display:flex;
  align-items:flex-start;
  gap: var(--ps-gap);
  padding: var(--ps-rowPadY) var(--ps-rowPadX);
  position: relative;
  z-index:1;
}
.hp-ps-fieldRow + .hp-ps-fieldRow{
  border-top: 1px solid rgba(15,23,42,.08);
}
.hp-ps-fieldRow.hp-ps-proRow{ z-index: 5; } /* ✅ pro dropdown can cover address row */
.hp-ps-fieldRow.hp-ps-addrRow{ z-index: 1; }

.hp-ps-dot{
  width:12px; height:12px;
  border-radius:999px;
  margin-top:4px;
  flex:0 0 auto;
}
.hp-ps-dot.send{
  background: var(--ps-accent);
  box-shadow: 0 0 0 5px rgba(16,185,129,.14);
}
.hp-ps-dot.addr{
  background: #ec4899;
  box-shadow: 0 0 0 5px rgba(236,72,153,.10);
}

.hp-ps-label{
  font-size: var(--ps-label);
  font-weight:900;
  color: var(--ps-muted);
  margin:0 0 2px;
  letter-spacing: .01em;
}

.hp-ps-input{
  width:100%;
  border:0;
  outline:none;
  font-size: var(--ps-input);
  font-weight:900;
  color: var(--ps-ink);
  padding:0;
  background:transparent;

  min-width:0;
  max-width:100%;
  overflow:hidden;
  text-overflow: ellipsis;
}
.hp-ps-input::placeholder{
  color: rgba(100,116,139,.85);
  font-weight:900;
}

.hp-ps-addBtn{
  width: clamp(34px, 9vw, 36px);
  height: clamp(34px, 9vw, 36px);
  border-radius:999px;
  border:1px solid var(--ps-stroke);
  background:#fff;
  display:grid; place-items:center;
  cursor:pointer;
  flex:0 0 auto;
  margin-left: 6px;
  -webkit-tap-highlight-color: transparent;
}

/* Main list (Recent + Shortcuts only) */
.hp-ps-list{
  padding: 4px 6px calc(12px + var(--ps-safeBottom));
  overflow:auto;
  -webkit-overflow-scrolling: touch;
  flex:1;
  min-height:0;
}

.hp-ps-item{
  display:flex;
  align-items:center;
  gap: var(--ps-gap);
  padding: 12px 10px;
  border-radius: 16px;
  cursor:pointer;
  user-select:none;
  -webkit-tap-highlight-color: transparent;
  min-width:0;
}
.hp-ps-item:hover{ background: rgba(2,6,23,.03); }

.hp-ps-ico{
  width:34px; height:34px;
  border-radius: 14px;
  display:grid; place-items:center;
  background: rgba(16,185,129,.12);
  border:1px solid rgba(16,185,129,.22);
  flex:0 0 auto;
}
.hp-ps-item .t{
  font-weight:900;
  font-size: clamp(13px, 3.6vw, 14px);
  color: var(--ps-ink);
  line-height:1.15;
  min-width:0;
  overflow:hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.hp-ps-item .s{
  font-size: var(--ps-sub);
  font-weight:800;
  color: var(--ps-muted);
  margin-top:3px;
  overflow:hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Bottom action */
.hp-ps-actionBar{
  position:sticky;
  bottom:0;
  padding: 10px var(--ps-gutter) calc(12px + var(--ps-safeBottom));
  background: linear-gradient(to top, rgba(255,255,255,.98), rgba(255,255,255,.80));
  backdrop-filter: blur(10px);
  border-top: 1px solid rgba(15,23,42,.06);
}
.hp-ps-btn{
  width:100%;
  border:0;
  border-radius: clamp(14px, 4.2vw, 16px);
  padding: clamp(12px, 3.8vw, 14px);
  font-weight:900;
  font-size: clamp(15px, 4.3vw, 16px);
  color:#fff;
  cursor:pointer;
  background: linear-gradient(135deg, var(--ps-accent), var(--ps-accent2));
  box-shadow: 0 16px 30px rgba(16,185,129,.16);
  -webkit-tap-highlight-color: transparent;
}
.hp-ps-btn:active{ transform: translateY(1px); }
.hp-ps-btn[disabled]{ opacity:.55; cursor:not-allowed; }

/* prevent body scroll when open */
body.hp-ps-lock{
  overflow:hidden !important;
  height:100% !important;
  overscroll-behavior:none;
  touch-action:none;
}

/* ✅ Dropdown under each field (TIGHT + overlays next row) */
.hp-ps-suggestBox{
  position:absolute;
  left: var(--ps-rowPadX);
  right: var(--ps-rowPadX);

  /* ✅ TOUCH the row */
  top: 100%;

  background:#fff;
  border:1px solid var(--ps-stroke);
  border-radius: 16px;
  box-shadow: 0 18px 44px rgba(2,6,23,.14);

  max-height: min(300px, calc((var(--ps-vh) * 100) - 220px));
  overflow:auto;
  -webkit-overflow-scrolling: touch;
  display:none;

  /* ✅ above other row */
  z-index: 80;

  min-width:0;

  /* ✅ remove "gap" look */
  margin-top: -1px;
}
.hp-ps-suggestBox.show{ display:block; }

.hp-ps-suggestBox .hp-ps-item{
  padding: 10px 10px;
  border-radius: 14px;
}

.hp-ps-suggestHdr{
  padding:10px 10px 6px;
  font-weight:900;
  font-size:12px;
  color:rgba(100,116,139,.95);
}

/* Hide native datalist chevrons */
input[list]::-webkit-calendar-picker-indicator { display: none !important; }

/* ✅ Tiny height devices (landscape phones) */
@media (max-height: 540px){
  .hp-ps-top{ padding: calc(var(--ps-safeTop) + 8px) var(--ps-gutter) 6px; }
  .hp-ps-chips{ padding: 0 var(--ps-gutter) 8px; }
  .hp-ps-actionBar{ padding: 8px var(--ps-gutter) calc(10px + var(--ps-safeBottom)); }
  .hp-ps-suggestBox{ max-height: min(240px, calc((var(--ps-vh) * 100) - 190px)); }
}
`;
    document.head.appendChild(style);
  }

  // -----------------------------
// Firestore server index (from "servers")
// ✅ show ONLY displayName in UI
// ✅ match against displayName + aliases
// ✅ return real serverId (doc id) for bookingflow
// -----------------------------
let _hpServerIndex = null;
let _hpServerIndexLoading = null;


async function loadServerIndexFromServers() {
  if (_hpServerIndex) return _hpServerIndex;
  if (_hpServerIndexLoading) return _hpServerIndexLoading;

  _hpServerIndexLoading = (async () => {
    const { db } = await import("/widgets/firebase/firebaseInit.js");
    const { collection, getDocs } = await import("/widgets/firebase/firestore10_8_1.js");

    const snap = await getDocs(collection(db, "servers"));

    const list = [];
    snap.forEach((d) => {
      const data = d.data() || {};
      const displayName = String(data?.identity?.displayName || "").trim();
      if (!displayName) return;

      const aliases = Array.isArray(data?.identity?.searchAliases)
        ? data.identity.searchAliases
        : [];

      list.push({
        serverId: d.id, // ✅ real doc id e.g. "handyman"
        displayName,
        aliases: aliases.map(a => String(a || "").trim()).filter(Boolean),
      });
    });

    // sort stable
    list.sort((a, b) => a.displayName.localeCompare(b.displayName));
    _hpServerIndex = list;
    return list;
  })();

  return _hpServerIndexLoading;
}

// Used only for validation that the chosen title is a real displayName
async function loadProTitlesFromServers() {
  const idx = await loadServerIndexFromServers();
  return idx.map(x => x.displayName);
}


  function applyMobileVh() {
    const set = () => {
      const vh = window.innerHeight * 0.01;
      document.documentElement.style.setProperty("--ps-vh", `${vh}px`);
    };
    set();
    window.addEventListener("resize", set, { passive: true });
    window.addEventListener("orientationchange", set, { passive: true });
    return () => {
      window.removeEventListener("resize", set);
      window.removeEventListener("orientationchange", set);
    };
  }

  function h(tag, attrs = {}, children = []) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "class") el.className = v;
      else if (k === "html") el.innerHTML = v;
      else if (k.startsWith("on") && typeof v === "function") {
        el.addEventListener(k.slice(2).toLowerCase(), v);
      } else el.setAttribute(k, v);
    }
    (Array.isArray(children) ? children : [children]).forEach((c) => {
      if (c == null) return;
      if (typeof c === "string") el.appendChild(document.createTextNode(c));
      else el.appendChild(c);
    });
    return el;
  }

  function loadHistory(key) {
    try {
      const raw = localStorage.getItem(key);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function toServerSlug(name){
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}


  function saveHistory(key, max, entry) {
    const list = loadHistory(key);
    const normalized = {
      pro: (entry.pro || "").trim(),
      address: (entry.address || "").trim(),
      ts: Date.now(),
    };

    if (!normalized.pro && !normalized.address) return list;

    const dedup = list.filter(
      (x) =>
        (x.pro || "").trim().toLowerCase() !== normalized.pro.toLowerCase() ||
        (x.address || "").trim().toLowerCase() !== normalized.address.toLowerCase()
    );

    dedup.unshift(normalized);
    const clipped = dedup.slice(0, max);

    try {
      localStorage.setItem(key, JSON.stringify(clipped));
    } catch (_) {}
    return clipped;
  }

  function iconForType(type) {
    if (type === "address") return "🏁";
    if (type === "suggested") return "👤";
    if (type === "history") return "📍";
    if (type === "home") return "🏠";
    if (type === "work") return "💼";
    return "➕";
  }

  function formatSub(entry) {
    const addr = entry.address || "";
    const ago = entry.ts ? timeAgo(entry.ts) : "";
    if (ago) return `${addr} • ${ago}`;
    return addr;
  }

  function timeAgo(ts) {
    const s = Math.max(1, Math.floor((Date.now() - ts) / 1000));
    const m = Math.floor(s / 60);
    const h = Math.floor(m / 60);
    const d = Math.floor(h / 24);
    if (d >= 1) return `${d}d ago`;
    if (h >= 1) return `${h}h ago`;
    if (m >= 1) return `${m}m ago`;
    return `${s}s ago`;
  }

  // (kept for compatibility; we don't rely on native datalist UI)
  function ensureDatalist(rootEl) {
    let dl = rootEl.querySelector("#hpProTitles");
    if (!dl) {
      dl = document.createElement("datalist");
      dl.id = "hpProTitles";
      rootEl.appendChild(dl);
    }
    return dl;
  }

  async function hydrateDatalist(rootEl) {
    const dl = ensureDatalist(rootEl);
    dl.innerHTML = `<option value="Loading…"></option>`;

    try {
      const titles = await loadProTitlesFromServers();
      dl.innerHTML = titles.map((t) => `<option value="${escapeHtml(t)}"></option>`).join("");
      return titles;
    } catch (e) {
      console.warn("Failed to load servers titles:", e);
      dl.innerHTML = `<option value="(Couldn’t load titles)"></option>`;
      return [];
    }
  }

  function isKnownTitle(t, titles) {
    const v = String(t || "").trim();
    if (!v) return false;
    return Array.isArray(titles) && titles.includes(v);
  }

  function header(text) {
  return h("div", { class: "hp-ps-suggestHdr" }, text);
}


  // -----------------------------
  // Google Places (Address) Suggestions
  // -----------------------------
  function setupPlacesAutocomplete({ inputEl, mountEl, opts, onPick }) {
  let active = true;
  let lastReq = 0;

  // ✅ block the next render after selecting a suggestion
  let suppressNextRender = false;

  function clear() {
    if (!mountEl) return;
    mountEl.innerHTML = "";
    mountEl.classList.remove("show");
  }

  async function getLatLngFromPlaceId(placeId) {
  if (!placeId || !window.google?.maps) return { lat: null, lng: null };

  // PlacesService needs a DOM node
  const dummy = document.createElement("div");
  const svc = new google.maps.places.PlacesService(dummy);

  return await new Promise((resolve) => {
    svc.getDetails(
      { placeId, fields: ["geometry"] },
      (place, status) => {
        if (status !== google.maps.places.PlacesServiceStatus.OK || !place?.geometry?.location) {
          return resolve({ lat: null, lng: null });
        }
        const loc = place.geometry.location;
        resolve({ lat: typeof loc.lat === "function" ? loc.lat() : null, lng: typeof loc.lng === "function" ? loc.lng() : null });
      }
    );
  });
}


  // ✅ MUST be above addRow/render so pick() can call it
  function closeAndSuppressOnce() {
    suppressNextRender = true; // prevents immediate reopen from debounced input
    clear();                   // hides dropdown now
  }

  function addRow({ main, secondary, placeId }) {
    const row = h("div", { class: "hp-ps-item" }, [
      h("div", { class: "hp-ps-ico" }, iconForType("address")),
      h("div", { style: "flex:1;min-width:0;" }, [
        h("div", { class: "t" }, main),
        h("div", { class: "s" }, secondary || ""),
      ]),
    ]);

    const pick = async () => {
  closeAndSuppressOnce();

  const addressText = secondary ? `${main}, ${secondary}` : main;
  inputEl.value = addressText;

  const { lat, lng } = await getLatLngFromPlaceId(placeId);

  onPick?.({ placeId, address: addressText, lat, lng });

  inputEl.dispatchEvent(new Event("input", { bubbles: true }));
  inputEl.blur();
};


    // ✅ mobile-safe (fires before blur)
    row.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      pick();
    });
    row.addEventListener("click", pick);

    mountEl.appendChild(row);
  }

  async function render(qRaw) {
    if (!active) return;

    // ✅ don’t reopen right after a pick sets the value
    if (suppressNextRender) {
      suppressNextRender = false;
      return;
    }

    const q = String(qRaw || "").trim();
    clear();

    if (!q || q.length < (opts.minAddressChars || 3)) return;

    mountEl.classList.add("show");
    mountEl.appendChild(header("Suggested addresses"));

    if (!window.google?.maps?.places) {
      mountEl.appendChild(
        h(
          "div",
          { style: "padding:10px 10px;font-weight:900;font-size:12px;color:rgba(100,116,139,.95);" },
          "Loading maps…"
        )
      );
      return;
    }

    const reqId = ++lastReq;
    const svc = new google.maps.places.AutocompleteService();

    const preds = await new Promise((resolve) => {
      svc.getPlacePredictions(
        {
          input: q,
          componentRestrictions: opts.placesCountry ? { country: opts.placesCountry } : undefined,
        },
        (p, status) => {
          if (status !== google.maps.places.PlacesServiceStatus.OK || !p) return resolve([]);
          resolve(p);
        }
      );
    });

    if (!active || reqId !== lastReq) return;

    const slice = preds.slice(0, opts.maxAddressSuggestions || 8);
    if (!slice.length) {
      clear();
      return;
    }

    mountEl.innerHTML = "";
    mountEl.classList.add("show");
    mountEl.appendChild(header("Suggested addresses"));

    slice.forEach((p) => {
      const main = p.structured_formatting?.main_text || p.description || "";
      const secondary = p.structured_formatting?.secondary_text || "";
      addRow({ main, secondary, placeId: p.place_id });
    });
  }

  const onInput = debounce(() => render(inputEl.value), opts.addressDebounceMs || 120);
  inputEl.addEventListener("input", onInput);

  inputEl.addEventListener("blur", () => setTimeout(() => clear(), 120));

  // initial
  render(inputEl.value);

  return function cleanup() {
    active = false;
    inputEl.removeEventListener("input", onInput);
    clear();
  };
}


  // -----------------------------
  // ProSearchSheet
  // -----------------------------
  const ProSearchSheet = {
    _mounted: false,
    _opts: null,
    _root: null,
    _scrim: null,
    _sheet: null,
    _proInput: null,
    _addrInput: null,
    _btn: null,
    _serverIndex: [],
    _pickedServer: null,
    _suppressClearPickedServerOnce: false,
    _suppressClearPickedPlaceOnce: false,

    // dropdowns + list
    _proSuggestBox: null,
    _addrSuggestBox: null,
    _mainListBox: null,

    _history: [],

    // Firestore titles
    _titles: [],
    _titlesReady: false,

    // Places
    _placesCleanup: null,
    _pickedPlace: null,

    _vhCleanup: null,

    async _ensureTitlesLoaded() {
      if (this._titlesReady) return this._titles;
      if (!this._root) return [];

      const titles = await hydrateDatalist(this._root);
      this._titles = Array.isArray(titles) ? titles : [];
      this._titlesReady = true;
      this._serverIndex = await loadServerIndexFromServers();


      // refresh dropdown if user is already typing
      this._renderProSuggestions();

      return this._titles;
    },

    _hideProDropdown() {
      if (!this._proSuggestBox) return;
      this._proSuggestBox.classList.remove("show");
      this._proSuggestBox.innerHTML = "";
    },

    _showProDropdown(items) {
  const box = this._proSuggestBox;
  if (!box) return;

  box.innerHTML = "";

  if (!items || !items.length) {
    box.classList.remove("show");
    return;
  }

  box.classList.add("show");

  items.forEach((it) => {
    const row = h("div", { class: "hp-ps-item" }, [
      h("div", { class: "hp-ps-ico" }, iconForType("suggested")),
      h("div", { style: "flex:1;min-width:0;" }, [
        h("div", { class: "t" }, it.displayName),
        h("div", { class: "s" }, "Tap to select"),
      ]),
    ]);

    const pick = () => {
 this._pickedServer = it;
this._proInput.value = it.displayName;
this._hideProDropdown();
this._updateButton?.();
this._addrInput?.focus();
};


    row.addEventListener("pointerdown", (e) => { e.preventDefault(); pick(); });
    row.addEventListener("click", pick);

    box.appendChild(row);
  });
},

    _renderProSuggestions() {
  if (!this._proInput) return;

  const focused = document.activeElement === this._proInput;
  const q = (this._proInput.value || "").trim().toLowerCase();

  if (!focused || q.length < 1) {
    this._hideProDropdown();
    return;
  }

  if (!this._titlesReady) {
    this._hideProDropdown();
    return;
  }

  const idx = Array.isArray(this._serverIndex) ? this._serverIndex : [];

  const matches = idx
    .filter((s) => {
      const dn = s.displayName.toLowerCase();
      if (dn.includes(q)) return true;
      return (s.aliases || []).some(a => String(a).toLowerCase().includes(q));
    })
    .sort((a, b) => {
      const aStarts = a.displayName.toLowerCase().startsWith(q) ? 0 : 1;
      const bStarts = b.displayName.toLowerCase().startsWith(q) ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
      return a.displayName.localeCompare(b.displayName);
    })
    .slice(0, this._opts.maxSuggestedTitles || 10);

  this._showProDropdown(matches);
},

_setPickedServerByName(name) {
  const n = String(name || "").trim();
  if (!n) return false;

  const idx = Array.isArray(this._serverIndex) ? this._serverIndex : [];
  const hit = idx.find(s => String(s.displayName || "").trim().toLowerCase() === n.toLowerCase());

  if (!hit) return false;

  this._pickedServer = hit;

  // set input without "user typed" behavior clearing it
  this._suppressClearPickedServerOnce = true;
  if (this._proInput) {
    this._proInput.value = hit.displayName;
    this._proInput.dispatchEvent(new Event("input", { bubbles: true }));
  }

  this._updateButton?.();
  return true;
},


    mount(opts = {}) {
      injectStyles();
      this._vhCleanup = applyMobileVh();

      if (this._mounted) return this;

      this._opts = { ...DEFAULTS, ...opts };
      this._history = loadHistory(this._opts.historyKey);

      // Root
      const root = h("div", { id: ROOT_ID });

      // Scrim + sheet
      const scrim = h("div", { class: "hp-ps-scrim" });
      const sheet = h("div", { class: "hp-ps-sheet", role: "dialog", "aria-modal": "true" });

      // Header
      const closeBtn = h("button", {
        class: "hp-ps-x",
        type: "button",
        onClick: () => this.close(),
        "aria-label": "Close",
        html: `
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
          </svg>
        `,
      });

      const title = h("div", { class: "hp-ps-title" }, "Send a Pro");
      const top = h("div", { class: "hp-ps-top" }, [closeBtn, title]);

      // Chips row
      const chip1 = h("div", { class: "hp-ps-chip", onClick: () => this._opts.onSchedule?.() }, [
        h("span", {
          html: `
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M7 3v3M17 3v3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
            <path d="M4 8h16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
            <path d="M6 5h12a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z" stroke="currentColor" stroke-width="2"/>
          </svg>
        `,
        }),
        "Schedule ahead",
      ]);

      const chip2 = h("div", { class: "hp-ps-chip", onClick: () => this._opts.onChangeRider?.() }, [
        h("span", {
          html: `
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4Z" stroke="currentColor" stroke-width="2"/>
            <path d="M20 21a8 8 0 0 0-16 0" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
          </svg>
        `,
        }),
        "Change rider",
      ]);

      const chips = h("div", { class: "hp-ps-chips" }, [chip1, chip2]);

      // Inputs
      const proInput = h("input", {
        class: "hp-ps-input",
        type: "text",
        inputmode: "text",
        placeholder: "Search a pro title… (Appliance Technician, Plumber, Electrician)",
        value: this._opts.initialPro || "",
        autocomplete: "off",
      });

      const addrInput = h("input", {
        class: "hp-ps-input",
        type: "text",
        inputmode: "text",
        placeholder: "Start typing an address… (123 G S…)",
        value: this._opts.initialAddress || "",
        autocomplete: "off",
      });

      // inside mount(), after you create btn/proInput/addrInput
this._updateButton = () => {
  const hasServer = !!this._pickedServer?.serverId;   // must pick from list
  const hasPlace  = !!this._pickedPlace?.placeId;     // must pick from Google
  btn.disabled = !(hasServer && hasPlace);
};


      // Dropdown boxes (under each field)
      const proSuggestBox = h("div", { class: "hp-ps-suggestBox", id: "hpProSuggestBox" });
      const addrSuggestBox = h("div", { class: "hp-ps-suggestBox", id: "hpAddrSuggestBox" });

      const proRow = h("div", { class: "hp-ps-fieldRow hp-ps-proRow" }, [
        h("div", { class: "hp-ps-dot send" }),
        h("div", { style: "flex:1;min-width:0;" }, [
          h("div", { class: "hp-ps-label" }, "Send"),
          proInput,
        ]),
        h("button", {
          class: "hp-ps-addBtn",
          type: "button",
          title: "Use a recent pro title",
          onClick: () => {
            const first = this._history.find((x) => (x.pro || "").trim());
            if (first) {
              proInput.value = first.pro;
              proInput.dispatchEvent(new Event("input", { bubbles: true }));
              proInput.focus();
            }
          },
          html: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
                </svg>`,
        }),
        proSuggestBox, // ✅ FLOATS OVER ADDRESS ROW
      ]);

      const addrRow = h("div", { class: "hp-ps-fieldRow hp-ps-addrRow" }, [
        h("div", { class: "hp-ps-dot addr" }),
        h("div", { style: "flex:1;min-width:0;" }, [
          h("div", { class: "hp-ps-label" }, "Address"),
          addrInput,
        ]),
        addrSuggestBox, // ✅ TIGHT (touching)
      ]);

      const card = h("div", { class: "hp-ps-card" }, [proRow, addrRow]);

      // Main list (Recent + Shortcuts only)
      const listWrap = h("div", { class: "hp-ps-list" });
      const mainListBox = h("div", { id: "hpMainListBox" });
      listWrap.appendChild(mainListBox);

      // Action bar
      const btn = h("button", { class: "hp-ps-btn", type: "button", disabled: true }, "Continue");
      const actionBar = h("div", { class: "hp-ps-actionBar" }, [btn]);

      // Assemble
      sheet.appendChild(top);
      sheet.appendChild(chips);
      sheet.appendChild(card);
      sheet.appendChild(listWrap);
      sheet.appendChild(actionBar);

      root.appendChild(scrim);
      root.appendChild(sheet);

      // (compat) datalist lives in root
      ensureDatalist(root);

      document.body.appendChild(root);

      root.classList.remove("is-open");
      root.style.display = "none";


      // Store refs
      this._mounted = true;
      this._root = root;
      this._scrim = scrim;
      this._sheet = sheet;
      this._proInput = proInput;
      this._addrInput = addrInput;
      this._btn = btn;
      this._proSuggestBox = proSuggestBox;
      this._addrSuggestBox = addrSuggestBox;
      this._mainListBox = mainListBox;

      // Events
      scrim.addEventListener("click", () => this.close());

      const updateButton = () => {
  const hasServer = !!this._pickedServer?.serverId;  // ✅ must be selected
  const hasPlace  = !!this._pickedPlace?.placeId;    // ✅ must be selected
  btn.disabled = !(hasServer && hasPlace);
};



     const onInput = (e) => {
  if (e?.target === proInput) {
    if (this._suppressClearPickedServerOnce) {
      this._suppressClearPickedServerOnce = false;
    } else {
      this._pickedServer = null; // user typed -> must re-pick
    }
  }

  if (e?.target === addrInput) {
    if (this._suppressClearPickedPlaceOnce) {
      this._suppressClearPickedPlaceOnce = false;
    } else {
      const current = (addrInput.value || "").trim();
      const pickedAddr = (this._pickedPlace?.address || "").trim();
      if (!this._pickedPlace || current !== pickedAddr) this._pickedPlace = null;
    }
  }

  this._updateButton?.();
  this.renderList();
  this._renderProSuggestions();
};




      proInput.addEventListener("input", onInput);
      addrInput.addEventListener("input", onInput);

      proInput.addEventListener("focus", () => {
        this._renderProSuggestions();
        this.renderList();
      });

      proInput.addEventListener("blur", () => setTimeout(() => this._hideProDropdown(), 120));

      // When pressing enter on pro, go to address
      proInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          addrInput.focus();
        }
      });

      // When pressing enter on address, submit if ready
      addrInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          if (!btn.disabled) btn.click();
        }
      });

      // Submit
      btn.addEventListener("click", async () => {
  const payload = {
  proTitle: (proInput.value || "").trim(),
  serverId: this._pickedServer?.serverId || null, // ✅ real doc id (handyman)
  address: (addrInput.value || "").trim(),
  placeId: this._pickedPlace?.placeId || null,
  lat: this._pickedPlace?.lat ?? null,
  lng: this._pickedPlace?.lng ?? null,
};

if (!payload.serverId) {
  alert("Pick a professional title from the suggestions (start typing, then tap one).");
  proInput.focus();
  return;
}

  // ✅ Require picking from Google suggestions
  if (!payload.placeId) {
    alert("Please tap a suggested address so we can pin it on the map.");
    addrInput.focus();
    return;
  }

  this._history = saveHistory(this._opts.historyKey, this._opts.maxHistory, {
    pro: payload.proTitle,
    address: payload.address,
  });

  this._opts.onSubmit?.(payload);
  this.close();
});


      // Address suggestions under address field
      this._placesCleanup = setupPlacesAutocomplete({
  inputEl: addrInput,
  mountEl: addrSuggestBox,
  opts: this._opts,
  onPick: (meta) => {
    this._pickedPlace = meta;
    this._updateButton?.();
  },
});


      // Initial render
      this._updateButton?.();
      this.renderList();
      this._renderProSuggestions();

      // Load titles async
      this._ensureTitlesLoaded();

      return this;
    },

    renderList() {
      if (!this._mainListBox) return;

      const proQRaw = (this._proInput?.value || "").trim();
      const proQ = proQRaw.toLowerCase();

      const addrQRaw = (this._addrInput?.value || "").trim();
      const addrQ = addrQRaw.toLowerCase();

      const shortcuts = [
        { type: "work", title: "Add work", subtitle: "" },
        { type: "home", title: "Add home", subtitle: "" },
        { type: "custom", title: "Add custom shortcut", subtitle: "" },
      ];

      const hist = (this._history || []).map((x) => ({
        type: "history",
        title: x.pro ? x.pro : "(no pro title)",
        subtitle: formatSub(x),
        pro: x.pro || "",
        address: x.address || "",
        ts: x.ts,
      }));

      const filteredHist = hist.filter((h) => {
        const okPro =
          !proQ ||
          (h.pro || "").toLowerCase().includes(proQ) ||
          (h.title || "").toLowerCase().includes(proQ);

        const okAddr =
          !addrQ ||
          (h.address || "").toLowerCase().includes(addrQ) ||
          (h.subtitle || "").toLowerCase().includes(addrQ);

        return okPro && okAddr;
      });

      const section = (label) =>
        h(
          "div",
          { style: "padding:10px 10px 4px;font-weight:900;font-size:12px;color:rgba(100,116,139,.95);" },
          label
        );

      this._mainListBox.innerHTML = "";

      // ✅ No suggested pros here anymore (only dropdown under pro input)

      const typingPro = proQ.length >= 1;
      const typingAddr = addrQ.length >= 1;
      const hideRecentWhileTyping = !!this._opts.hideRecentWhileTyping;

      if (!hideRecentWhileTyping || (!typingPro && !typingAddr)) {
        if (filteredHist.length) {
          this._mainListBox.appendChild(section("Recent"));
          filteredHist.forEach((it) => this._mainListBox.appendChild(this._renderItem(it)));
        }
      }

      this._mainListBox.appendChild(section("Shortcuts"));
      shortcuts.forEach((it) => this._mainListBox.appendChild(this._renderItem(it)));
    },

    _renderItem(it) {
      const ico = h("div", { class: "hp-ps-ico" }, iconForType(it.type));
      const t = h("div", { class: "t" }, it.title);
      const s = h("div", { class: "s" }, it.subtitle || "");
      const txt = h("div", { style: "flex:1;min-width:0;" }, [t, s]);

      const row = h("div", { class: "hp-ps-item" }, [ico, txt]);

      const pick = () => {
        if (it.type === "history") {
          if (this._proInput) this._proInput.value = it.pro || "";
          if (this._addrInput) this._addrInput.value = it.address || "";
          this._pickedPlace = null;
          this._proInput?.dispatchEvent(new Event("input", { bubbles: true }));
          this._addrInput?.dispatchEvent(new Event("input", { bubbles: true }));
          this._addrInput?.focus();
          this._pickedServer = null;
          this._updateButton?.();

          return;
        }

        if (it.type === "home") return this._opts.onHome?.();
        if (it.type === "work") return this._opts.onWork?.();
        if (it.type === "custom") return this._opts.onCustomShortcut?.();
      };

      // ✅ mobile-safe: fire before blur
      row.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        pick();
      });

      // fallback
      row.addEventListener("click", pick);

      return row;
    },

    open({ proTitle = "", address = "" } = {}) {
  if (!this._mounted) this.mount(this._opts || {});
  document.body.classList.add("hp-ps-lock");
  this._scrim.classList.add("show");
  this._sheet.classList.add("open");

  this._root.style.display = "block";
  this._root.classList.add("is-open");

  // reset picks
  this._pickedServer = null;
  this._pickedPlace = null;

  // set address text (not picked place)
  if (this._addrInput) this._addrInput.value = address || this._addrInput.value || "";

  // ✅ set pro text + attempt to actually "pick" it
  const desiredPro = String(proTitle || this._proInput?.value || "").trim();
  if (this._proInput) this._proInput.value = desiredPro;

  // ensure server index loaded, then pick by name if possible
  this._ensureTitlesLoaded().then(() => {
    if (desiredPro) this._setPickedServerByName(desiredPro);
    this._renderProSuggestions();
    this.renderList();
  });

  this._proInput?.dispatchEvent(new Event("input", { bubbles: true }));
  this._addrInput?.dispatchEvent(new Event("input", { bubbles: true }));

  setTimeout(() => {
    const hasPro = String(this._proInput?.value || "").trim().length > 0;
    if (hasPro) this._addrInput?.focus();
    else this._proInput?.focus();
  }, 60);
},


    close() {
      this._root.classList.remove("is-open");
      setTimeout(() => { if (this._root) this._root.style.display = "none"; }, 260);

      this._pickedServer = null;

      if (!this._mounted) return;
      this._scrim.classList.remove("show");
      this._sheet.classList.remove("open");
      this._hideProDropdown();
      this._addrSuggestBox?.classList.remove("show");
      this._addrSuggestBox && (this._addrSuggestBox.innerHTML = "");
      document.body.classList.remove("hp-ps-lock");
    },
  };

  window.ProSearchSheet = ProSearchSheet;
})();