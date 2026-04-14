// /widgets/runPostVerifySignupFlow.js
import { openNameSheet } from "./nameSheet.js";
import { openEmailSheet } from "./emailSheet.js";
import { openTosSheet } from "./tosSheet.js";
import { openPaymentMethodSheet } from "./paymentMethodSheet.js";
import { openAddPhotoSheet } from "./addphotoSheet.js";
import { openProfileCheckSheet } from "./profilecheckSheet.js";
import { openAllGoodSheet } from "./allgoodSheet.js";

import { openCardSetup } from "./paymentSetup/cardSetup.js";
import { openApplePaySetup } from "./paymentSetup/applePaySetup.js";
import { openCashAppSetup } from "./paymentSetup/cashAppSetup.js";
import { openVenmoSetup } from "./paymentSetup/venmoSetup.js";
import { openPayPalSetup } from "./paymentSetup/paypalSetup.js";
import { openCryptoSetup } from "./paymentSetup/cryptoSetup.js";

import { loadClientLegalDocs } from "./signupSteps/legalLoader.js";

// ✅ Option A (Callable) — no CORS
import { functions } from "./firebase/functionsInit.js";
import { httpsCallable } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-functions.js";

/**
 * Post-phone-verify flow (state-machine) with SMART SKIPS:
 * - Reads clients/{uid}
 * - Skips any step that's already completed
 * - Shows ONLY what's missing
 * - Shows AllGood at least ONCE (tracked by onboarding.allGoodSeen)
 * - Supports canonical onboarding.status === "ready" shortcut
 */
