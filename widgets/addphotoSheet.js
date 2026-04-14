// /widgets/addphotoSheet.js
// IG-simple profile photo step + Handy People twist
// ✅ Uploads to Firebase Storage
// ✅ Saves HTTPS url into Firestore clients/{uid}.profilePic via callable saveClientProfilePic
// ✅ If photo uploaded => auto opens profilecheckSheet.js
// ✅ If "Set up later" => skips and returns
// ✅ Keeps ONE overlay mounted (sheet.finish swap)

import { openSheet } from "./uiSheet.js";
import { openProfileCheckSheet } from "./profilecheckSheet.js";

// Firebase (v9 modular)
import { app, auth } from "./firebase/firebaseInit.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-functions.js";
import {
  getStorage,
  ref as storageRef,
  uploadBytes,
  getDownloadURL,
} from "https://www.gstatic.com/firebasejs/10.8.1/firebase-storage.js";

const functions = getFunctions(app, "us-central1");
const saveClientProfilePic = httpsCallable(functions, "saveClientProfilePic");
const storage = getStorage(app);
const setDefaultClientProfilePic = httpsCallable(functions, "setDefaultClientProfilePic");


export async function openAddPhotoSheet(opts = {}) {
  const {
    title = "Add profile photo",
    subtitle = "Add a profile photo so people know it’s you.",
    buttonText = "Add a photo",
    laterText = "Set up later",
    direction = "forward",
    maxMB = 5,
  } = opts;

  const html = `
    <div class="hpIGHP">
      <style>
        :root{
          --hp: var(--hp, #10b981);
          --ink: var(--ink, #0b1220);
          --muted: var(--muted, #64748b);
          --line: var(--line, rgba(15,23,42,.12));
        }
        .hpIGHP{ min-height: calc(100vh - 24px); padding: 22px 18px 24px; display:flex; justify-content:center; }
        .hpIGHP_shell{ width: min(520px, 100%); padding-top: 56px; display:flex; flex-direction:column; align-items:center; text-align:center; position: relative; }
        .hpIGHP_shell::before{
          content:""; position:absolute; inset:-40px -22px auto -22px; height: 260px; pointer-events:none;
          background:
            radial-gradient(220px 160px at 50% 42px, rgba(16,185,129,.16), transparent 62%),
            radial-gradient(320px 220px at 18% 30px, rgba(16,185,129,.10), transparent 66%),
            radial-gradient(300px 220px at 82% 30px, rgba(99,102,241,.06), transparent 70%);
          opacity: .95;
        }
        .hpIGHP_icon{
          width: 88px; height: 88px; border-radius: 999px; position: relative;
          display:grid; place-items:center; overflow:hidden;
          background: rgba(255,255,255,.92);
          box-shadow: 0 16px 50px rgba(2,6,23,.10);
          border: 1px solid rgba(15,23,42,.10);
        }
        .hpIGHP_icon::after{
          content:""; position:absolute; inset:-2px; border-radius:999px; pointer-events:none;
          background:
            radial-gradient(14px 14px at 28% 22%, rgba(255,255,255,.65), transparent 65%),
            conic-gradient(from 220deg, rgba(16,185,129,.70), rgba(16,185,129,.20), rgba(16,185,129,.65));
          -webkit-mask: radial-gradient(circle at 50% 50%, transparent 63%, #000 64%);
                  mask: radial-gradient(circle at 50% 50%, transparent 63%, #000 64%);
          opacity: .75;
        }
        .hpIGHP_icon svg{ width: 34px; height: 34px; color: rgba(11,18,32,.70); }
        .hpIGHP_icon img{ width:100%; height:100%; object-fit:cover; display:block; }

        .hpIGHP_title{ margin: 18px 0 0; font-size: 22px; font-weight: 900; letter-spacing: -.02em; color: rgba(11,18,32,.96); position:relative; z-index:1; }
        .hpIGHP_sub{ margin: 8px 0 0; font-size: 14px; line-height: 1.45; color: rgba(11,18,32,.58); max-width: 34ch; position:relative; z-index:1; }

        .hpIGHP_btn{
          margin-top: 22px; width: min(360px, 100%); height: 48px; border: 0; border-radius: 12px;
          background: #0b1220; color: #fff; font-weight: 900; font-size: 14px; cursor: pointer;
          transition: transform .06s ease, filter .15s ease, opacity .15s ease, box-shadow .15s ease;
          user-select:none; position:relative; z-index:1; box-shadow: 0 16px 40px rgba(2,6,23,.18);
        }
        .hpIGHP_btn:hover{ filter: brightness(1.03); box-shadow: 0 18px 46px rgba(2,6,23,.20); }
        .hpIGHP_btn:active{ transform: translateY(1px); }
        .hpIGHP_btn:disabled{ opacity: .55; cursor: not-allowed; }

        .hpIGHP_later{
          margin-top: 14px; border: 0; background: transparent; color: rgba(16,185,129,.98);
          font-weight: 900; font-size: 13px; cursor:pointer; padding: 6px 10px; border-radius: 999px;
          transition: background .12s ease, transform .06s ease, opacity .15s ease;
          user-select:none; position:relative; z-index:1;
        }
        .hpIGHP_later:hover{ background: rgba(16,185,129,.10); }
        .hpIGHP_later:active{ transform: translateY(1px); }
        .hpIGHP_later:disabled{ opacity:.55; cursor:not-allowed; }

        .hpIGHP_err{
          margin-top: 14px; width: min(360px, 100%); padding: 10px 12px; border-radius: 12px;
          border: 1px solid rgba(239,68,68,.18); background: rgba(239,68,68,.06);
          color: rgba(153,27,27,.92); font-size: 13px; display:none; position:relative; z-index:1;
        }
        .hpIGHP_err.show{ display:block; }
      </style>

      <div class="hpIGHP_shell">
        <div class="hpIGHP_icon" id="hpIcon" aria-label="Profile photo icon">
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M4 7.5C4 6.12 5.12 5 6.5 5h2.3c.4 0 .77-.2 1-.53l.7-1.02c.28-.4.74-.65 1.23-.65h.54c.49 0 .95.24 1.23.65l.7 1.02c.23.33.6.53 1 .53h2.3C18.88 5 20 6.12 20 7.5v9c0 1.38-1.12 2.5-2.5 2.5h-11C5.12 19 4 17.88 4 16.5v-9Z" stroke="currentColor" stroke-width="1.6"/>
            <path d="M12 16.2a3.6 3.6 0 1 0 0-7.2 3.6 3.6 0 0 0 0 7.2Z" stroke="currentColor" stroke-width="1.6"/>
          </svg>
        </div>

        <div class="hpIGHP_title">${escapeHtml(title)}</div>
        <div class="hpIGHP_sub">${escapeHtml(subtitle)}</div>

        <button id="hpAdd" class="hpIGHP_btn" type="button">${escapeHtml(buttonText)}</button>
        <button id="hpLater" class="hpIGHP_later" type="button">${escapeHtml(laterText)}</button>

        <div id="hpErr" class="hpIGHP_err">That file didn’t work. Try a JPG/PNG under ${Number(maxMB)}MB.</div>
        <input id="hpFile" type="file" accept="image/*" style="display:none;">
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

  return await new Promise((resolve) => {
    const icon = sheet.el.querySelector("#hpIcon");
    const fileInput = sheet.el.querySelector("#hpFile");
    const btnAdd = sheet.el.querySelector("#hpAdd");
    const btnLater = sheet.el.querySelector("#hpLater");
    const err = sheet.el.querySelector("#hpErr");

    if (!icon || !fileInput || !btnAdd || !btnLater || !err) {
      resolve({ ok: false, reason: "missing_dom" });
      return;
    }

    const showErr = (msg) => {
      if (msg) err.textContent = msg;
      err.classList.add("show");
      setTimeout(() => err.classList.remove("show"), 2400);
    };

    const guard = (f) => {
      if (!f) return { ok: false, msg: "No file selected." };
      if (!/^image\//.test(f.type || "")) return { ok: false, msg: "Please choose an image file." };
      if (f.size > Number(maxMB) * 1024 * 1024) {
        return { ok: false, msg: `That’s too large. Choose a file under ${Number(maxMB)}MB.` };
      }
      return { ok: true };
    };

    const readAsDataUrl = (f) =>
      new Promise((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(String(r.result || ""));
        r.onerror = rej;
        r.readAsDataURL(f);
      });

    const extFromFile = (file) => {
      const n = String(file?.name || "").toLowerCase();
      if (n.endsWith(".png")) return "png";
      if (n.endsWith(".webp")) return "webp";
      if (n.endsWith(".jpg") || n.endsWith(".jpeg")) return "jpg";
      const t = String(file?.type || "");
      if (t.includes("png")) return "png";
      if (t.includes("webp")) return "webp";
      return "jpg";
    };

    const onAdd = () => fileInput.click();

   const onLater = async () => {
  try {
    btnAdd.disabled = true;
    btnLater.disabled = true;

    const user = auth.currentUser;
    if (!user?.uid) {
      btnAdd.disabled = false;
      btnLater.disabled = false;
      showErr("Please sign in again, then try.");
      return;
    }

    const r = await setDefaultClientProfilePic({ source: "signup_addphoto_skipped" });
    const url = r?.data?.profilePic || null;
    const path = r?.data?.profilePicPath || null;

    // ✅ finish this sheet (keeps overlay)
    sheet.finish({
      ok: true,
      skipped: true,
      photoUrl: url,
      wentNext: true,
      profilePicUrl: url,
      profilePicPath: path,
    });

    const next = await openProfileCheckSheet({
      direction: "forward",
      photoUrl: url,
      profilePicUrl: url,
      profilePicPath: path,
    });

    cleanup();
    resolve({
      ok: true,
      skipped: true,
      photoUrl: url,
      profilePicUrl: url,
      profilePicPath: path,
      wentNext: true,
      nextResult: next ?? null,
    });
  } catch (e) {
    console.error("addphotoSheet default skip error:", e);
    btnAdd.disabled = false;
    btnLater.disabled = false;
    showErr("Couldn’t set the default photo. Try again.");
  }
};



    const onFile = async () => {
      const f = fileInput.files?.[0];
      const g = guard(f);
      if (!g.ok) {
        showErr(g.msg);
        fileInput.value = "";
        return;
      }

      try {
        btnAdd.disabled = true;
        btnLater.disabled = true;

        // instant preview (local only)
        const previewDataUrl = await readAsDataUrl(f);
        icon.innerHTML = `<img src="${previewDataUrl}" alt="Profile preview">`;

        // must be signed in
        const user = auth.currentUser;
        if (!user?.uid) {
          btnAdd.disabled = false;
          btnLater.disabled = false;
          showErr("Please sign in again, then try uploading.");
          return;
        }

        const uid = user.uid;

        // ✅ MUST start with `clients/${uid}/` for your callable check
        const ext = extFromFile(f);
        const filename = `profile_${Date.now()}.${ext}`;
        const path = `clients/${uid}/profilePic/${filename}`;

        const sref = storageRef(storage, path);

        await uploadBytes(sref, f, {
          contentType: f.type || `image/${ext}`,
          cacheControl: "public,max-age=86400",
        });

        const url = await getDownloadURL(sref);

        // ✅ callable writes to Firestore
        await saveClientProfilePic({
          profilePic: url,
          profilePicPath: path,
          source: "signup_addphoto",
        });

        // ✅ finish this sheet (keeps overlay) then open next
        sheet.finish({
          ok: true,
          skipped: false,
          photoUrl: url, // <-- use the HTTPS url going forward
          wentNext: true,
          profilePicUrl: url,
          profilePicPath: path,
        });

        const next = await openProfileCheckSheet({
  direction: "forward",
  photoDataUrl: url,     // ✅ show it
  profilePicUrl: url,
  profilePicPath: path,
});


        cleanup();
        resolve({
          ok: true,
          skipped: false,
          photoUrl: url,
          profilePicUrl: url,
          profilePicPath: path,
          wentNext: true,
          nextResult: next ?? null,
        });
      } catch (e) {
        console.error("addphotoSheet upload error:", e);
        btnAdd.disabled = false;
        btnLater.disabled = false;
        showErr("Upload failed. Try again (JPG/PNG under your limit).");
      }
    };

    const cleanup = () => {
      btnAdd?.removeEventListener("click", onAdd);
      btnLater?.removeEventListener("click", onLater);
      fileInput?.removeEventListener("change", onFile);
    };

    btnAdd.addEventListener("click", onAdd);
    btnLater.addEventListener("click", onLater);
    fileInput.addEventListener("change", onFile);

    setTimeout(() => {
      btnAdd.focus();
      const root = sheet.el.querySelector(".hpSheetBody");
      if (root) root.scrollTop = 0;
    }, 0);
  });
}

function escapeHtml(str) {
  return String(str || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
