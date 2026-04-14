// /widgets/profilecheckSheet.js
// ✅ Shows uploaded photo (photoDataUrl) if provided
// ✅ Name displayed as text; tap pencil to edit inline (first/last inputs appear in-place)
// ✅ On open: SERVER fetch client doc to fill name + gender + profilePic automatically
// ✅ "Save profile" writes to Firebase via callables:
//    - saveClientProfile (firstName, lastName, gender)  // should set profileSaved=true server-side
//    - saveClientProfilePic (profilePicUrl + profilePicPath) if provided
// ✅ Finishes with { ok:true, firstName, lastName, gender } (no double-click glitch)

import { openSheet } from "./uiSheet.js";
import { app, auth } from "./firebase/firebaseInit.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-functions.js";
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
} from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";

const functions = getFunctions(app, "us-central1");
const saveClientProfile = httpsCallable(functions, "saveClientProfile");
const saveClientProfilePic = httpsCallable(functions, "saveClientProfilePic");

const db = getFirestore(app);

// 🔧 If your collection is NOT "clients", change this:
const CLIENT_COLLECTION = "clients";

export async function openProfileCheckSheet(opts = {}) {
  const {
    direction = "forward",

    // pass-through from addphotoSheet
    photoDataUrl = null,
    profilePicUrl = null,
    profilePicPath = null,

    // optional (if you track in flow state)
    firstName = "",
    lastName = "",
    defaultGender = "",
  } = opts;

  const safeFn = String(firstName || "").trim();
  const safeLn = String(lastName || "").trim();

  const initialDisplayName = [safeFn, safeLn].filter(Boolean).join(" ").trim() || "Your profile";

  // local state (will be overwritten by server prefill if available)
  let serverProfilePic = "";
  let serverProfilePicPath = "";
  let serverFirst = safeFn;
  let serverLast = safeLn;
  let serverGender = String(defaultGender || "").trim();

  const html = `
    <div class="hpPR">
      <style>
        :root{
          --hp: var(--hp, #10b981);
          --ink: var(--ink, #0b1220);
          --muted: var(--muted, #64748b);
          --line: var(--line, rgba(15,23,42,.12));
          --shadow: var(--shadow, 0 18px 55px rgba(2,6,23,.10));
          --r: var(--r, 18px);

          --fieldBg: rgba(255,255,255,.92);
          --fieldBg2: rgba(255,255,255,.96);
          --fieldBorder: rgba(15,23,42,.12);
          --fieldFocus: rgba(16,185,129,.55);
          --fieldRing: rgba(16,185,129,.14);
        }

        .hpPR{ padding: 28px 18px 24px; display:flex; justify-content:center; }
        .hpPR_shell{ width: min(720px, 100%); padding-top: 48px; position:relative; }

        .hpPR_shell::before{
          content:"";
          position:absolute;
          inset:-40px -22px auto -22px;
          height: 280px;
          pointer-events:none;
          background:
            radial-gradient(260px 170px at 50% 50px, rgba(16,185,129,.14), transparent 62%),
            radial-gradient(360px 240px at 18% 35px, rgba(16,185,129,.09), transparent 66%),
            radial-gradient(320px 240px at 82% 35px, rgba(99,102,241,.06), transparent 70%);
          opacity: .95;
        }

        .hpPR_head{ position:relative; z-index:1; margin: 0 0 16px; }
        .hpPR_title{
          margin: 12px 0 0;
          font-size: clamp(30px, 3.3vw, 40px);
          letter-spacing: -0.03em;
          line-height: 1.05;
          color: var(--ink);
          font-weight: 900;
        }
        .hpPR_sub{
          margin: 10px 0 0;
          color: rgba(11,18,32,.58);
          font-size: 15px;
          line-height: 1.55;
          max-width: 60ch;
        }

        .hpPR_panel{
          position:relative;
          z-index:1;
          border-radius: var(--r);
          border: 1px solid var(--line);
          background:
            radial-gradient(900px 420px at 10% 18%, rgba(16,185,129,.10), transparent 55%),
            radial-gradient(800px 360px at 92% 16%, rgba(99,102,241,.08), transparent 58%),
            linear-gradient(180deg, rgba(255,255,255,.92) 0%, rgba(246,247,251,.72) 100%);
          box-shadow: var(--shadow);
          padding: 16px;
          overflow:hidden;
        }
        .hpPR_panel::before{
          content:"";
          position:absolute;
          inset:-2px;
          pointer-events:none;
          background:
            radial-gradient(520px 280px at 30% 0%, rgba(16,185,129,.10), transparent 60%),
            radial-gradient(520px 280px at 80% 10%, rgba(99,102,241,.08), transparent 62%);
          opacity:.9;
        }
        .hpPR_inner{ position:relative; padding: 6px; }

        .hpPR_card{
          border: 1px solid rgba(15,23,42,.12);
          background: rgba(255,255,255,.82);
          border-radius: 18px;
          padding: 16px 16px;
          display:flex;
          align-items:center;
          justify-content:space-between;
          gap: 14px;
        }

        .hpPR_left{ display:flex; align-items:center; gap: 14px; min-width:0; }

        .hpPR_avatar{
          width: 86px;
          height: 86px;
          border-radius: 999px;
          background: rgba(15,23,42,.06);
          border: 1px solid rgba(15,23,42,.10);
          overflow:hidden;
          position:relative;
          display:grid;
          place-items:center;
          flex:0 0 auto;
          box-shadow: 0 12px 30px rgba(2,6,23,.10);
        }

        .hpPR_avatar::after{
          content:"";
          position:absolute;
          inset:-2px;
          border-radius:999px;
          pointer-events:none;
          background:
            radial-gradient(14px 14px at 28% 22%, rgba(255,255,255,.65), transparent 65%),
            conic-gradient(from 220deg, rgba(16,185,129,.70), rgba(16,185,129,.18), rgba(16,185,129,.65));
          -webkit-mask: radial-gradient(circle at 50% 50%, transparent 63%, #000 64%);
                  mask: radial-gradient(circle at 50% 50%, transparent 63%, #000 64%);
          opacity: .65;
        }

        .hpPR_avatar img{ width:100%; height:100%; object-fit:cover; display:block; }

        .hpPR_nameRow{ display:flex; align-items:center; gap: 10px; min-width:0; }

        .hpPR_name{
          font-weight: 950;
          letter-spacing:-.02em;
          font-size: 22px;
          color: rgba(11,18,32,.95);
          white-space:nowrap;
          overflow:hidden;
          text-overflow:ellipsis;
          max-width: 42ch;
        }

        .hpPR_nameEdit{ display:none; gap: 10px; align-items:center; min-width:0; }
        .hpPR_nameEdit.show{ display:flex; }
        .hpPR_name.hide{ display:none; }

        .hpPR_nameInput{
          height: 44px;
          width: min(220px, 40vw);
          border-radius: 12px;
          border: 1px solid var(--fieldBorder);
          background: var(--fieldBg2);
          padding: 0 12px;
          font-size: 14px;
          color: rgba(11,18,32,.92);
          outline:none;
          box-shadow: 0 10px 26px rgba(2,6,23,.06);
          transition: box-shadow .15s ease, border-color .15s ease;
        }
        .hpPR_nameInput::placeholder{ color: rgba(11,18,32,.38); }
        .hpPR_nameInput:focus{
          border-color: var(--fieldFocus);
          box-shadow: 0 0 0 4px var(--fieldRing), 0 12px 30px rgba(2,6,23,.10);
          background: #fff;
        }

        @media (max-width: 520px){
          .hpPR_nameInput{ width: min(160px, 34vw); }
        }

        .hpPR_edit{
          width: 44px;
          height: 44px;
          border-radius: 999px;
          border: 1px solid rgba(15,23,42,.10);
          background: rgba(255,255,255,.85);
          display:grid;
          place-items:center;
          color: rgba(11,18,32,.60);
          user-select:none;
          cursor:pointer;
          transition: transform .06s ease, background .12s ease, color .12s ease, border-color .12s ease;
        }
        .hpPR_edit:hover{
          background: rgba(255,255,255,.98);
          color: rgba(11,18,32,.78);
          border-color: rgba(15,23,42,.14);
        }
        .hpPR_edit:active{ transform: translateY(1px); }
        .hpPR_edit svg{ width:18px; height:18px; }

        .hpPR_field{
          margin-top: 14px;
          border-radius: 18px;
          border: 1px solid rgba(15,23,42,.12);
          background: rgba(255,255,255,.82);
          padding: 12px;
        }

        .hpPR_selectWrap{ position:relative; }

        .hpPR_select{
          width:100%;
          height: 54px;
          border-radius: 14px;
          border: 1px solid rgba(15,23,42,.12);
          background: rgba(255,255,255,.96);
          padding: 0 44px 0 14px;
          font-size: 15px;
          color: rgba(11,18,32,.92);
          outline:none;
          appearance:none;
          transition: box-shadow .15s ease, border-color .15s ease;
          box-shadow: 0 10px 26px rgba(2,6,23,.06);
        }
        .hpPR_select:focus{
          border-color: rgba(16,185,129,.55);
          box-shadow: 0 0 0 4px rgba(16,185,129,.14), 0 12px 30px rgba(2,6,23,.10);
          background: #fff;
        }

        .hpPR_chev{
          position:absolute;
          right: 12px;
          top: 50%;
          transform: translateY(-50%);
          color: rgba(11,18,32,.55);
          pointer-events:none;
          width: 18px;
          height: 18px;
        }

        .hpPR_err{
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
        .hpPR_err.show{ display:block; }

        .hpPR_priv{
          margin-top: 12px;
          padding-top: 10px;
          border-top: 1px solid rgba(15,23,42,.10);
          color: rgba(11,18,32,.55);
          font-size: 12.5px;
          line-height: 1.45;
          text-align:center;
        }

        .hpPR_cta{ margin-top: 14px; display:flex; justify-content:flex-end; }
        .hpPR_btn{
          width: 100%;
          height: 56px;
          border: 0;
          border-radius: 999px;
          font-weight: 950;
          font-size: 16px;
          cursor: pointer;
          background: #111827;
          color: #fff;
          transition: transform .06s ease, filter .15s ease, opacity .15s ease;
          display:inline-flex;
          align-items:center;
          justify-content:center;
          gap: 10px;
          user-select:none;
        }
        .hpPR_btn:hover{ filter: brightness(1.02); }
        .hpPR_btn:active{ transform: translateY(1px); }
        .hpPR_btn:disabled{ opacity: .45; cursor: not-allowed; }
        .hpPR_btn .arrow{ transform: translateY(1px); opacity:.9; }

        .hpPR_spin{
          width: 16px; height: 16px;
          border-radius: 999px;
          border: 2px solid rgba(255,255,255,.35);
          border-top-color: rgba(255,255,255,.95);
          animation: hpPRspin .8s linear infinite;
          display:none;
        }
        .hpPR_btn.isLoading .hpPR_spin{ display:inline-block; }
        .hpPR_btn.isLoading .arrow{ display:none; }
        @keyframes hpPRspin { to { transform: rotate(360deg); } }

        .hpPR_backWrap{ margin-top: 10px; display:flex; justify-content:center; }
        .hpPR_back{
          border:0;
          background:transparent;
          padding: 6px 10px;
          border-radius: 999px;
          cursor:pointer;
          font-weight: 900;
          font-size: 13px;
          color: rgba(11,18,32,.62);
          text-decoration: underline;
          text-underline-offset: 3px;
          transition: color .12s ease, background .12s ease, transform .06s ease;
          user-select:none;
        }
        .hpPR_back:hover{
          color: rgba(11,18,32,.78);
          background: rgba(15,23,42,.05);
          text-decoration:none;
        }
        .hpPR_back:active{ transform: translateY(1px); }
        .hpPR_back:focus{
          outline: 2px solid rgba(14,165,233,.55);
          outline-offset: 4px;
        }
      </style>

      <div class="hpPR_shell">
        <div class="hpPR_head">
          <div class="hpPR_title">Everything look good so far?</div>
          <div class="hpPR_sub">Make sure your info is correct — it’s not too late to add a photo.</div>
        </div>

        <div class="hpPR_panel">
          <div class="hpPR_inner">

            <div class="hpPR_card">
              <div class="hpPR_left">
                <div class="hpPR_avatar" id="hpAvatar">
                  ${photoDataUrl ? `<img src="${escAttr(photoDataUrl)}" alt="Profile photo" />` : defaultAvatarSvg()}
                </div>

                <div class="hpPR_nameRow">
                  <div class="hpPR_name" id="hpName" title="${escAttr(initialDisplayName)}">${esc(initialDisplayName)}</div>

                  <div class="hpPR_nameEdit" id="hpNameEdit" aria-hidden="true">
                    <input id="hpFirst" class="hpPR_nameInput" value="${escAttr(safeFn)}" placeholder="First" autocomplete="given-name" />
                    <input id="hpLast" class="hpPR_nameInput" value="${escAttr(safeLn)}" placeholder="Last" autocomplete="family-name" />
                  </div>
                </div>
              </div>

              <button class="hpPR_edit" id="hpEdit" type="button" title="Edit name">
                ${pencilSvg()}
              </button>
            </div>

            <div class="hpPR_field">
              <div class="hpPR_selectWrap">
                <select id="hpGender" class="hpPR_select">
                  <option value="" ${defaultGender ? "" : "selected"}>Select your gender (optional)</option>
                  <option value="male" ${defaultGender === "male" ? "selected" : ""}>Male</option>
                  <option value="female" ${defaultGender === "female" ? "selected" : ""}>Female</option>
                  <option value="non_binary" ${defaultGender === "non_binary" ? "selected" : ""}>Non-binary</option>
                  <option value="prefer_not" ${defaultGender === "prefer_not" ? "selected" : ""}>Prefer not to say</option>
                </select>
                <svg class="hpPR_chev" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <path d="M5 7l5 6 5-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
              </div>

              <div id="hpErr" class="hpPR_err">Couldn’t save your profile. Try again.</div>

              <div class="hpPR_priv">
                We use this in accordance with our Privacy Policy, including to personalize your experience.
              </div>
            </div>

            <div class="hpPR_cta">
              <button id="hpSave" class="hpPR_btn" type="button">
                <span class="hpPR_spin" aria-hidden="true"></span>
                Save profile <span class="arrow">→</span>
              </button>
            </div>

            <div class="hpPR_backWrap">
              <button id="hpBack" class="hpPR_back" type="button">Back</button>
            </div>

          </div>
        </div>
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

  const firstEl = sheet.el.querySelector("#hpFirst");
  const lastEl = sheet.el.querySelector("#hpLast");
  const genderEl = sheet.el.querySelector("#hpGender");
  const nameEl = sheet.el.querySelector("#hpName");
  const nameEditEl = sheet.el.querySelector("#hpNameEdit");
  const editBtn = sheet.el.querySelector("#hpEdit");
  const saveBtn = sheet.el.querySelector("#hpSave");
  const backBtn = sheet.el.querySelector("#hpBack");
  const errEl = sheet.el.querySelector("#hpErr");
  const avatarEl = sheet.el.querySelector("#hpAvatar");

  if (!saveBtn || !backBtn) return sheet.result;

  let isEditingName = false;
  let saving = false;

  const showErr = (msg) => {
    if (!errEl) return;
    errEl.textContent = msg || "Couldn’t save your profile. Try again.";
    errEl.classList.add("show");
    setTimeout(() => errEl.classList.remove("show"), 2600);
  };

  const setLoading = (on) => {
    if (!saveBtn) return;
    if (on) saveBtn.classList.add("isLoading");
    else saveBtn.classList.remove("isLoading");
  };

  const computeDisplayName = () => {
    const fn = String(firstEl?.value || "").trim();
    const ln = String(lastEl?.value || "").trim();
    return [fn, ln].filter(Boolean).join(" ").trim() || "Your profile";
  };

  const reflectName = () => {
    const dn = computeDisplayName();
    if (nameEl) {
      nameEl.textContent = dn;
      nameEl.setAttribute("title", dn);
    }
  };

  const setAvatar = (src) => {
    if (!avatarEl) return;
    if (!src) {
      avatarEl.innerHTML = defaultAvatarSvg();
      return;
    }
    avatarEl.innerHTML = `<img src="${escAttr(src)}" alt="Profile photo" />`;
  };

  const setEditMode = (on) => {
    isEditingName = !!on;
    if (nameEditEl) nameEditEl.classList.toggle("show", isEditingName);
    if (nameEl) nameEl.classList.toggle("hide", isEditingName);

    if (editBtn) {
      editBtn.innerHTML = isEditingName ? checkSvg() : pencilSvg();
      editBtn.title = isEditingName ? "Done" : "Edit name";
    }

    if (isEditingName) setTimeout(() => firstEl?.focus?.(), 0);
  };

  editBtn?.addEventListener("click", (e) => {
    e.preventDefault();
    if (!isEditingName) return setEditMode(true);
    reflectName();
    setEditMode(false);
  });

  firstEl?.addEventListener("input", reflectName);
  lastEl?.addEventListener("input", reflectName);

  const nameKeyHandler = (e) => {
    if (e.key === "Enter" || e.key === "Escape") {
      e.preventDefault();
      reflectName();
      setEditMode(false);
      genderEl?.focus?.();
    }
  };
  firstEl?.addEventListener("keydown", nameKeyHandler);
  lastEl?.addEventListener("keydown", nameKeyHandler);

  // ✅ SERVER prefill on open (kills cache loops)
  (async () => {
    try {
      const user = auth.currentUser;
      if (!user?.uid) return;

      const ref = doc(db, CLIENT_COLLECTION, user.uid);

      // try server-first, fallback to cache
      const snap = await getDocFromServer(ref).catch(() => getDoc(ref));
      if (!snap.exists()) return;

      const data = snap.data() || {};

      const passedFn = String(opts.firstName || "").trim();
      const passedLn = String(opts.lastName || "").trim();
      const passedGender = String(opts.defaultGender || "").trim();

      const ident = (data.identity && typeof data.identity === "object") ? data.identity : {};
      const photo = (ident.photo && typeof ident.photo === "object") ? ident.photo : {};

      serverFirst = String(ident.firstName || data.firstName || "").trim();
      serverLast  = String(ident.lastName  || data.lastName  || "").trim();
      serverGender = String(ident.gender || data.gender || "").trim();

      // new schema
      serverProfilePic = String(photo.url || "").trim();
      serverProfilePicPath = String(photo.path || "").trim();

      // legacy fallback (if you still have these on older docs)
      if (!serverProfilePic) serverProfilePic = String(data.profilePic || "").trim();
      if (!serverProfilePicPath) serverProfilePicPath = String(data.profilePicPath || "").trim();


      serverProfilePic = String(data.profilePic || "").trim();
      serverProfilePicPath = String(data.profilePicPath || "").trim();

      if (!passedFn && serverFirst && firstEl) firstEl.value = serverFirst;
      if (!passedLn && serverLast && lastEl) lastEl.value = serverLast;

      reflectName();

      if (!passedGender && serverGender && genderEl) {
        const allowed = new Set(["male", "female", "non_binary", "prefer_not"]);
        genderEl.value = allowed.has(serverGender) ? serverGender : "";
      }

      // avatar priority: photoDataUrl (fresh upload) > serverProfilePic > default
      if (!photoDataUrl && serverProfilePic) {
        setAvatar(serverProfilePic);
      }
    } catch (e) {
      console.warn("profilecheck: server prefill failed:", e);
    }
  })();

  const goBack = () => {
    backBtn.disabled = true;
    saveBtn.disabled = true;
    sheet.finish({ ok: false, reason: "back" }, { direction: "back" });
  };

  const goSave = async () => {
    if (saving) return;
    saving = true;

    saveBtn.disabled = true;
    backBtn.disabled = true;
    setLoading(true);

    try {
      const user = auth.currentUser;
      if (!user?.uid) throw new Error("not_signed_in");

      const fn = String(firstEl?.value || "").trim();
      const ln = String(lastEl?.value || "").trim();
      if (!fn || !ln) {
        showErr("Please enter your first and last name.");
        throw new Error("missing_name");
      }

      // if you want gender truly optional, your gate MUST allow empty
      // right now your gate requires gender, so we default it:
      const genderRaw = String(genderEl?.value || "").trim();
      const gender = genderRaw || "prefer_not";

      const res1 = await saveClientProfile({ firstName: fn, lastName: ln, gender });

      const data1 = res1?.data ?? res1;
      if (!data1?.ok) throw new Error(data1?.error || "saveClientProfile_failed");

      // pick pic from:
      // 1) explicitly passed url/path (fresh upload)
      // 2) server-known url/path (if already set)
      const picUrl = String(profilePicUrl || serverProfilePic || "").trim();
      const picPath = String(profilePicPath || serverProfilePicPath || "").trim();

      if (picUrl && picPath) {
        const res2 = await saveClientProfilePic({
          profilePic: picUrl,
          profilePicPath: picPath,
          source: "signup_profilecheck",
        });
        const data2 = res2?.data ?? res2;
        if (!data2?.ok) throw new Error(data2?.error || "saveClientProfilePic_failed");
      }

      // confirm server sees update (prevents immediate re-open if flow re-reads)
      try {
        const ref = doc(db, CLIENT_COLLECTION, user.uid);
        await getDocFromServer(ref);
      } catch {}

      // ✅ HARD LOCK: never allow this sheet to reopen in this tab/session after success
      try {
        sessionStorage.setItem("hp_profilecheck_done", "1");
      } catch {}

      sheet.finish(
        {
          ok: true,
          firstName: fn,
          lastName: ln,
          gender,
        },
        { direction: "forward" }
      );
      return;
    } catch (e) {
      console.error("profilecheck save error:", e);
      const msg = String(e?.message || e || "");

      if (msg.includes("not_signed_in")) showErr("Please sign in again, then try saving.");
      else if (msg.includes("missing_name")) {
        // already shown
      } else {
        showErr("Couldn’t save your profile. Try again.");
      }
    } finally {
      saving = false;
      if (sheet?.el?.isConnected) {
        setLoading(false);
        saveBtn.disabled = false;
        backBtn.disabled = false;
      }
    }
  };

  saveBtn.addEventListener("click", (e) => {
    e.preventDefault();
    if (isEditingName) setEditMode(false);
    goSave();
  });

  saveBtn.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (isEditingName) setEditMode(false);
      goSave();
    }
  });

  backBtn.addEventListener("click", (e) => {
    e.preventDefault();
    goBack();
  });

  backBtn.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      goBack();
    }
  });

  // prevent ghost clicks
  saveBtn.addEventListener("pointerdown", (e) => e.preventDefault());
  backBtn.addEventListener("pointerdown", (e) => e.preventDefault());

  // focus: default to gender (since name is display-only until edit)
  setTimeout(() => {
    (genderEl || saveBtn).focus?.();
    const root = sheet.el.querySelector(".hpSheetBody");
    if (root) root.scrollTop = 0;
  }, 0);

  return sheet.result;
}

/* ---------- helpers ---------- */

function esc(s) {
  return String(s || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escAttr(s) {
  return esc(s).replaceAll("`", "&#096;");
}

function pencilSvg() {
  return `
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 20h9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4 11.5-11.5Z"
        stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>
    </svg>
  `;
}

function checkSvg() {
  return `
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M20 6L9 17l-5-5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  `;
}

function defaultAvatarSvg() {
  return `
    <svg viewBox="0 0 120 120" aria-hidden="true" style="width:60px;height:60px;opacity:.55;">
      <circle cx="60" cy="46" r="18" fill="rgba(11,18,32,.35)"/>
      <path d="M26 98c7-20 22-28 34-28s27 8 34 28" fill="rgba(11,18,32,.28)"/>
    </svg>
  `;
}