export async function runPostVerifySignupFlow({ uid } = {}) {
  if (!uid) throw new Error("missing_uid");

  if (window.__hpOnboardingRunning) return { ok: false, reason: "already_running" };
  window.__hpOnboardingRunning = true;

  try {
    try {
      if (sessionStorage.getItem("hp_onboarding_lock") === "1") {
        return { ok: false, reason: "already_running" };
      }
      sessionStorage.setItem("hp_onboarding_lock", "1");
    } catch {}

    // ---------- helpers ----------
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    function profileCheckDoneLocal() {
      try {
        return sessionStorage.getItem("hp_profilecheck_done") === "1";
      } catch {
        return false;
      }
    }

    function parseCallableErr(err) {
      const code = err?.code || err?.details?.code || "";
      const message = String(err?.message || err?.details?.message || "").trim();
      const lower = message.toLowerCase();
      const missing = err?.details?.missing || err?.data?.missing || null;
      return { code, message, lower, missing };
    }

    function isAlreadyExists(err) {
      const { code, lower } = parseCallableErr(err);
      return (
        code === "already-exists" ||
        code === "functions/already-exists" ||
        lower.includes("already in use") ||
        lower.includes("already-exists")
      );
    }

    function isRetryable(err) {
      const { code, lower } = parseCallableErr(err);
      return (
        code === "internal" ||
        code === "functions/internal" ||
        code === "unavailable" ||
        code === "functions/unavailable" ||
        lower.includes("timeout") ||
        lower.includes("temporarily") ||
        lower.includes("unavailable")
      );
    }

    async function callWithRetry(fn, payload, { attempts = 2, delayMs = 600 } = {}) {
      let lastErr = null;
      for (let i = 0; i < attempts; i++) {
        try {
          const res = await fn(payload);
          return res?.data ?? res;
        } catch (err) {
          lastErr = err;
          if (!isRetryable(err) || i === attempts - 1) break;
          await sleep(delayMs * (i + 1));
        }
      }
      throw lastErr;
    }

    function truthy(v) {
      return v === true || v === "true" || v === 1 || v === "1";
    }

    function str(v) {
      return String(v ?? "").trim();
    }

    // ✅ Safe deep pick with fallback
    function pick(data, path, fallback = "") {
      try {
        const parts = String(path || "").split(".");
        let cur = data;
        for (const p of parts) {
          if (!cur || typeof cur !== "object") return fallback;
          cur = cur[p];
        }
        return cur == null ? fallback : cur;
      } catch {
        return fallback;
      }
    }

    // ✅ WAIT until Firebase Auth is actually ready/signed-in + force token refresh
    function ensureSignedInUid(expectedUid) {
      return new Promise((resolve, reject) => {
        const auth = window.firebase?.auth?.();
        if (!auth) return reject(new Error("firebase_auth_missing"));

        const t = setTimeout(() => reject(new Error("auth_ready_timeout")), 8000);

        const done = async (user) => {
          try {
            if (!user) throw new Error("not_signed_in_yet");
            if (expectedUid && user.uid !== expectedUid) {
              throw new Error(`uid_mismatch expected:${expectedUid} got:${user.uid}`);
            }
            await user.getIdToken(true);
            clearTimeout(t);
            resolve(user.uid);
          } catch (e) {
            clearTimeout(t);
            reject(e);
          }
        };

        const cu = auth.currentUser;
        if (cu) return void done(cu);

        const unsub = auth.onAuthStateChanged((user) => {
          try { unsub(); } catch {}
          done(user);
        });
      });
    }

    uid = await ensureSignedInUid(uid);

    // -------- Callables (modular) --------
    const saveClientName = httpsCallable(functions, "saveClientName");
    const saveClientEmail = httpsCallable(functions, "saveClientEmail");
    const saveClientPolicies = httpsCallable(functions, "saveClientPolicies");
    const saveClientPaymentMethod = httpsCallable(functions, "saveClientPaymentMethod");
    const finalizeClientOnboarding = httpsCallable(functions, "finalizeClientOnboarding");

    async function saveClientPaymentMethodCallable({ methodKey, setup = null, source = "signup" } = {}) {
      const allowed = ["card", "apple_pay", "cash_app", "venmo", "paypal", "crypto"];
      const mk = String(methodKey || "").trim();
      if (!allowed.includes(mk)) throw new Error(`Invalid methodKey: ${mk}`);

      const payload = { methodKey: mk, source, country: "US", currency: "USD" };
      if (setup && typeof setup === "object") payload.setup = setup;

      const data = await callWithRetry(saveClientPaymentMethod, payload, { attempts: 2, delayMs: 650 });
      if (!data?.ok) throw new Error(data?.error || "saveClientPaymentMethod failed");
      return data;
    }

    // ---------- Firestore read (compat global) ----------
    const fb = globalThis.firebase || window.firebase || null;
    const db = window.db || (fb?.firestore ? fb.firestore() : null);

    async function getClientDocAny(uidToRead) {
      if (!db) return { data: null, refPath: null };

      const ref = db.collection("clients").doc(uidToRead);

      await new Promise((r) => setTimeout(r, 200));

      const snap = await ref.get({ source: "server" }).catch(() => ref.get());
      if (snap.exists) return { data: snap.data() || {}, refPath: `clients/${uidToRead}` };
      return { data: null, refPath: null };
    }

    // ---------- CANONICAL-FIRST gate helpers ----------
    function policiesAcceptedFromDoc(data) {
      // ✅ Canonical: legal.tos/privacy acceptedAt or version/docId present
      const tosAcceptedAt = str(pick(data, "legal.tos.acceptedAt", "")) || str(pick(data, "legal.tos.accepted_at", ""));
      const privAcceptedAt = str(pick(data, "legal.privacy.acceptedAt", "")) || str(pick(data, "legal.privacy.accepted_at", ""));
      const canonicalOk = !!(tosAcceptedAt && privAcceptedAt);

      // Legacy array
      const arr = Array.isArray(data.policies) ? data.policies : [];
      const anyReviewed = arr.some((p) => {
        const tosOk = truthy(p?.tos?.reviewed) || truthy(p?.tosReviewed);
        const privOk = truthy(p?.privacy?.reviewed) || truthy(p?.privacyReviewed);
        return tosOk && privOk;
      });

      const legacy =
        truthy(data.policiesAccepted) ||
        (truthy(data.acceptedTos) && truthy(data.acceptedPrivacy)) ||
        truthy(data.acceptedPolicies) ||
        truthy(data.legalAccepted);

      return canonicalOk || anyReviewed || legacy;
    }

    function pickPaymentFromDoc(data) {
      const allowed = ["card", "apple_pay", "cash_app", "venmo", "paypal", "crypto"];

      // ✅ Canonical snapshot
      const canonicalMethod = str(pick(data, "payment.preferredMethod", "")) || str(pick(data, "payment.methodKey", ""));
      const canonicalStatus = String(pick(data, "payment.status", "") || "").toLowerCase();
      const canonicalSetup = pick(data, "payment.setup", null);
      const canonicalSetupObj = canonicalSetup && typeof canonicalSetup === "object" ? canonicalSetup : {};

      const canonicalStripeCustomerId = str(canonicalSetupObj?.stripeCustomerId);
      const canonicalStripePaymentMethodId = str(canonicalSetupObj?.stripePaymentMethodId);

      const canonicalReady = (() => {
        if (!canonicalMethod || !allowed.includes(canonicalMethod)) return false;
        if (canonicalStatus === "ready") return true;
        if (canonicalMethod === "card") return !!(canonicalStripeCustomerId && canonicalStripePaymentMethodId);
        // for non-card: allow verified flags if you use them
        return truthy(canonicalSetupObj?.verified) || truthy(canonicalSetupObj?.verifiedAt);
      })();

      // Legacy preferred + array
      const preferred =
        str(data.preferredPaymentMethod) ||
        str(data.paymentMethod) ||
        str(data.paymentMethodKey) ||
        str(data.defaultPaymentMethod);

      const methods = Array.isArray(data.paymentMethods) ? data.paymentMethods : [];

      function score(m) {
        let s = 0;
        if (truthy(m?.enabled)) s += 2;
        if (m?.selectedAt) s += 2;
        if (String(m?.status || "").toLowerCase() === "ready") s += 3;
        if (truthy(m?.verified) || truthy(m?.setup?.verified)) s += 3;
        return s;
      }

      let best = null;
      for (const m of methods) {
        const mk = str(m?.methodKey);
        if (!allowed.includes(mk)) continue;
        if (!best || score(m) > score(best)) best = m;
      }

      const legacyMethodKey = allowed.includes(preferred) ? preferred : best ? str(best.methodKey) : "";
      const fromSetupObj = data?.paymentSetup || null;

      const legacySetupObj =
        best?.setup && typeof best.setup === "object"
          ? best.setup
          : fromSetupObj && typeof fromSetupObj === "object"
          ? fromSetupObj
          : {};

      const legacyStripeCustomerId = str(legacySetupObj?.stripeCustomerId || data?.stripeCustomerId);
      const legacyStripePaymentMethodId = str(legacySetupObj?.stripePaymentMethodId || data?.stripePaymentMethodId);

      const legacyIsCard = legacyMethodKey === "card";
      const legacyCardReady = !!(legacyStripeCustomerId && legacyStripePaymentMethodId);

      const legacyHasSetupComplete =
        truthy(legacySetupObj?.setupComplete) ||
        truthy(data?.paymentSetupComplete) ||
        truthy(data?.hasPaymentMethod) ||
        truthy(data?.paymentMethodAdded) ||
        truthy(best?.verified) ||
        truthy(best?.setup?.verified) ||
        String(best?.status || "").toLowerCase() === "ready";

      const legacyPaymentReady = !!legacyMethodKey && (legacyIsCard ? legacyCardReady : legacyHasSetupComplete);

      // ✅ Prefer canonical if present
      if (allowed.includes(canonicalMethod)) {
        return {
          methodKey: canonicalMethod,
          setupObj: canonicalSetupObj,
          stripeCustomerId: canonicalStripeCustomerId,
          stripePaymentMethodId: canonicalStripePaymentMethodId,
          paymentReady: canonicalReady,
        };
      }

      return {
        methodKey: legacyMethodKey,
        setupObj: legacySetupObj,
        stripeCustomerId: legacyStripeCustomerId,
        stripePaymentMethodId: legacyStripePaymentMethodId,
        paymentReady: legacyPaymentReady,
      };
    }

    function photoReadyFromDoc(data) {
      // ✅ Canonical
      const url = str(pick(data, "profile.photo.url", "")) || str(pick(data, "profile.photoUrl", ""));
      const path = str(pick(data, "profile.photo.path", "")) || str(pick(data, "profile.photoPath", ""));
      if (url || path) return true;

      // Legacy
      return !!(str(data.profilePic) || str(data.profilePicPath));
    }

    function genderFromDoc(data) {
      return (
        str(pick(data, "profile.gender", "")) ||
        str(pick(data, "identity.gender", "")) || // if you ever put it here
        str(data.gender)
      );
    }

    function profileSavedFromDoc(data) {
      // ✅ Canonical: profile.status or profile.complete flags
      const status = String(pick(data, "profile.status", "") || "").toLowerCase();
      const canonical =
        status === "ready" ||
        status === "complete" ||
        truthy(pick(data, "profile.complete", false)) ||
        truthy(pick(data, "profile.isComplete", false)) ||
        truthy(pick(data, "profile.saved", false));

      if (canonical) return true;

      // Legacy flags
      return (
        truthy(data.profileSaved) ||
        truthy(data.profileComplete) ||
        truthy(data.isProfileComplete) ||
        truthy(data.profileCompleted) ||
        truthy(data.savedProfile)
      );
    }

    function allGoodSeenFromDoc(data) {
  // ✅ new schema
  const v =
    truthy(pick(data, "onboarding.steps.allGoodSeen", false)) ||
    truthy(data?.allGoodSeen);

  return v;
}


    function onboardingReadyFromDoc(data) {
  const status =
    String(pick(data, "meta.signupStatus", "") || "").toLowerCase();
  const completedAt = pick(data, "onboarding.completedAt", null);
  return status === "ready" || !!completedAt;
}


    function nameFromDoc(data) {
      const firstName =
        str(pick(data, "identity.firstName", "")) ||
        str(pick(data, "profile.firstName", "")) || // if you ever move it here
        str(data.firstName);

      const lastName =
        str(pick(data, "identity.lastName", "")) ||
        str(pick(data, "profile.lastName", "")) ||
        str(data.lastName);

      return { firstName, lastName, hasName: !!(firstName && lastName) };
    }

    function emailFromDoc(data) {
      const email =
        str(pick(data, "contact.email", "")) ||
        str(pick(data, "identity.email", "")) ||
        str(data.email);

      return { email: str(email).toLowerCase(), hasEmail: !!str(email) };
    }

    function computeGate(data) {
      const nm = nameFromDoc(data);
      const em = emailFromDoc(data);

      const hasPolicies = policiesAcceptedFromDoc(data);

      const pay = pickPaymentFromDoc(data);
      const hasPayment = pay.paymentReady;

      const hasPhoto = photoReadyFromDoc(data);

      const gender = genderFromDoc(data);
      const hasGender = !!gender;

      const hasProfileSaved = profileSavedFromDoc(data);
      const allGoodSeen = allGoodSeenFromDoc(data);

      const onboardingReady = onboardingReadyFromDoc(data);

      const complete =
        nm.hasName &&
        em.hasEmail &&
        hasPolicies &&
        hasPayment &&
        hasPhoto &&
        hasGender &&
        hasProfileSaved;

      return {
        hasName: nm.hasName,
        hasEmail: em.hasEmail,
        hasPolicies,
        hasPayment,
        hasPhoto,
        hasGender,
        hasProfileSaved,
        allGoodSeen,
        onboardingReady,
        prefill: {
          firstName: nm.firstName,
          lastName: nm.lastName,
          email: em.email,
          paymentMethod: pay.methodKey || "",
          gender: gender || "",
        },
        payment: pay,
        complete,
      };
    }

    // ---------- in-memory state ----------
    const state = {
      firstName: "",
      lastName: "",
      email: "",
      paymentMethod: "",
      paymentSetup: {},
      gender: "",
      photoDataUrl: null,

      done: {
        name: false,
        email: false,
        policies: false,
        payment: false,
        photo: false,
        profile: false,
        allGoodSeen: false,
        onboardingReady: false,
      },
    };

    let step = "name";
    let direction = "forward";
    let legalCache = null;

    // ✅ Precheck after phone auth (server-first) + fast exit
    try {
      const { data } = await getClientDocAny(uid);
      if (data) {
        const gate = computeGate(data);

        state.firstName = gate.prefill.firstName || "";
        state.lastName = gate.prefill.lastName || "";
        state.email = gate.prefill.email || "";
        state.paymentMethod = gate.prefill.paymentMethod || "";
        state.gender = gate.prefill.gender || "";

        state.done.name = gate.hasName;
        state.done.email = gate.hasEmail;
        state.done.policies = gate.hasPolicies;
        state.done.payment = gate.hasPayment;
        state.done.photo = gate.hasPhoto;
        state.done.profile = gate.hasGender && gate.hasProfileSaved;
        state.done.allGoodSeen = !!gate.allGoodSeen;
        state.done.onboardingReady = !!gate.onboardingReady;

        if (gate.onboardingReady && gate.allGoodSeen) {
          return { ok: true, skipped: true };
        }
      }
    } catch (e) {
      console.warn("[runPostVerifySignupFlow] precheck failed, continuing normal flow:", e);
    }

    function nextMissingStep() {
      if (!state.done.name) return "name";
      if (!state.done.email) return "email";
      if (!state.done.policies) return "policies";

      if (!state.done.payment) {
        if (state.paymentMethod) return "paySetup";
        return "payMethod";
      }

      if (!state.done.photo) return "addPhoto";

      if (!state.done.profile && !profileCheckDoneLocal()) return "profileCheck";

      if (!state.done.allGoodSeen) return "allGood";
      return "done";
    }

    step = nextMissingStep();

    while (step !== "done") {
      const auto = nextMissingStep();
      if (step !== auto && step !== "allGood") {
        step = auto;
        continue;
      }

      // ---------------- NAME ----------------
      if (step === "name") {
        const res = await openNameSheet({
          prefillFirst: state.firstName,
          prefillLast: state.lastName,
          direction,
        });

        if (!res?.ok) {
          if (res?.reason === "back_to_signup") return { ok: false, reason: "back_to_signup" };
          throw new Error("cancel_name");
        }

        state.firstName = str(res.firstName);
        state.lastName = str(res.lastName);

        if (!state.firstName || !state.lastName) {
          alert("Please enter your first and last name.");
          direction = "back";
          continue;
        }

        try {
          await callWithRetry(
            saveClientName,
            { firstName: state.firstName, lastName: state.lastName, source: "signup" },
            { attempts: 2, delayMs: 650 }
          );
          state.done.name = true;
          direction = "forward";
          step = nextMissingStep();
          continue;
        } catch (err) {
          console.error("[saveClientName] failed:", err);
          alert("Couldn’t save your name right now. Please try again.");
          direction = "back";
          continue;
        }
      }

      // ---------------- EMAIL ----------------
      if (step === "email") {
        const res = await openEmailSheet({
          defaultEmail: state.email,
          direction,
        });

        if (!res?.ok) {
          if (res?.reason === "back") {
            direction = "back";
            step = "name";
            continue;
          }
          throw new Error("cancel_email");
        }

        state.email = str(res.email).toLowerCase();

        if (!state.email) {
          alert("Enter a valid email.");
          direction = "back";
          continue;
        }

        try {
          await callWithRetry(saveClientEmail, { email: state.email, source: "signup" }, { attempts: 2, delayMs: 750 });
          state.done.email = true;
          direction = "forward";
          step = nextMissingStep();
          continue;
        } catch (err) {
          console.error("[saveClientEmail] failed:", err);

          if (isAlreadyExists(err)) {
            alert("That email is already in use. Try another email.");
            direction = "back";
            continue;
          }

          alert("Couldn’t save your email right now. Please try again.");
          direction = "back";
          continue;
        }
      }

      // ---------------- POLICIES ----------------
      if (step === "policies") {
        try {
          legalCache = legalCache || (await loadClientLegalDocs());
        } catch (e) {
          console.error("[loadClientLegalDocs] failed:", e);
          alert("Couldn’t load Terms & Privacy right now. Please try again.");
          direction = "back";
          step = "email";
          continue;
        }

        const tosRes = await openTosSheet({
          tosHtml: legalCache?.tosHtml || "",
          privacyHtml: legalCache?.privacyHtml || "",
          tosTitle: legalCache?.tosMeta?.title || "Terms of Service",
          privacyTitle: legalCache?.privacyMeta?.title || "Privacy Policy",
          direction,
        });

        if (!tosRes?.ok) {
          if (tosRes?.reason === "back") {
            direction = "back";
            step = "email";
            continue;
          }
          throw new Error("cancel_policies");
        }

        const reviewedAt = new Date().toISOString();
        const policiesPayload = {
          acknowledged: true,
          source: "signup",
          reviewedAt,
          tosDocId: "client_terms_of_service",
          tosReviewed: true,
          tosVersion: legalCache?.tosMeta?.version ?? null,
          privacyDocId: "client_privacy_policy",
          privacyReviewed: true,
          privacyVersion: legalCache?.privacyMeta?.version ?? null,
          smsConsent: true,
          acceptedTos: true,
          acceptedPrivacy: true,
        };

        try {
          await callWithRetry(saveClientPolicies, policiesPayload, { attempts: 2, delayMs: 650 });
          state.done.policies = true;
          direction = "forward";
          step = nextMissingStep();
          continue;
        } catch (err) {
          console.error("[saveClientPolicies] failed:", err);
          alert("Couldn’t save Terms & Privacy right now. Please try again.");
          direction = "back";
          continue;
        }
      }

      // ---------------- PAYMENT METHOD ----------------
      if (step === "payMethod") {
        const res = await openPaymentMethodSheet({ direction });
        if (!res?.ok) throw new Error("cancel_payment");

        const method = str(res.method);
        const allowed = ["card", "apple_pay", "cash_app", "venmo", "paypal", "crypto"];
        if (!allowed.includes(method)) {
          alert("Unknown payment method. Please choose again.");
          direction = "back";
          continue;
        }

        state.paymentMethod = method;
        direction = "forward";
        step = "paySetup";
        continue;
      }

      // ---------------- PAYMENT SETUP ----------------
      if (step === "paySetup") {
        const method = state.paymentMethod;

        let setupRes = null;
        if (method === "card") setupRes = await openCardSetup({ direction });
        else if (method === "apple_pay") setupRes = await openApplePaySetup({ direction });
        else if (method === "cash_app") setupRes = await openCashAppSetup({ direction });
        else if (method === "venmo") setupRes = await openVenmoSetup({ direction });
        else if (method === "paypal") setupRes = await openPayPalSetup({ direction });
        else if (method === "crypto") setupRes = await openCryptoSetup({ direction });

        if (!setupRes?.ok) {
          if (setupRes?.reason === "back") {
            direction = "back";
            step = "payMethod";
            continue;
          }
          alert("Payment setup wasn’t completed.");
          direction = "back";
          continue;
        }

        const setup = setupRes?.setup && typeof setupRes.setup === "object" ? setupRes.setup : {};

        if (method === "card") {
          const pm = str(setup.stripePaymentMethodId);
          const cus = str(setup.stripeCustomerId);
          if (!pm || !cus) {
            console.warn("[paySetup] card missing Stripe IDs; blocking completion", setup);
            alert("Please enter your card details and press “Save card” to continue.");
            direction = "back";
            continue;
          }
        }

        state.paymentSetup = setup;

        try {
          await saveClientPaymentMethodCallable({
            methodKey: state.paymentMethod,
            setup: state.paymentSetup,
            source: "signup",
          });

          state.done.payment = true;
          direction = "forward";
          step = nextMissingStep();
          continue;
        } catch (err) {
          console.error("[saveClientPaymentMethod] failed:", err);
          alert("Couldn’t save your payment setup right now. Please try again.");
          direction = "back";
          continue;
        }
      }

      // ---------------- ADD PHOTO ----------------
      if (step === "addPhoto") {
        const res = await openAddPhotoSheet({ direction });

        if (!res?.ok) {
          direction = "back";
          continue;
        }

        state.photoDataUrl = res.photoDataUrl || null;
        state.done.photo = true;

        direction = "forward";
        step = nextMissingStep();
        continue;
      }

      // ---------------- PROFILE CHECK ----------------
      if (step === "profileCheck") {
        const res = await openProfileCheckSheet({
          direction,
          firstName: state.firstName,
          lastName: state.lastName,
          photoDataUrl: state.photoDataUrl || null,
          defaultGender: state.gender || "",
        });

        if (!res?.ok) {
          if (res?.reason === "back") {
            direction = "back";
            step = "addPhoto";
            continue;
          }
          direction = "back";
          continue;
        }

        state.firstName = String(res.firstName || state.firstName || "").trim();
        state.lastName = String(res.lastName || state.lastName || "").trim();
        state.gender = String(res.gender || state.gender || "").trim();

        state.done.profile = true;

        try {
          sessionStorage.setItem("hp_profilecheck_done", "1");
        } catch {}

        direction = "forward";
        step = nextMissingStep();
        continue;
      }

      // ---------------- ALL GOOD ----------------
      if (step === "allGood") {
        const res = await openAllGoodSheet({ direction });

        if (!res?.ok) {
          direction = "back";
          step = nextMissingStep();
          continue;
        }

        try {
          await callWithRetry(finalizeClientOnboarding, { source: "signup_allgood" }, { attempts: 2, delayMs: 650 });
          state.done.allGoodSeen = true;
          state.done.onboardingReady = true;
        } catch (e) {
          const { missing } = parseCallableErr(e);
          console.warn("[finalizeClientOnboarding] failed:", e);

          if (Array.isArray(missing) && missing.length) {
            const map = {
              name: "name",
              email: "email",
              policies: "policies",
              payment: "payMethod",
              photo: "addPhoto",
              profile: "profileCheck",
            };

            const first = String(missing[0] || "").toLowerCase();
            const target = map[first] || "name";

            alert(`Almost done — we still need: ${missing.join(", ")}.`);
            direction = "back";

            state.done.allGoodSeen = false;
            step = target;
            continue;
          }

          alert("Saved, but we couldn't finalize onboarding. Please try again.");
          direction = "back";
          state.done.allGoodSeen = false;
          step = nextMissingStep();
          continue;
        }

        step = "done";
        break;
      }

      throw new Error(`unknown_step:${step}`);
    }

    return { ok: true };
  } finally {
    window.__hpOnboardingRunning = false;
    try {
      sessionStorage.removeItem("hp_onboarding_lock");
    } catch {}
  }
}