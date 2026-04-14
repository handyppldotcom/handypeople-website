// /widgets/signupSteps/legalLoader.js
import { db } from "../firebase/firebaseInit.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";

let cache = null;

// ✅ You can change these doc IDs if you ever rename them
const DOCS = {
  tos: "client_terms_of_service",
  privacy: "client_privacy_policy",
};

// ✅ IMPORTANT: set this to the field name that contains the big HTML string.
const HTML_FIELD_CANDIDATES = ["html", "content", "body", "text", "documentHtml", "value"];

function pickHtml(data) {
  if (!data) return "";

  // Try common field names first
  for (const k of HTML_FIELD_CANDIDATES) {
    const v = data[k];
    if (typeof v === "string" && v.trim()) return v;
  }

  // Fallback: if the doc has ONE huge string field, auto-pick it
  let best = "";
  for (const [_, v] of Object.entries(data)) {
    if (typeof v === "string") {
      const s = v.trim();
      if (s.length > best.length && s.length > 200) best = s;
    }
  }
  return best;
}

export async function loadClientLegalDocs() {
  if (cache) return cache;

  const tosRef = doc(db, "legalDocuments", DOCS.tos);
  const privRef = doc(db, "legalDocuments", DOCS.privacy);

  const [tosSnap, privSnap] = await Promise.all([getDoc(tosRef), getDoc(privRef)]);

  const tosData = tosSnap.exists() ? tosSnap.data() : null;
  const privData = privSnap.exists() ? privSnap.data() : null;

  cache = {
    tosHtml: pickHtml(tosData),
    privacyHtml: pickHtml(privData),

    // Optional metadata if you want it later
    tosMeta: tosData
      ? { title: tosData.title || "Terms of Service", version: tosData.version || "", lastUpdated: tosData.lastUpdated || null }
      : null,
    privacyMeta: privData
      ? { title: privData.title || "Privacy Policy", version: privData.version || "", lastUpdated: privData.lastUpdated || null }
      : null,
  };

  return cache;
}
