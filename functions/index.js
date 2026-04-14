// functions/index.js
const { onRequest, onCall, HttpsError } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { setGlobalOptions } = require("firebase-functions/v2/options");
const { defineSecret } = require("firebase-functions/params");

const logger = require("firebase-functions/logger");
const axios = require("axios");
const nodemailer = require("nodemailer");
const crypto = require("crypto");
const Stripe = require("stripe");
const cors = require("cors")({ origin: true });

// ✅ Secrets (define BEFORE setGlobalOptions)
const GOOGLE_API_KEY = defineSecret("GOOGLE_API_KEY");
const PLACE_ID = defineSecret("PLACE_ID");
const EMAIL_USER = defineSecret("EMAIL_USER");
const EMAIL_PASS = defineSecret("EMAIL_PASS");
const NOWPAYMENTS_API_KEY = defineSecret("NOWPAYMENTS_API_KEY");
const STRIPE_SECRET_KEY = defineSecret("STRIPE_SECRET_KEY");


// ✅ ONE global options block
setGlobalOptions({
  region: "us-central1",
});


// ✅ Admin SDK init (safe)
const admin = require("firebase-admin");
try { admin.app(); } catch { admin.initializeApp(); }
const auth = admin.auth();
const db = admin.firestore();

// ✅ Lazy Stripe init so analysis doesn't crash
let stripeClient = null;
function getStripe() {
  if (stripeClient) return stripeClient;

  const key = STRIPE_SECRET_KEY.value(); // runtime only
  if (!key) throw new Error("Missing STRIPE_SECRET_KEY secret.");

  stripeClient = new Stripe(key);
  return stripeClient;
}

// ✅ GA client (optional to keep here)
const { BetaAnalyticsDataClient } = require("@google-analytics/data");
const analyticsDataClient = new BetaAnalyticsDataClient();

// ------- TUNE THESE -------
const HOURS = 24;
const MS_THRESHOLD = HOURS * 60 * 60 * 1000;


function toE164(raw) {
  const d = String(raw || '').replace(/\D/g, '');
  if (d.length === 10) return '+1' + d;
  if (d.length === 11 && d.startsWith('1')) return '+' + d;
  return raw && raw.startsWith('+') ? raw : null;
}

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function emailHash(email) {
  return crypto.createHash("sha256").update(email, "utf8").digest("hex");
}

function getDefaultPaymentMethods({ country = "US", currency = "USD" } = {}) {
  const defs = [
    { methodKey: "card",      displayLabel: "Card" },
    { methodKey: "apple_pay", displayLabel: "Apple Pay" },
    { methodKey: "cash_app",  displayLabel: "Cash App" },
    { methodKey: "venmo",     displayLabel: "Venmo" },
    { methodKey: "paypal",    displayLabel: "PayPal" },
    { methodKey: "crypto",    displayLabel: "Crypto" },
  ];

  // status: not_selected | selected_pending_setup | ready
  // enabled: true only when ready/usable
  return defs.map((d) => ({
    methodKey: d.methodKey,
    displayLabel: d.displayLabel,
    supported: true,
    selectedAt: null,
    enabled: false,
    status: "not_selected",
    country,
    currency,
    setup: null,
  }));
}

function upsertMethods(methods, updater) {
  const arr = Array.isArray(methods) ? methods : [];
  const byKey = new Map(arr.filter(Boolean).map((m) => [m.methodKey, m]));
  const keys = ["card", "apple_pay", "cash_app", "venmo", "paypal", "crypto"];

  return keys.map((k) => {
    const existing = byKey.get(k) || null;
    return updater(k, existing);
  });
}


/* =======================================================================================
 * getGoogleReviews  (kept as-is, v2)
 * =======================================================================================
 */
exports.getGoogleReviews = onRequest(
  { secrets: [GOOGLE_API_KEY, PLACE_ID] },
  async (req, res) => {
  // CORS
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.set("Access-Control-Allow-Methods", "GET, OPTIONS");
  if (req.method === "OPTIONS") return res.status(204).send("");

  const apiKey = GOOGLE_API_KEY.value();
  const placeId = PLACE_ID.value();

  if (!apiKey || !placeId) {
    return res.status(500).json({ error: "Server not configured (missing api key or place id)" });
  }

  try {
    const url =
      "https://maps.googleapis.com/maps/api/place/details/json" +
      `?place_id=${encodeURIComponent(placeId)}` +
      `&fields=name,rating,user_ratings_total,reviews` +
      `&key=${encodeURIComponent(apiKey)}`;

    const { data } = await axios.get(url, { timeout: 8000 });
    const result = data?.result || {};

    const raw = Array.isArray(result.reviews) ? result.reviews : [];
    const reviews = raw.slice(0, 5).map((r) => ({
      author_name: r.author_name,
      rating: r.rating,
      text: r.text,
      time: r.time, // unix seconds
      relative_time: r.relative_time_description,
      profile_photo_url: r.profile_photo_url,
    }));

    return res.status(200).json({
      name: result.name || null,
      rating: result.rating ?? null,
      user_ratings_total: result.user_ratings_total ?? null,
      reviews_count: reviews.length,
      reviews,
    });
  } catch (err) {
    const status = err.response?.status || 500;
    const msg = err.response?.data?.error_message || err.message;
    console.error("Places error", { status, msg });
    return res.status(500).json({ error: "Error fetching reviews." });
  }
});

/* =======================================================================================
 * authCheckPhoneExists (kept as-is, v2)
 * POST { phone: "+15551234567" } -> { ok:true, exists:true|false }
 * =======================================================================================
 */
exports.authCheckPhoneExists = onRequest({ cors: true }, async (req, res) => {
  try {
    if (req.method !== "POST") return res.status(405).send("Method Not Allowed");

    // 🔐 App Check first
    const token = req.header("X-Firebase-AppCheck");
    if (!token) return res.status(401).json({ ok:false, error: "missing_app_check" });
    await admin.appCheck().verifyToken(token);

    const phone = (req.body && req.body.phone) ? String(req.body.phone) : "";
    if (!phone.startsWith("+") || phone.length < 8) {
      return res.status(400).json({ ok: false, error: "Invalid E.164 phone" });
    }

    // Now check Auth (not found -> exists:false)
    try {
      const user = await auth.getUserByPhoneNumber(phone);
      return res.json({ ok: true, exists: !!user?.uid });
    } catch {
      return res.json({ ok: true, exists: false });
    }
  } catch (err) {
    console.error("authCheckPhoneExists error:", err);
    return res.status(500).json({ ok: false, error: "server_error" });
  }
});

/* =======================================================================================
 * submitDeletionRequest (NEW)
 * One v2 HTTPS function that sends two emails (to team + requester)
 *
 * POST JSON:
 * {
 *   role: "client" | "professional",
 *   email: "user@example.com",
 *   phone: "+15555555555",
 *   reason: "No longer need the service" | "Privacy concerns" | "Too expensive" | "Found an alternative" | "Technical issues" | "Other",
 *   otherReason?: "text if reason === 'Other'"
 * }
 * =======================================================================================
 */
// submitDeletionRequest: checks Firestore (server-side), sends team email always,
// and only sends the requester confirmation if an account match is found.
exports.submitDeletionRequest = onRequest({ cors: true }, async (req, res) => {
  // CORS (include App Check header)
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Firebase-AppCheck");
  res.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  if (req.method === "OPTIONS") return res.status(204).send("");
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "method_not_allowed" });

  // 🔐 Require valid App Check token (works for onRequest)
  try {
    const token = req.header("X-Firebase-AppCheck");
    if (!token) return res.status(401).json({ ok: false, error: "missing_app_check" });

    const decoded = await admin.appCheck().verifyToken(token);

    // Optional: lock to specific app IDs
    // const allowed = new Set(["YOUR_WEB_APP_ID", "YOUR_ANDROID_APP_ID"]);
    // if (!allowed.has(decoded.appId)) {
    //   return res.status(403).json({ ok: false, error: "app_not_allowed" });
    // }
  } catch (e) {
    console.error("AppCheck verify failed:", e?.message || e);
    return res.status(401).json({ ok: false, error: "invalid_app_check" });
  }

  try {
    const body = typeof req.body === "object" ? req.body : {};
    const role = String(body.role || "");
    const emailRaw = String(body.email || "");
    const phoneRaw = String(body.phone || "");
    const reason = String(body.reason || "");
    const otherReason = String(body.otherReason || "");
    const finalReason = reason === "Other" && otherReason ? `Other: ${otherReason}` : reason;

    if (!role || !emailRaw || !phoneRaw || !finalReason) {
      return res.status(400).json({ ok: false, error: "missing_fields" });
    }

    const email = emailRaw.trim().toLowerCase();
    const roleLabel = role === "professional" ? "Pro (HP24 Pro)" : "Client (Handy People)";
    const ts = new Date().toISOString();

    // Normalize phone to E.164
    function normalizePhoneE164(raw) {
      if (!raw) return null;
      raw = String(raw).trim();
      const startsWithPlus = raw.startsWith("+");
      const digits = raw.replace(/\D/g, "");
      if (startsWithPlus) return (digits.length >= 8 && digits.length <= 15) ? `+${digits}` : null;
      if (digits.length === 11 && digits[0] === "1") return `+1${digits.slice(1)}`;
      if (digits.length === 10) return `+1${digits}`;
      if (digits.length >= 8 && digits.length <= 15) return `+${digits}`;
      return null;
    }
    const phone = normalizePhoneE164(phoneRaw);
    if (!phone) return res.status(400).json({ ok: false, error: "invalid_phone" });

    // Firestore existence check (server-side, no enumeration)
    const coll = role === "professional" ? "professionals" : "clients";
    let exists = false;
    try {
      const byEmail = await admin.firestore().collection(coll).where("email", "==", email).limit(1).get();
      exists = !byEmail.empty;
      if (!exists) {
        const byPhone = await admin.firestore().collection(coll).where("phoneNumber", "==", phone).limit(1).get();
        exists = !byPhone.empty;
      }
    } catch (qErr) {
      console.warn("Existence check failed (non-fatal):", qErr?.message || qErr);
    }

    // Email transport (Gmail SMTP + App Password)
    const user = EMAIL_USER.value(); // e.g. handyppl.com@gmail.com
    const pass = EMAIL_PASS.value();
    if (!user || !pass) {
      console.error("Missing EMAIL_USER/EMAIL_PASS secrets");
      return res.status(500).json({ ok: false, error: "server_not_configured" });
    }

    const transporter = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: { user, pass },
    });

    try { await transporter.verify(); }
    catch (e) {
      console.error("SMTP verify failed:", e);
      return res.status(500).json({ ok: false, error: "email_auth_failed" });
    }

    const fromHeader = `"Handy People LLC" <${user}>`;   // MUST match the authenticated mailbox
    const replyTo   = "info@handyppl.com";

    // Team email (always)
    const teamMsg = {
      from: fromHeader,
      replyTo,
      to: "info@handyppl.com",
      subject: `Account Deletion Request — ${roleLabel} — ${email}`,
      html:
`<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5">
  <p><strong>Account deletion request received.</strong></p>
  <ul>
    <li><strong>Timestamp:</strong> ${ts}</li>
    <li><strong>Role:</strong> ${roleLabel}</li>
    <li><strong>Email:</strong> ${email}</li>
    <li><strong>Phone:</strong> ${phone}</li>
    <li><strong>Reason:</strong> ${finalReason}</li>
    <li><strong>Account lookup:</strong> ${exists ? "MATCHED" : "NO MATCH FOUND"}</li>
  </ul>
</div>`
    };

    // Requester confirmation (only if matched)
    const userMsg = {
      from: fromHeader,
      replyTo,
      to: email,
      subject: "We received your account deletion request",
      html:
`<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5">
  <p>Hi,</p>
  <p>We received your account deletion request for <strong>${roleLabel}</strong>.</p>
  <p><strong>Please allow up to 72 hours</strong> for us to process your request.</p>
  <p>If you didn’t make this request, reply to this email immediately.</p>
  <p>— Handy People LLC<br/> <a href="mailto:info@handyppl.com">info@handyppl.com</a></p>
</div>`
    };

    const ops = [transporter.sendMail(teamMsg)];
    if (exists) ops.push(transporter.sendMail(userMsg));

    const results = await Promise.allSettled(ops);
    const failures = results.filter(r => r.status === "rejected");
    if (failures.length) {
      console.error("sendMail failure(s):", failures.map(f => f.reason?.message || f.reason));
      return res.status(500).json({ ok: false, error: "email_send_failed" });
    }

    // Optional audit log
    try {
      await admin.firestore().collection("deletionRequests").add({
        role, roleLabel, email, phone, reason: finalReason,
        existsAtSubmit: exists,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    } catch (logErr) {
      console.warn("Non-fatal log error:", logErr?.message || logErr);
    }

    // Always ok (don’t reveal existence)
    return res.json({ ok: true });
  } catch (err) {
    console.error("submitDeletionRequest error:", err);
    return res.status(500).json({ ok: false, error: "internal_error" });
  }
});



function isLikelyAnonymous(u) {
  const noProviders = (u.providerData?.length || 0) === 0;
  const noEmail = !u.email;
  const noPhone = !u.phoneNumber;
  return noProviders && noEmail && noPhone;
}

// If you use a *global* carts collection like carts/{cartId} with ownerUid:
async function hasMeaningfulData(uid) {
  const [jobsSnap, clientSnap] = await Promise.all([
    db.collection("jobs").where("clientId", "==", uid).limit(1).get(),
    db.collection("clients").where("uid", "==", uid).limit(1).get(), // ⬅️ query by uid
  ]);
  // If you also store carts by ownerUid, include that query too.
  return !jobsSnap.empty || !clientSnap.empty;
}


async function isRecentlyActive(uid, thresholdMs) {
  // sessions/{uid} { lastActiveAt: Timestamp }
  const snap = await db.doc(`sessions/${uid}`).get();
  const last = snap.get("lastActiveAt");
  if (!last?.toDate) return false;
  return (Date.now() - last.toDate().getTime()) < thresholdMs;
}

exports.purgeStaleAnonymousUsers = onSchedule(
  {
    schedule: "every 60 minutes",
    timeZone: "America/Los_Angeles",
    memory: "256MiB",
    region: "us-central1",
  },
  async () => {
    const cutoffMs = Date.now() - MS_THRESHOLD;

    let nextPageToken;
    let deleted = 0, skippedRecent = 0, skippedMeaningful = 0;

    do {
  const page = await auth.listUsers(1000, nextPageToken);
  for (const u of page.users) {
    try {
      // 1) Only anonymous users
      if (!isLikelyAnonymous(u)) continue;

      // 2) Old enough (24h+)
      const createdMs = new Date(u.metadata.creationTime).getTime();
      if (createdMs > cutoffMs) continue;

      // 3) ⬇️ PLACE IT HERE: skip if recently active (no Firestore reads yet)
      if (await isRecentlyActive(u.uid, MS_THRESHOLD)) {
        skippedRecent++;
        continue;
      }

      // 4) Only now check Firestore for meaningful data (cart/jobs/profile)
      if (await hasMeaningfulData(u.uid)) {
        skippedMeaningful++;
        continue;
      }

      // 5) Safe to delete
      await auth.deleteUser(u.uid);
      deleted++;
    } catch (err) {
      logger.error(`Failed to check/delete user ${u.uid}`, err);
    }
  }
  nextPageToken = page.pageToken;
} while (nextPageToken);

    logger.info(`Anon purge: deleted=${deleted}, skippedRecent=${skippedRecent}, skippedMeaningful=${skippedMeaningful}`);
  }
);



exports.ensureClientAuth = onRequest(async (req, res) => {
  // CORS
  const allow = ['https://handyppl.com', 'https://www.handyppl.com'];
  const origin = req.get('origin');
  if (allow.includes(origin)) { res.set('Access-Control-Allow-Origin', origin); res.set('Vary', 'Origin'); }
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).send('');
  if (req.method !== 'POST')   return res.status(405).send('Method Not Allowed');

  try {
    const {
      // identity
      firstName = '', lastName = '',
      email: emailRaw, phone: phoneRaw,

      // address
      street = '', city = '', state = '', zip = '',

      // extras
      smsConsent = false, invited = true,

      // backward-compat: if you already have a temp client doc id you want mirrored
      clientId: optionalClientId
    } = req.body || {};

    const email = String(emailRaw || '').trim().toLowerCase();
    const toE164 = (raw) => {
      const d = String(raw || '').replace(/\D/g, '');
      if (d.length === 10) return `+1${d}`;
      if (d.length === 11 && d.startsWith('1')) return `+${d}`;
      return raw && String(raw).startsWith('+') ? String(raw) : null;
    };
    const phoneNumber = toE164(phoneRaw);
    if (!email)       return res.status(400).json({ error: 'email required' });
    if (!phoneNumber) return res.status(400).json({ error: 'valid phone required (E.164)' });

    // --- ensure/create the Auth user ---
    let user = null;
    try { user = await auth.getUserByEmail(email); } catch {}
    if (!user) { try { user = await auth.getUserByPhoneNumber(phoneNumber); } catch {} }

    let created = false;
    if (!user) {
      user = await auth.createUser({
        email, phoneNumber,
        emailVerified: false, disabled: false,
        displayName: [firstName, lastName].filter(Boolean).join(' ').trim() || undefined,
      });
      created = true;
    } else {
      const updates = {};
      if (!user.email)        updates.email = email;
      if (!user.phoneNumber)  updates.phoneNumber = phoneNumber;
      if (Object.keys(updates).length) user = await auth.updateUser(user.uid, updates);
    }

    // --- write full profile at clients/{uid} ---
    const uid = user.uid;
    const upperState = (state || '').toUpperCase().trim();
    const hasAddr = !!(street && city && upperState && zip);
    const now = admin.firestore.FieldValue.serverTimestamp();

    // Generate CL-YYYY-XXXX if missing (idempotent)
    const genClientID = () => {
      const year = (new Date()).getFullYear();
      return `CL-${year}-${Math.random().toString(36).substring(2,8).toUpperCase()}`;
    };

    // read existing to preserve fields if present
    const uidRef = db.collection('clients').doc(uid);
    const prev = await uidRef.get();
    const prevData = prev.exists ? prev.data() : {};

    const profile = {
      // core
      uid,
      firstName, lastName,
      email, phoneNumber,
      role: prevData.role || 'client',
      bio: prevData.bio || 'Hi add your vision here.',
      profilePic: prevData.profilePic || 'assets/default.png',

      // addr
      street, city, state: upperState, zip,

      // flags (sales-created = pre-approved)
      accountCreated: true,
      hasSeenWelcome: true,
      agreedToTerms: true,
      membership: prevData.membership || 'Basic',
      verified: true,
      verifiedAt: prevData.verifiedAt || now,
      profileCompleted: hasAddr ? true : !!prevData.profileCompleted,
      smsConsent: !!(prevData.smsConsent || smsConsent),

      // mirrors used elsewhere
      lockedEmail: email,
      lockedPhone: phoneNumber,

      // meta
      source: 'sales',
      invited: !!invited,
      needsAccount: false,

      // timestamps & ids
      created_at: prevData.created_at || now,
      timestamp: now,
      clientID: prevData.clientID || genClientID(),
    };

    await uidRef.set(profile, { merge: true });

    // default address subdoc (for account.html)
    if (hasAddr) {
      await db.collection('clients').doc(uid)
        .collection('otherAddresses').doc('addressBook')
        .set({ defaultAddress: { street, city, state: upperState, zip } }, { merge: true });
    }

    // (Optional) also mirror to any pre-existing temp doc id
    if (optionalClientId && optionalClientId !== uid) {
      await db.collection('clients').doc(optionalClientId).set({
        uid, accountCreated: true,
        lockedEmail: email, lockedPhone: phoneNumber,
        email, phoneNumber, timestamp: now
      }, { merge: true });
    }

    return res.json({
      ok: true,
      uid,
      created,
      wroteProfileAt: `clients/${uid}`,
      wroteDefaultAddress: hasAddr,
      message: created ? 'auth_user_created' : 'auth_user_exists_or_updated'
    });
  } catch (err) {
    console.error('ensureClientAuth error', err);
    if (String(err?.message || '').includes('already exists')) {
      return res.status(409).json({ error: 'conflict', message: err.message });
    }
    return res.status(500).json({ error: 'internal', message: err.message });
  }
});


// ---- server-side guard (backend only)
async function requireStaff(req) {
  const hdr = req.get('authorization') || req.get('Authorization') || '';
  const token = hdr.startsWith('Bearer ') ? hdr.slice(7) : null;
  if (!token) {
    const err = new Error('missing_auth'); err.code = 401; throw err;
  }

  const decoded = await auth.verifyIdToken(token, true);
  // accept any of these claims as "staff"
  if (decoded.admin || decoded.staff || decoded.role === 'staff' || decoded.role === 'admin') {
    return decoded; // OK
  }
  const err = new Error('forbidden'); err.code = 403; throw err;
}


// Staff-only: mark a user's email as verified (Option B for sales flow)
exports.adminVerifyClientEmail = onRequest(async (req, res) => {
  // CORS (same style as your other endpoints)
  const allow = ['https://handyppl.com', 'https://www.handyppl.com'];
  const origin = req.get('origin');
  if (allow.includes(origin)) { res.set('Access-Control-Allow-Origin', origin); res.set('Vary', 'Origin'); }
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).send('');
  if (req.method !== 'POST')   return res.status(405).send('Method Not Allowed');

  try {
    // must be called by a signed-in staff/admin (ID token in Authorization header)
    await requireStaff(req);

    const { uid, email } = req.body || {};
    if (!uid)   return res.status(400).json({ error: 'uid required' });
    if (!email) return res.status(400).json({ error: 'email required' });

    // 1) update Auth: set email + mark verified
    await auth.updateUser(uid, { email, emailVerified: true, disabled: false });

    // 2) reflect in Firestore client profile
    const now = admin.firestore.FieldValue.serverTimestamp();
    await db.collection('clients').doc(uid).set({
      email,
      lockedEmail: email,
      verified: true,
      verifiedAt: now,
      accountCreated: true,
      hasSeenWelcome: true,
      agreedToTerms: true
    }, { merge: true });

    return res.json({ ok: true, uid, email, message: 'email_marked_verified' });
  } catch (e) {
    const code = e.code && Number.isInteger(e.code) ? e.code : 500;
    return res.status(code).json({ error: e.message || 'internal' });
  }
});


exports.grantAdminRole = onRequest(async (req, res) => {
  const { uid, role = 'admin' } = req.query;

  if (!uid) return res.status(400).send("Missing ?uid=");

  // You can set role to "staff" if you prefer
  const claims = role === "admin"
    ? { admin: true, role: "admin" }
    : { staff: true, role: "staff" };

  await admin.auth().setCustomUserClaims(uid, claims);

  res.send(`✅ Set ${JSON.stringify(claims)} for user ${uid}`);
});



// ✅ Urgent fee enforced server-side (Option 2)
const URGENT_DISPATCH_USD = 19.99;

exports.createNowPaymentsInvoice = onRequest(
  { secrets: [NOWPAYMENTS_API_KEY] },
  async (req, res) => {
    // CORS – allow your domain
    res.set("Access-Control-Allow-Origin", "https://handyppl.com");
    res.set("Access-Control-Allow-Headers", "Content-Type");
    res.set("Access-Control-Allow-Methods", "POST, OPTIONS");
    if (req.method === "OPTIONS") return res.status(204).send("");

    try {
      if (req.method !== "POST") {
        return res.status(405).json({ error: "Method not allowed" });
      }

      const bodyIn = req.body || {};

      // ✅ new params for urgent support
      const type = String(bodyIn.type || "job").toLowerCase(); // 'job' | 'urgent'
      const plan = String(bodyIn.plan || bodyIn.mode || "full").toLowerCase(); // accepts plan OR mode
      const preferredPayCurrency = bodyIn.preferredPayCurrency;

      // job params
      const jobId = bodyIn.jobId ? String(bodyIn.jobId) : null;
      const jobCode = bodyIn.jobCode ? String(bodyIn.jobCode) : null;
      const amountUsdIn = bodyIn.amountUsd;

      // urgent params
      const requestId = bodyIn.requestId ? String(bodyIn.requestId) : null;
      const proId = bodyIn.proId ? String(bodyIn.proId) : null;

      const apiKey = NOWPAYMENTS_API_KEY.value();
      if (!apiKey) {
        console.error("NOWPayments API key not set in secrets");
        return res.status(500).json({ error: "Server config error" });
      }

      // ⬇️ Decide if we should lock to a specific coin
      // front-end sends: "btc", "eth", "xrp", "usdc" or null/"auto"
      let payCurrency;
      if (preferredPayCurrency) {
        const candidate = String(preferredPayCurrency).toLowerCase();
        const allowed = new Set(["btc", "eth", "xrp", "usdc"]); // extend anytime
        if (allowed.has(candidate)) payCurrency = candidate;
      }

      // ───────────────────────────────────────────────────────────
      // ✅ Determine server-trusted amount + order id/desc + URLs
      // ───────────────────────────────────────────────────────────
      let priceAmountUsd;
      let orderId;
      let orderDescription;

      // success/cancel URLs
      let successUrl;
      let cancelUrl;

      const isRemainder = plan === "remainder"; // supports your earlier naming
      const isDeposit = plan === "deposit";
      const isFull = plan === "full";

      if (type === "urgent") {
        // ✅ URGENT: enforce fixed amount server-side
        if (!requestId || !proId) {
          return res.status(400).json({ error: "Missing requestId or proId for urgent payment" });
        }

        priceAmountUsd = URGENT_DISPATCH_USD;
        orderId = `urgent_${requestId}`;
        orderDescription = "Urgent Dispatch Fee";

        // Send them back to account page (or wherever you want) with status flags
        successUrl = `https://handyppl.com/account.html?source=crypto-urgent-success&requestId=${encodeURIComponent(
          requestId
        )}`;
        cancelUrl = `https://handyppl.com/account.html?source=crypto-urgent-cancel&requestId=${encodeURIComponent(
          requestId
        )}`;

      } else {
        // ✅ JOB: keep your original behavior, but validate strongly
        const amountUsd = Number(amountUsdIn);

        if (!jobId || !amountUsd || amountUsd <= 0) {
          return res.status(400).json({ error: "Missing jobId or amountUsd" });
        }

        // You previously used jobCode || jobId as "codeOrId"
        const codeOrId = jobCode || jobId;

        priceAmountUsd = amountUsd;
        orderId = codeOrId;

        orderDescription = isRemainder
          ? `Remainder payment for job ${codeOrId}`
          : isDeposit
            ? `Deposit payment for job ${codeOrId}`
            : `Handy People booking ${codeOrId}`;

        successUrl = isRemainder
          ? `https://handyppl.com/jobs.html?jobCode=${encodeURIComponent(
              codeOrId
            )}&source=crypto-remainder`
          : `https://handyppl.com/bookingConfirmed.html?jobCode=${encodeURIComponent(
              codeOrId
            )}&source=crypto`;

        cancelUrl = isRemainder
          ? `https://handyppl.com/jobs.html?jobCode=${encodeURIComponent(
              codeOrId
            )}&source=crypto-cancel`
          : `https://handyppl.com/payment.html?jobId=${encodeURIComponent(
              jobId
            )}&source=crypto-cancel`;
      }

      // ───────────────────────────────────────────────────────────
      // ✅ Build NOWPayments invoice request
      // ───────────────────────────────────────────────────────────
      const npBody = {
        price_amount: Number(priceAmountUsd),
        price_currency: "usd",
        order_id: orderId,
        order_description: orderDescription,
        success_url: successUrl,
        cancel_url: cancelUrl,

        // Keep your existing IPN callback
        ipn_callback_url:
          "https://us-central1-hp24app1.cloudfunctions.net/nowPaymentsIpn",
      };

      // ✅ Only send pay_currency if user picked a specific coin
      if (payCurrency) npBody.pay_currency = payCurrency;

      // Node 18+ has global fetch; no extra import needed
      const npRes = await fetch("https://api.nowpayments.io/v1/invoice", {
        method: "POST",
        headers: {
          "x-api-key": apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(npBody),
      });

      const npData = await npRes.json().catch(() => ({}));

      if (!npRes.ok) {
        console.error("NOWPayments invoice error", npRes.status, npData);
        return res.status(500).json({ error: "nowpayments_error", details: npData });
      }

      const invoiceUrl =
        npData.invoice_url || npData.invoice_url_main || npData.invoice_url_live;

      if (!invoiceUrl) {
        console.error("No invoice_url in NOWPayments response", npData);
        return res.status(500).json({ error: "missing_invoice_url", raw: npData });
      }

      return res.json({
        invoiceUrl,
        invoiceId: npData.id || npData.invoice_id || null,

        // optional helpful echoes
        type,
        plan,
        amountUsd: Number(priceAmountUsd),
        orderId,
        lockedCoin: payCurrency || null,
      });
    } catch (err) {
      console.error("createNowPaymentsInvoice error", err);
      return res.status(500).json({ error: "internal_error" });
    }
  }
);


exports.confirmWebPayment = onRequest(
  async (req, res) =>
    cors(req, res, async () => {
      try {
        if (req.method !== "POST") {
          return res
            .status(405)
            .send({ error: "Method not allowed. Use POST." });
        }

        await runConfirmWebPaymentCore(req.body || {});

        return res
          .status(200)
          .send({ success: true, message: "Job updated and cart cleared" });
      } catch (error) {
        console.error("Error in confirmWebPayment:", error);
        return res.status(500).send({ error: error.message });
      }
    })
);


exports.nowPaymentsIpn = onRequest(async (req, res) => {
  if (req.method !== "POST") return res.status(405).send("Method not allowed");

  try {
    const body = req.body || {};
    console.log("NOWPayments IPN:", body);

    const status =
      body.payment_status || body.invoice_status || body.status;
    if (status !== "finished") {
      return res.status(200).send("Ignoring non-finished status");
    }

    const orderId = body.order_id; // you set this to jobCode or jobId
    if (!orderId) throw new Error("Missing order_id in IPN");

    const db = admin.firestore();
    const jobsRef = db.collection("jobs");

    // If orderId is jobCode (your current setup):
    const jobQuery = await jobsRef
      .where("jobCode", "==", orderId)
      .limit(1)
      .get();
    if (jobQuery.empty)
      throw new Error(`Job not found for order_id ${orderId}`);
    const jobDoc = jobQuery.docs[0];
    const jobId = jobDoc.id;

    const jobRef  = jobsRef.doc(jobId);
    const planRef = jobRef.collection("payments").doc("plan");

    // 1) Update your totals (deposit / remaining)
    await db.runTransaction(async (tx) => {
      const planSnap = await tx.get(planRef);
      const plan = planSnap.exists ? planSnap.data() : {};
      const totals = plan.schedule?.totals || {};

      const grand = Number(totals.grandtotal || totals.grandTotal || 0);
      const oldDeposit = Number(totals.deposit || 0);

      const thisPayment = Number(
        body.price_amount || body.payment_amount || 0
      ); // USD
      const newDeposit = oldDeposit + thisPayment;
      const remaining = Math.max(0, grand - newDeposit);

      tx.set(
        planRef,
        {
          schedule: {
            ...(plan.schedule || {}),
            totals: {
              ...totals,
              grandtotal: grand,
              deposit: newDeposit,
              remaining,
            },
          },
          method: "crypto",
        },
        { merge: true }
      );

      tx.update(jobRef, {
        paymentMethod: "crypto",
        status: "Booking Confirmed",
        statusLastUpdated: admin.firestore.FieldValue.serverTimestamp(),
      });
    });

    // 2) ALSO update clients/{uid}/payments + clear carts via shared core
    await runConfirmWebPaymentCore({
      jobCode: orderId,
      amount: Number(body.price_amount || body.payment_amount || 0),
      currency: body.price_currency || "USD",
      method: "crypto",
      plan: "remainder",              // or "full" depending on your flow
      processor: "nowpayments",
      txHash: body.tx_hash || body.payment_id || null,
      invoiceId: body.invoice_id || body.payment_id || null,
    });

    return res.status(200).send("OK");
  } catch (err) {
    console.error("nowPaymentsIpn error", err);
    return res.status(500).send("Error");
  }
});


// Shared core: updates job, writes clients/{uid}/payments, clears carts
async function runConfirmWebPaymentCore({
  jobCode,
  amount,
  currency,
  method,
  plan,
  processor,
  paymentIntentId,
  txHash,
  invoiceId,
}) {
  if (!jobCode) throw new Error("runConfirmWebPaymentCore: missing jobCode");

  // 1) Load job by jobCode
  const jobQuery = await db
    .collection("jobs")
    .where("jobCode", "==", jobCode)
    .limit(1)
    .get();

  if (jobQuery.empty) throw new Error(`Job not found for jobCode=${jobCode}`);

  const jobDoc = jobQuery.docs[0];
  const jobRef = jobDoc.ref;
  const jobData = jobDoc.data() || {};
  const proId = jobData.proId || "";
  const clientUid = jobData.clientId;

  if (!clientUid) {
    throw new Error("Job is missing clientId; cannot record payment.");
  }

  // 2) Load metadata (date/time, hourly, etc.)
  const metadataRef = jobRef.collection("cart_info").doc("metadata");
  const metadataSnap = await metadataRef.get();
  const metadata = metadataSnap.exists ? metadataSnap.data() || {} : {};

  const startDateRaw = metadata.date || "";
  const timeStartRaw = metadata.time || "";

  let cleanTimeStart = "";
  if (timeStartRaw) {
    cleanTimeStart =
      timeStartRaw.replace(/\s?(AM|PM)\s?(AM|PM)?/i, "").trim() +
      (timeStartRaw.toUpperCase().includes("PM") ? " PM" : " AM");
  }
  const fullStartTime = cleanTimeStart || jobData.startTime || "";

  // 3) Update job doc
  const jobUpdateFields = {
    paymentStatus: true,
    timeStart: cleanTimeStart || jobData.timeStart || "",
    startTime: fullStartTime || jobData.startTime || "",
  };

  if (!proId) {
    jobUpdateFields.status = "Booking Confirmed";
    jobUpdateFields.statusLastUpdated = new Date().toISOString();
    jobUpdateFields.statusHistory = admin.firestore.FieldValue.arrayUnion({
      status: "Booking Confirmed",
      timestamp: new Date().toISOString(),
    });
  } else {
    jobUpdateFields.status = "Booking Request Sent";
    jobUpdateFields.messagesActive = true;
  }

  await jobRef.set(jobUpdateFields, { merge: true });

  // 4) Compute / store proPay
  if (metadata.hourly !== undefined && metadata.timeLimit !== undefined) {
    const hourlyRate = parseFloat(metadata.hourly);
    const timeLimitMinutes = parseFloat(metadata.timeLimit);

    const rawPay = hourlyRate * (timeLimitMinutes / 60);
    const proPay = Number(rawPay.toFixed(2));

    await metadataRef.set(
      {
        proPay,
        hourly: hourlyRate,
        timeLimit: timeLimitMinutes,
      },
      { merge: true }
    );

    await jobRef.set({ proPay }, { merge: true });
  }

  // 5) clients/{uid}/payments doc
  const clientRef = db.collection("clients").doc(clientUid);

  const responsesSnap = await clientRef.collection("cart_info").get();
  const responses = {};
  responsesSnap.forEach((d) => {
    if (d.id.startsWith("responses")) responses[d.id] = d.data();
  });

  const startDateForPayment =
    startDateRaw || jobData.startDate || "" || "Scheduled";
  const startTimeForPayment =
    cleanTimeStart ||
    jobData.startTime ||
    jobData.timeStart ||
    jobData.arrivalWindow ||
    "" ||
    "Scheduled";

  const normalizedCurrency =
    (currency || jobData.currency || "USD").toString().toUpperCase();

  const amountNumber =
    amount != null ? Number(amount) : Number(jobData.totalAmount || 0);

  const paymentDoc = {
    jobCode,
    amount: amountNumber,
    currency: normalizedCurrency,
    paymentStatus: true,
    paymentDate: new Date().toISOString(),

    jobDetails: jobData,
    metadata,
    responses,
    startDate: startDateForPayment || "Scheduled",
    startTime: startTimeForPayment || "Scheduled",

    method: method || (normalizedCurrency === "USD" ? "card" : "crypto"),
    plan: plan || jobData.paymentPlan || "single",
    processor: processor || (method === "crypto" ? "nowpayments" : "stripe"),

    stripePaymentIntentId: paymentIntentId || jobData.paymentIntentId || null,
    cryptoTxHash: txHash || null,
    externalInvoiceId: invoiceId || null,

    totalForJob: Number(jobData.totalAmount || 0) || null,
  };

  await clientRef.collection("payments").add(paymentDoc);

  // 6) Clear cart + cart_info
  const [serviceCart, cartInfo] = await Promise.all([
    clientRef.collection("service_cart").get(),
    clientRef.collection("cart_info").get(),
  ]);

  await Promise.all([
    ...serviceCart.docs.map((d) => d.ref.delete()),
    ...cartInfo.docs.map((d) => d.ref.delete()),
  ]);
}

exports.sendEmailSubscriptionWelcome = onDocumentCreated(
  "emailSubscriptions/{emailKey}",
  async (event) => {
    const snap = event.data;
    if (!snap) return; // safety

    const data = snap.data();
    const email = data?.email;
    if (!email) return;

    // --- Get coupon/discount from Firestore (optional) ---
    let discount = 20;
    let coupon = "WELCOME20";

    try {
      const settingsSnap = await db.doc("info/emailSettings").get();
      if (settingsSnap.exists) {
        const s = settingsSnap.data();
        if (s.welcomeDiscountAmount) discount = s.welcomeDiscountAmount;
        if (s.welcomeCouponCode) coupon = s.welcomeCouponCode;
      }
    } catch (e) {
      logger.warn("emailSettings read error:", e?.message || e);
    }

    // --- Build transporter using EMAIL_USER / EMAIL_PASS secrets ---
    const user = EMAIL_USER.value();
    const pass = EMAIL_PASS.value();
    if (!user || !pass) {
      logger.error("Missing EMAIL_USER/EMAIL_PASS secrets for welcome email");
      return;
    }

    const transporter = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: { user, pass },
    });

    const fromHeader = `"Handy People LLC" <${user}>`;
    const replyTo = "info@handyppl.com";
    const encodedEmail = encodeURIComponent(email);
    const unsubscribeUrl = `https://handyppl.com/unsubscribe.html?email=${encodedEmail}`;

const mailOptions = {
  from: fromHeader,
  replyTo,
  to: email,
  subject: "Welcome to Handy People – Your Home’s New Best Friend",
  html: `
  <!DOCTYPE html>
  <html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Welcome to Handy People</title>
  </head>
  <body style="margin:0;padding:0;background-color:#0f172a;">
    <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color:#0f172a;">
      <tr>
        <td align="center" style="padding:24px 12px;">
          <!-- Outer card -->
          <table width="600" border="0" cellspacing="0" cellpadding="0" style="max-width:600px;border-radius:18px;overflow:hidden;background:#020617;">
            <!-- Top banner / gradient -->
            <tr>
              <td style="padding:24px 24px 18px;background:linear-gradient(135deg,#10b981,#059669,#22c55e);">
                <table width="100%">
                  <tr>
                    <td align="left">
                      <div style="font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:13px;font-weight:600;letter-spacing:0.16em;text-transform:uppercase;color:#d1fae5;margin-bottom:6px;">
                        Welcome to Handy People
                      </div>
                      <div style="font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:24px;line-height:1.25;font-weight:800;color:#ecfdf5;">
                        Your shortcut to licensed pros & stress-free home projects.
                      </div>
                    </td>
                    <td align="right" style="vertical-align:top;">
                      <div style="background:rgba(15,23,42,0.2);border-radius:999px;padding:6px 12px;font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:11px;font-weight:600;color:#ecfdf5;white-space:nowrap;">
                        <span style="opacity:0.9;">New member perk</span>
                      </div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <!-- Coupon block -->
            <tr>
              <td style="padding:22px 24px 8px;background-color:#020617;">
                <table width="100%" cellpadding="0" cellspacing="0">
                  <tr>
                    <td align="left">
                      <div style="font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:14px;color:#e5e7eb;margin-bottom:6px;">
                        As a thank you for subscribing, here’s your exclusive welcome offer:
                      </div>
                      <div style="margin-bottom:10px;border-radius:14px;border:1px dashed rgba(148,163,184,0.8);background:radial-gradient(circle at top left,#064e3b,#020617);padding:14px 16px;">
                        <div style="font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:12px;letter-spacing:0.16em;text-transform:uppercase;color:#6ee7b7;margin-bottom:4px;">
                          Welcome offer
                        </div>
                        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;">
                          <div style="font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:22px;font-weight:800;color:#ecfdf5;white-space:nowrap;">
                            ${discount}% OFF
                          </div>
                          <div style="font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:13px;color:#e5e7eb;opacity:0.9;">
                            your first booking or pro consultation when you use this code:
                          </div>
                        </div>
                        <div style="margin-top:10px;">
                          <span style="display:inline-block;padding:8px 14px;border-radius:999px;background:#f9fafb;color:#111827;font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:13px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;">
                            ${coupon}
                          </span>
                        </div>
                        <div style="margin-top:8px;font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:11px;color:#9ca3af;">
                          Apply your code at checkout. Valid for a limited time on eligible services.
                        </div>
                      </div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <!-- CTA -->
            <tr>
              <td align="center" style="padding:4px 24px 20px;background-color:#020617;">
                <a href="https://handyppl.com"
                   style="display:inline-block;padding:12px 32px;border-radius:999px;background:linear-gradient(135deg,#22c55e,#16a34a);color:#f9fafb;text-decoration:none;font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:15px;font-weight:700;box-shadow:0 12px 30px rgba(16,185,129,0.4);">
                  Book a pro in a few taps
                </a>
              </td>
            </tr>

            <!-- “How it works” section -->
            <tr>
              <td style="padding:8px 24px 8px;background-color:#020617;">
                <div style="font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:13px;font-weight:600;text-transform:uppercase;letter-spacing:0.18em;color:#6b7280;margin-bottom:4px;">
                  How Handy People helps
                </div>
                <table width="100%" cellpadding="0" cellspacing="0">
                  <tr>
                    <td valign="top" style="padding-right:10px;">
                      <div style="font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:13px;color:#e5e7eb;margin-bottom:4px;">
                        <strong>1. Tell us what you need</strong><br/>
                        Pick your service type (repairs, installs, TV mounting, plumbing, painting & more).
                      </div>
                    </td>
                  </tr>
                  <tr>
                    <td valign="top" style="padding-right:10px;padding-top:4px;">
                      <div style="font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:13px;color:#e5e7eb;margin-bottom:4px;">
                        <strong>2. We match you with a pro</strong><br/>
                        We connect you with vetted, licensed professionals in your area—no endless searching.
                      </div>
                    </td>
                  </tr>
                  <tr>
                    <td valign="top" style="padding-right:10px;padding-top:4px;">
                      <div style="font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:13px;color:#e5e7eb;">
                        <strong>3. You relax, they handle the rest</strong><br/>
                        Transparent pricing, digital records, and updates from booking to job completion.
                      </div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <!-- Categories row -->
            <tr>
              <td style="padding:4px 24px 18px;background-color:#020617;">
                <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;border-spacing:0 6px;">
                  <tr>
                    <td style="width:33.33%;padding-right:6px;">
                      <div style="border-radius:12px;background:#020617;border:1px solid rgba(55,65,81,0.7);padding:10px 10px;">
                        <div style="font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:11px;text-transform:uppercase;letter-spacing:0.16em;color:#9ca3af;margin-bottom:4px;">
                          Around the house
                        </div>
                        <div style="font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:13px;color:#e5e7eb;">
                          TV mounting, furniture assembly, doors, drywall & more.
                        </div>
                      </div>
                    </td>
                    <td style="width:33.33%;padding:0 3px;">
                      <div style="border-radius:12px;background:#020617;border:1px solid rgba(55,65,81,0.7);padding:10px 10px;">
                        <div style="font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:11px;text-transform:uppercase;letter-spacing:0.16em;color:#9ca3af;margin-bottom:4px;">
                          Systems & utilities
                        </div>
                        <div style="font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:13px;color:#e5e7eb;">
                          Light fixtures, faucets, garbage disposals, and more.
                        </div>
                      </div>
                    </td>
                    <td style="width:33.33%;padding-left:6px;">
                      <div style="border-radius:12px;background:#020617;border:1px solid rgba(55,65,81,0.7);padding:10px 10px;">
                        <div style="font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:11px;text-transform:uppercase;letter-spacing:0.16em;color:#9ca3af;margin-bottom:4px;">
                          Bigger projects
                        </div>
                        <div style="font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:13px;color:#e5e7eb;">
                          Paint, fencing, outdoor projects & more—priced upfront.
                        </div>
                      </div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <!-- Footer with unsubscribe link -->
            <tr>
              <td style="padding:14px 24px 18px;background-color:#020617;border-top:1px solid rgba(31,41,55,0.9);">
                <div style="font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:11px;color:#6b7280;line-height:1.5;">
                  You’re receiving this email because you joined the Handy People list.
                  If this wasn’t you or you’d rather not get these, you can
                  <a href="${unsubscribeUrl}"
                     style="color:#a5b4fc;text-decoration:underline;">
                    click here to unsubscribe
                  </a>.
                  <br/><br/>
                  Handy People LLC · Riverside &amp; San Bernardino County · handyppl.com
                </div>
              </td>
            </tr>
          </table>
          <div style="height:20px;line-height:20px;font-size:1px;">&nbsp;</div>
        </td>
      </tr>
    </table>
  </body>
  </html>
  `,
};


    try {
      await transporter.sendMail(mailOptions);
      logger.info(`Welcome email sent to ${email}`);
    } catch (err) {
      logger.error("sendEmailSubscriptionWelcome error:", err);
    }
  }
);


exports.unsubscribeEmail = onRequest(async (req, res) => {
  // CORS – primarily from your domain, but allow others so the page still works
  const allow = ["https://handyppl.com", "https://www.handyppl.com"];
  const origin = req.get("origin");
  if (allow.includes(origin)) {
    res.set("Access-Control-Allow-Origin", origin);
    res.set("Vary", "Origin");
  } else {
    res.set("Access-Control-Allow-Origin", "*");
  }

  res.set("Access-Control-Allow-Headers", "Content-Type");
  res.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  if (req.method === "OPTIONS") return res.status(204).send("");
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "method_not_allowed" });
  }

  try {
    const body = req.body || {};
    const emailRaw = body.email || "";
    const email = String(emailRaw).trim().toLowerCase();

    if (!email || !email.includes("@")) {
      return res.status(400).json({ ok: false, error: "invalid_email" });
    }

    // Extra metadata from unsubscribe.html
    const rawReason = body.reason || "no_reason_given";
    const reason = String(rawReason).trim() || "no_reason_given";

    const otherReasonRaw = body.otherReason || "";
    const otherReason = String(otherReasonRaw).trim() || null;

    const preferredFreqRaw = body.preferredFrequency || null;
    const preferredFrequency = preferredFreqRaw
      ? String(preferredFreqRaw).trim()
      : null;

    const subsRef = db.collection("emailSubscriptions");
    const snap = await subsRef.where("email", "==", email).get();

    const now = admin.firestore.FieldValue.serverTimestamp();

    // 🔍 Always log the event for analytics (even if no sub doc exists)
    try {
      await db.collection("emailUnsubscribeLogs").add({
        email,
        reason,
        otherReason,
        preferredFrequency,
        source: "html_unsubscribe_page",
        createdAt: now,
      });
    } catch (logErr) {
      console.warn("unsubscribeEmail log error:", logErr?.message || logErr);
    }

    let updatedCount = 0;

    if (!snap.empty) {
      const batch = db.batch();

      snap.docs.forEach((doc) => {
        updatedCount++;
        batch.set(
          doc.ref,
          {
            status: "unsubscribed",
            unsubscribedAt: now,
            lastUpdated: now,
            unsubscribeMeta: {
              reason,
              otherReason,
              preferredFrequency,
              source: "html_unsubscribe_page",
            },
          },
          { merge: true }
        );
      });

      await batch.commit();
    }

    // ✉️ Send confirmation email (non-fatal if it fails)
    try {
      const user = EMAIL_USER.value(); // from your secrets
      const pass = EMAIL_PASS.value();
      if (!user || !pass) {
        console.error("Missing EMAIL_USER/EMAIL_PASS secrets for unsubscribeEmail");
      } else {
        const transporter = nodemailer.createTransport({
          host: "smtp.gmail.com",
          port: 465,
          secure: true,
          auth: { user, pass },
        });

        const fromHeader = `"Handy People LLC" <${user}>`;
        const replyTo = "info@handyppl.com";
        const resubscribeUrl = "https://handyppl.com";

        const html = `
          <!DOCTYPE html>
          <html lang="en">
          <head><meta charset="UTF-8" /></head>
          <body style="margin:0;padding:0;background-color:#020617;">
            <table width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#020617;">
              <tr>
                <td align="center" style="padding:24px 12px;">
                  <table width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;border-radius:18px;overflow:hidden;background:#020617;border:1px solid #111827;">
                    <tr>
                      <td style="padding:20px 22px 14px;background:linear-gradient(135deg,#0f172a,#020617);">
                        <div style="font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#9ca3af;margin-bottom:6px;">
                          Email preferences update
                        </div>
                        <div style="font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:22px;font-weight:800;color:#f9fafb;margin-bottom:4px;">
                          You’ve been unsubscribed
                        </div>
                        <div style="font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:13px;color:#e5e7eb;opacity:0.9;">
                          We’re sorry to see you go, but your choice has been saved.
                        </div>
                      </td>
                    </tr>
                    <tr>
                      <td style="padding:18px 22px 8px;background:#020617;">
                        <p style="margin:0 0 10px;font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:14px;color:#e5e7eb;line-height:1.5;">
                          This email confirms that <strong>${email}</strong> has been unsubscribed from
                          Handy People marketing messages (promos, tips, announcements).
                        </p>
                        <p style="margin:0 0 10px;font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:13px;color:#9ca3af;line-height:1.5;">
                          You may still receive important transactional emails about active bookings,
                          receipts, or account security if you use Handy People for jobs.
                        </p>
                        <p style="margin:0 0 14px;font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:13px;color:#e5e7eb;line-height:1.5;">
                          Change your mind later? You can always visit our site and re-subscribe to get
                          new service announcements and member offers:
                        </p>
                        <p style="margin:0 0 16px;">
                          <a href="${resubscribeUrl}"
                             style="display:inline-block;padding:9px 22px;border-radius:999px;background:linear-gradient(135deg,#22c55e,#16a34a);color:#f9fafb;text-decoration:none;font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:14px;font-weight:600;">
                            Visit Handy People
                          </a>
                        </p>
                      </td>
                    </tr>
                    <tr>
                      <td style="padding:12px 22px 16px;background:#020617;border-top:1px solid #111827;">
                        <div style="font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:11px;color:#6b7280;line-height:1.5;">
                          If you didn’t request this change, reply to this email or contact
                          <a href="mailto:info@handyppl.com" style="color:#a5b4fc;text-decoration:underline;">info@handyppl.com</a>.
                          <br/><br/>
                          Handy People LLC · handyppl.com
                        </div>
                      </td>
                    </tr>
                  </table>
                  <div style="height:16px;line-height:16px;font-size:1px;">&nbsp;</div>
                </td>
              </tr>
            </table>
          </body>
          </html>
        `;

        await transporter.sendMail({
          from: fromHeader,
          replyTo,
          to: email,
          subject: "You’ve been unsubscribed from Handy People emails",
          html,
        });
      }
    } catch (mailErr) {
      console.error("unsubscribeEmail confirmation email error:", mailErr);
      // non-fatal – user is still unsubscribed
    }

    return res.json({ ok: true, updated: updatedCount });
  } catch (err) {
    console.error("unsubscribeEmail error", err);
    return res.status(500).json({ ok: false, error: "internal_error" });
  }
});

// ✅ Scheduled digest / campaign sender (SEND-ON DRIVEN, no frequency throttling)
exports.sendEmailDigests = onSchedule(
  { schedule: "*/5 * * * *", timeZone: "America/Los_Angeles", secrets: [EMAIL_USER, EMAIL_PASS] },
  async () => {
    const now = new Date();

    try {
      const campaignsRef = db.doc("info/emailCampaigns");
      const campaignsSnap = await campaignsRef.get();

      if (!campaignsSnap.exists) {
        logger.info("[digests-sendOn] No info/emailCampaigns doc found, skipping.");
        return;
      }

      const campaigns = campaignsSnap.data() || {};

      // Only include:
      //  - type === "digest"
      //  - isActive === true
      //  - sendOn exists AND <= now
      //  - sentAt is missing (so it only sends once)
      let dueDigests = Object.entries(campaigns).filter(([id, cfg]) => {
        if (!cfg || cfg.type !== "digest" || cfg.isActive !== true) return false;

        if (!cfg.sendOn || !cfg.sendOn.toDate) return false; // require sendOn
        if (cfg.sentAt) return false; // already sent

        const sendOn = cfg.sendOn.toDate();
        return sendOn <= now;
      });

      if (!dueDigests.length) {
        logger.info("[digests-sendOn] No due digest campaigns right now.");
        return;
      }

      // Process in chronological order (soonest first)
      dueDigests.sort((a, b) => a[1].sendOn.toDate() - b[1].sendOn.toDate());

      // 2️⃣ Prepare SMTP transporter
      const user = EMAIL_USER.value();
      const pass = EMAIL_PASS.value();

      if (!user || !pass) {
        logger.error("[digests-sendOn] Missing EMAIL_USER/EMAIL_PASS secrets.");
        return;
      }

      const transporter = nodemailer.createTransport({
        host: "smtp.gmail.com",
        port: 465,
        secure: true,
        auth: { user, pass },
      });

      try {
        await transporter.verify();
      } catch (e) {
        logger.error("[digests-sendOn] SMTP verify failed", e);
        return;
      }

      // 3️⃣ Query active subscribers (ONLY status == "active")
      const subsRef = db
        .collection("emailSubscriptions")
        .where("status", "==", "active");

      const batchSize = 200;

      // Send ALL due campaigns this run
      for (const [campaignId, campaignFromFirstRead] of dueDigests) {
        // 0️⃣ Lock this campaign so overlapping scheduler runs can’t double-send
        const locked = await db.runTransaction(async (tx) => {
          const snap = await tx.get(campaignsRef);
          const data = snap.exists ? snap.data() || {} : {};
          const cur = data[campaignId];

          if (!cur) return false;
          if (cur.sentAt) return false;

          // If there's a lock, respect it unless it's stale (>20 minutes)
          if (cur.sendingLock && cur.sendingLock.toDate) {
            const lockAgeMs = now - cur.sendingLock.toDate();
            if (lockAgeMs < 20 * 60 * 1000) return false;
          }

          tx.set(
            campaignsRef,
            {
              [campaignId]: {
                ...cur,
                sendingLock: admin.firestore.FieldValue.serverTimestamp(),
                lastUpdated: admin.firestore.FieldValue.serverTimestamp(),
              },
            },
            { merge: true }
          );

          return true;
        });

        if (!locked) {
          logger.info(`[digests-sendOn] Skipping ${campaignId} (locked or already sent).`);
          continue;
        }

        // Re-read current campaign config (safest)
        const campaignsSnap2 = await campaignsRef.get();
        const campaigns2 = campaignsSnap2.exists ? campaignsSnap2.data() || {} : {};
        const campaign = campaigns2[campaignId] || campaignFromFirstRead;

        const subject = campaign.subject || "Handy People Home Update";
        const html = campaign.html;

        if (!html) {
          logger.warn(`[digests-sendOn] Campaign ${campaignId} has no html. Disabling.`);
          await campaignsRef.set(
            {
              [campaignId]: {
                ...campaign,
                isActive: false,
                lastError: "Missing html",
                sendingLock: admin.firestore.FieldValue.delete(),
                lastUpdated: admin.firestore.FieldValue.serverTimestamp(),
              },
            },
            { merge: true }
          );
          continue;
        }

        let sentCount = 0;
        let lastDoc = null;

        while (true) {
          let q = subsRef.orderBy("createdAt").limit(batchSize);
          if (lastDoc) q = q.startAfter(lastDoc);

          const snap = await q.get();
          if (snap.empty) break;

          for (const docSnap of snap.docs) {
            const sub = docSnap.data() || {};
            const toEmail = (sub.email || "").trim().toLowerCase();
            if (!toEmail) continue;

            // Optional safety: don’t send the same campaign twice to the same subscriber
            // (helps if a campaign is accidentally re-activated later)
            if (sub.lastCampaignId === campaignId) continue;

            try {
              await transporter.sendMail({
                from: `"Handy People LLC" <${user}>`,
                to: toEmail,
                subject,
                html,
              });

              sentCount++;

              // Update subscriber (no frequency logic; purely last send record)
              await docSnap.ref.set(
                {
                  lastSentAt: admin.firestore.FieldValue.serverTimestamp(),
                  lastCampaignId: campaignId,
                  lastUpdated: admin.firestore.FieldValue.serverTimestamp(),
                },
                { merge: true }
              );

              // Log each send (audit/history)
              await db.collection("emailDigestLogs").add({
                email: toEmail,
                campaignId,
                sentAt: admin.firestore.FieldValue.serverTimestamp(),
              });
            } catch (err) {
              logger.error("[digests-sendOn] Failed to send to", toEmail, err);

              await db.collection("emailDigestLogs").add({
                email: toEmail,
                campaignId,
                error: err.message || String(err),
                failedAt: admin.firestore.FieldValue.serverTimestamp(),
              });
            }
          }

          lastDoc = snap.docs[snap.docs.length - 1];
        }

        logger.info(
          `[digests-sendOn] Campaign ${campaignId} sent to ${sentCount} subs.`
        );

        // Mark campaign as sent (one-and-done) + clear lock
        await campaignsRef.set(
          {
            [campaignId]: {
              ...campaign,
              sentAt: admin.firestore.FieldValue.serverTimestamp(),
              lastDigestRunAt: admin.firestore.FieldValue.serverTimestamp(),
              isActive: false, // ✅ prevents re-sending unless you manually re-activate
              sendingLock: admin.firestore.FieldValue.delete(),
              lastUpdated: admin.firestore.FieldValue.serverTimestamp(),
            },
          },
          { merge: true }
        );
      }
    } catch (err) {
      logger.error("[digests-sendOn] Top-level error", err);
    }
  }
);




// ✅ Scheduled holiday / promo sender
exports.sendHolidayCampaigns = onSchedule(
  {
    // Runs every day at 10:00 AM Pacific
    schedule: "0 10 * * *",
    timeZone: "America/Los_Angeles",
    secrets: [EMAIL_USER, EMAIL_PASS],
  },
  async (event) => {
    try {
      const now = new Date();
      const timeZone = "America/Los_Angeles";

      // Helper to get YYYY-MM-DD in LA time
      const dateFormatter = new Intl.DateTimeFormat("en-CA", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      });
      const todayStr = dateFormatter.format(now); // e.g. "2025-11-28"

      logger.info(`[holiday] Running holiday sender for ${todayStr}`);

      // 1️⃣ Load holiday campaigns from Firestore
      const campaignsSnap = await db.doc("info/emailCampaigns").get();
      if (!campaignsSnap.exists) {
        logger.info("[holiday] No info/emailCampaigns doc found, skipping.");
        return;
      }

      const campaigns = campaignsSnap.data() || {};

      // Expect fields like:
      // black_friday_2025: {
      //   html: "<!DOCTYPE html>...",
      //   subject: "Black Friday Mega Deal",
      //   type: "holiday",
      //   isActive: true,
      //   sendOn: "2025-11-28"
      // }
      const todayHolidayCampaigns = Object.entries(campaigns).filter(
        ([id, cfg]) =>
          cfg &&
          cfg.type === "holiday" &&
          cfg.isActive === true &&
          cfg.sendOn === todayStr
      );

      if (!todayHolidayCampaigns.length) {
        logger.info("[holiday] No active holiday campaigns scheduled for today.");
        return;
      }

      // For now: assume a single holiday campaign per day.
      // If multiple are defined, we'll take the "latest" by id.
      todayHolidayCampaigns.sort((a, b) => a[0].localeCompare(b[0]));
      const [campaignId, campaign] =
        todayHolidayCampaigns[todayHolidayCampaigns.length - 1];

      const subject = campaign.subject || "Handy People Holiday Update";
      const baseHtml = campaign.html;
      if (!baseHtml) {
        logger.warn(`[holiday] Campaign ${campaignId} has no html, skipping.`);
        return;
      }

      logger.info(
        `[holiday] Using campaign ${campaignId} with subject "${subject}" for ${todayStr}`
      );

      // 2️⃣ Prepare SMTP transporter
      const user = EMAIL_USER.value();
      const pass = EMAIL_PASS.value();

      if (!user || !pass) {
        logger.error("[holiday] Missing EMAIL_USER/EMAIL_PASS secrets.");
        return;
      }

      const transporter = nodemailer.createTransport({
        host: "smtp.gmail.com",
        port: 465,
        secure: true,
        auth: { user, pass },
      });

      try {
        await transporter.verify();
      } catch (e) {
        logger.error("[holiday] SMTP verify failed", e);
        return;
      }

      const fromHeader = `"Handy People LLC" <${user}>`;

      // 3️⃣ Query active subscribers
      const subsRef = db
        .collection("emailSubscriptions")
        .where("status", "==", "active");

      const batchSize = 200;
      let lastDoc = null;
      let sentCount = 0;
      let skippedProjectOnly = 0;
      let skippedAlreadySent = 0;

      while (true) {
        let q = subsRef.orderBy("createdAt").limit(batchSize);
        if (lastDoc) q = q.startAfter(lastDoc);

        const snap = await q.get();
        if (snap.empty) break;

        for (const docSnap of snap.docs) {
          const sub = docSnap.data() || {};
          const toEmail = (sub.email || "").trim().toLowerCase();
          if (!toEmail) continue;

          // Respect people who only want project/transactional updates
          const freq =
            (sub.preferences && sub.preferences.frequency) || "standard";
          if (freq === "project_only") {
            skippedProjectOnly++;
            continue;
          }

          // Don't double-send this specific holiday campaign
          if (sub.lastHolidayCampaignId === campaignId) {
            skippedAlreadySent++;
            continue;
          }

          // Per-subscriber unsubscribe link
          const encodedEmail = encodeURIComponent(toEmail);
          const unsubscribeUrl = `https://handyppl.com/unsubscribe.html?email=${encodedEmail}`;

          // If your HTML uses __UNSUB_URL__, replace it with their unique link
          const htmlForUser = baseHtml.replace(
            /__UNSUB_URL__/g,
            unsubscribeUrl
          );

          const mailOptions = {
            from: fromHeader,
            to: toEmail,
            subject,
            html: htmlForUser,
          };

          try {
            await transporter.sendMail(mailOptions);
            sentCount++;

            // Track last holiday campaign per subscriber (separate from digest fields)
            await docSnap.ref.set(
              {
                lastHolidaySentAt:
                  admin.firestore.FieldValue.serverTimestamp(),
                lastHolidayCampaignId: campaignId,
                lastUpdated: admin.firestore.FieldValue.serverTimestamp(),
              },
              { merge: true }
            );

            // Optional: log send
            await db.collection("emailHolidayLogs").add({
              email: toEmail,
              campaignId,
              sentAt: admin.firestore.FieldValue.serverTimestamp(),
              freq,
              sendOn: todayStr,
            });
          } catch (err) {
            logger.error("[holiday] Failed to send to", toEmail, err);
            // Log failures but don’t crash batch
            await db.collection("emailHolidayLogs").add({
              email: toEmail,
              campaignId,
              error: err.message || String(err),
              failedAt: admin.firestore.FieldValue.serverTimestamp(),
              sendOn: todayStr,
            });
          }
        }

        lastDoc = snap.docs[snap.docs.length - 1];
      }

      logger.info(
        `[holiday] Campaign ${campaignId} sent to ${sentCount} subs. ` +
          `Skipped project_only=${skippedProjectOnly}, ` +
          `skippedAlreadySent=${skippedAlreadySent}.`
      );
    } catch (err) {
      logger.error("[holiday] Top-level error", err);
    }
  }
);

exports.getGaVisitors30 = onRequest(async (req, res) => {
  const allowedOrigin = "https://handyppl.com";
  res.set("Access-Control-Allow-Origin", allowedOrigin);
  res.set("Access-Control-Allow-Credentials", "true");
  res.set("Vary", "Origin");

  if (req.method === "OPTIONS") {
    res.set("Access-Control-Allow-Methods", "GET");
    res.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
    return res.status(204).send("");
  }

  try {
    const property = "properties/464890148"; // GA4 property ID

    const [response] = await analyticsDataClient.runReport({
      property,
      dateRanges: [{ startDate: "30daysAgo", endDate: "today" }],
      metrics: [{ name: "totalUsers" }],
    });

    const totalUsers =
      response.rows &&
      response.rows[0] &&
      response.rows[0].metricValues &&
      response.rows[0].metricValues[0] &&
      Number(response.rows[0].metricValues[0].value || 0);

    res.json({ totalUsers });
  } catch (err) {
    console.error(
      "GA visitors fetch failed FULL:",
      JSON.stringify(err, null, 2)
    );
    res.status(500).json({
      error: true,
      message: err.message || "Failed to fetch GA visitors",
      details: err,
    });
  }
});


exports.getGaDashboard = onRequest(async (req, res) => {
  const allowedOrigin = "https://handyppl.com";
  res.set("Access-Control-Allow-Origin", allowedOrigin);
  res.set("Access-Control-Allow-Credentials", "true");
  res.set("Vary", "Origin");

  if (req.method === "OPTIONS") {
    res.set("Access-Control-Allow-Methods", "GET");
    res.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
    return res.status(204).send("");
  }

  const property = "properties/464890148"; // your GA4 property ID

  try {
    const [
      [visitors30Resp],
      [visitors7Resp],
      [pageViews30Resp],
      [topPagesResp],
      [devicesResp],
      [trafficResp],
      [conversionsResp],
      [realtimeResp],
    ] = await Promise.all([
      // Visitors last 30 days
      analyticsDataClient.runReport({
        property,
        dateRanges: [{ startDate: "30daysAgo", endDate: "today" }],
        metrics: [{ name: "totalUsers" }],
      }),

      // Visitors last 7 days
      analyticsDataClient.runReport({
        property,
        dateRanges: [{ startDate: "7daysAgo", endDate: "today" }],
        metrics: [{ name: "totalUsers" }],
      }),

      // Page views last 30 days
      analyticsDataClient.runReport({
        property,
        dateRanges: [{ startDate: "30daysAgo", endDate: "today" }],
        metrics: [{ name: "screenPageViews" }],
      }),

      // Top pages (7 days)
      analyticsDataClient.runReport({
        property,
        dateRanges: [{ startDate: "7daysAgo", endDate: "today" }],
        dimensions: [{ name: "pageTitle" }],
        metrics: [{ name: "screenPageViews" }],
        orderBys: [{
          metric: { metricName: "screenPageViews" },
          desc: true,
        }],
        limit: 5,
      }),

      // Device breakdown (30 days)
      analyticsDataClient.runReport({
        property,
        dateRanges: [{ startDate: "30daysAgo", endDate: "today" }],
        dimensions: [{ name: "deviceCategory" }],
        metrics: [{ name: "totalUsers" }],
        orderBys: [{
          metric: { metricName: "totalUsers" },
          desc: true,
        }],
        limit: 10,
      }),

      // Traffic sources (30 days)
      analyticsDataClient.runReport({
        property,
        dateRanges: [{ startDate: "30daysAgo", endDate: "today" }],
        dimensions: [{ name: "sessionDefaultChannelGroup" }],
        metrics: [{ name: "totalUsers" }],
        orderBys: [{
          metric: { metricName: "totalUsers" },
          desc: true,
        }],
        limit: 10,
      }),

      // Conversions (30 days)
      analyticsDataClient.runReport({
        property,
        dateRanges: [{ startDate: "30daysAgo", endDate: "today" }],
        dimensions: [{ name: "eventName" }],
        metrics: [{ name: "conversions" }],
        orderBys: [{
          metric: { metricName: "conversions" },
          desc: true,
        }],
        limit: 10,
      }),

      // Realtime active users
      analyticsDataClient.runRealtimeReport({
        property,
        metrics: [{ name: "activeUsers" }],
      }),
    ]);

    const safeNumber = (row, metricIndex = 0) =>
      row && row.metricValues && row.metricValues[metricIndex]
        ? Number(row.metricValues[metricIndex].value || 0)
        : 0;

    const visitors30 =
      visitors30Resp.rows && visitors30Resp.rows.length
        ? safeNumber(visitors30Resp.rows[0])
        : 0;

    const visitors7 =
      visitors7Resp.rows && visitors7Resp.rows.length
        ? safeNumber(visitors7Resp.rows[0])
        : 0;

    const pageViews30 =
      pageViews30Resp.rows && pageViews30Resp.rows.length
        ? safeNumber(pageViews30Resp.rows[0])
        : 0;

    const topPages =
      (topPagesResp.rows || []).map((row) => ({
        title: row.dimensionValues?.[0]?.value || "(not set)",
        views: safeNumber(row, 0),
      }));

    const devices =
      (devicesResp.rows || []).map((row) => ({
        category: row.dimensionValues?.[0]?.value || "(unknown)",
        users: safeNumber(row, 0),
      }));

    const trafficSources =
      (trafficResp.rows || []).map((row) => ({
        source: row.dimensionValues?.[0]?.value || "(other)",
        users: safeNumber(row, 0),
      }));

    const conversionsRows = conversionsResp.rows || [];
    const conversionsTotal = conversionsRows.reduce(
      (sum, row) => sum + safeNumber(row, 0),
      0
    );
    const conversionsByEvent = conversionsRows.map((row) => ({
      eventName: row.dimensionValues?.[0]?.value || "(unnamed)",
      conversions: safeNumber(row, 0),
    }));

    const realtimeActiveUsers =
      realtimeResp.rows && realtimeResp.rows.length
        ? safeNumber(realtimeResp.rows[0])
        : 0;

    res.json({
      visitors30,
      visitors7,
      pageViews30,
      topPages,
      devices,
      trafficSources,
      conversions: {
        total: conversionsTotal,
        byEvent: conversionsByEvent,
      },
      realtimeActiveUsers,
    });
  } catch (err) {
    console.error("GA dashboard fetch FULL:", JSON.stringify(err, null, 2));
    res.status(500).json({ error: "Failed to fetch GA dashboard" });
  }
});

// ✅ Cancel urgent request (client-initiated)
// Copies both liveConnection docs into previousConnections (client + pro),
// then deletes both liveConnection docs.
exports.cancelUrgentRequest = onRequest({ cors: true }, async (req, res) => {
  try {
    // CORS preflight
    res.set("Access-Control-Allow-Origin", "*");
    res.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
    res.set("Access-Control-Allow-Methods", "POST, OPTIONS");
    if (req.method === "OPTIONS") return res.status(204).send("");

    if (req.method !== "POST") {
      return res.status(405).json({ ok: false, error: "method_not_allowed" });
    }

    // 🔐 Verify Firebase ID token
    const authHeader = req.get("Authorization") || req.get("authorization") || "";
    const match = authHeader.match(/^Bearer (.+)$/);
    if (!match) return res.status(401).json({ ok: false, error: "missing_bearer_token" });

    const decoded = await admin.auth().verifyIdToken(match[1], true);
    const callerUid = decoded.uid;

    const { clientId, proId, requestId } = req.body || {};
    if (!clientId || !proId || !requestId) {
      return res.status(400).json({ ok: false, error: "missing_clientId_proId_requestId" });
    }

    // ✅ Only the client can cancel their own request
    if (callerUid !== clientId) {
      return res.status(403).json({ ok: false, error: "forbidden" });
    }

    const clientLiveRef = db.doc(`clients/${clientId}/liveConnection/${requestId}`);
    const proLiveRef    = db.doc(`professionals/${proId}/liveConnection/${requestId}`);

    const [clientSnap, proSnap] = await Promise.all([clientLiveRef.get(), proLiveRef.get()]);

    // If neither exists, nothing to do (idempotent)
    if (!clientSnap.exists && !proSnap.exists) {
      return res.status(200).json({ ok: true, alreadyMissing: true });
    }

    // Optional safety: if the client doc exists, ensure it belongs to this proId
    if (clientSnap.exists) {
      const c = clientSnap.data() || {};
      if (c.proId && c.proId !== proId) {
        return res.status(400).json({ ok: false, error: "proId_mismatch_for_requestId" });
      }
    }

    const endedAt = admin.firestore.FieldValue.serverTimestamp();

    const archiveMeta = {
      endedAt,
      endedReason: "cancelled_by_client",
      endedBy: clientId,
      endedByRole: "client",
      originalPathClient: `clients/${clientId}/liveConnection/${requestId}`,
      originalPathPro: `professionals/${proId}/liveConnection/${requestId}`,
    };

    // ✅ Archive targets
    const clientPrevRef = db.doc(`clients/${clientId}/previousConnections/${requestId}`);
    const proPrevRef    = db.doc(`professionals/${proId}/previousConnections/${requestId}`);

    const batch = db.batch();

    // 1) Archive client copy
    if (clientSnap.exists) {
      batch.set(clientPrevRef, { ...(clientSnap.data() || {}), ...archiveMeta }, { merge: true });
    } else {
      batch.set(
        clientPrevRef,
        { requestId, clientId, proId, ...archiveMeta, missingSource: "clientLiveMissing" },
        { merge: true }
      );
    }

    // 2) Archive pro copy
    if (proSnap.exists) {
      batch.set(proPrevRef, { ...(proSnap.data() || {}), ...archiveMeta }, { merge: true });
    } else {
      batch.set(
        proPrevRef,
        { requestId, clientId, proId, ...archiveMeta, missingSource: "proLiveMissing" },
        { merge: true }
      );
    }

    // 3) Delete both liveConnection docs
    batch.delete(clientLiveRef);
    batch.delete(proLiveRef);

    await batch.commit();

    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error("cancelUrgentRequest error:", e);
    return res.status(500).json({ ok: false, error: e.message || "server_error" });
  }
});


exports.finalizeUrgentConnection = onRequest({ cors: true }, async (req, res) => {
  try {
    res.set("Access-Control-Allow-Origin", "*");
    res.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
    res.set("Access-Control-Allow-Methods", "POST, OPTIONS");
    if (req.method === "OPTIONS") return res.status(204).send("");
    if (req.method !== "POST") return res.status(405).json({ ok:false, error:"method_not_allowed" });

    const authHeader = req.get("Authorization") || req.get("authorization") || "";
    const match = authHeader.match(/^Bearer (.+)$/);
    if (!match) return res.status(401).json({ ok:false, error:"missing_bearer_token" });

    const decoded = await admin.auth().verifyIdToken(match[1], true);
    const callerUid = decoded.uid;

    const { clientId, proId, requestId } = req.body || {};
    if (!clientId || !proId || !requestId) {
      return res.status(400).json({ ok:false, error:"missing_clientId_proId_requestId" });
    }

    // ✅ allow either client or pro to finalize (you can tighten later)
    if (callerUid !== clientId && callerUid !== proId) {
      return res.status(403).json({ ok:false, error:"forbidden" });
    }

    const clientLiveRef = db.doc(`clients/${clientId}/liveConnection/${requestId}`);
    const proLiveRef    = db.doc(`professionals/${proId}/liveConnection/${requestId}`);

    const [clientSnap, proSnap] = await Promise.all([clientLiveRef.get(), proLiveRef.get()]);
    if (!clientSnap.exists && !proSnap.exists) {
      return res.status(200).json({ ok:true, alreadyMissing:true });
    }

    const endedAt = admin.firestore.FieldValue.serverTimestamp();
    const archiveMeta = {
      endedAt,
      endedReason: "arrived",
      endedBy: callerUid,
      endedByRole: callerUid === clientId ? "client" : "pro",
      originalPathClient: `clients/${clientId}/liveConnection/${requestId}`,
      originalPathPro: `professionals/${proId}/liveConnection/${requestId}`,
    };

    const clientPrevRef = db.doc(`clients/${clientId}/previousConnections/${requestId}`);
    const proPrevRef    = db.doc(`professionals/${proId}/previousConnections/${requestId}`);

    const batch = db.batch();

    if (clientSnap.exists) batch.set(clientPrevRef, { ...(clientSnap.data()||{}), ...archiveMeta }, { merge:true });
    else batch.set(clientPrevRef, { requestId, clientId, proId, ...archiveMeta, missingSource:"clientLiveMissing" }, { merge:true });

    if (proSnap.exists) batch.set(proPrevRef, { ...(proSnap.data()||{}), ...archiveMeta }, { merge:true });
    else batch.set(proPrevRef, { requestId, clientId, proId, ...archiveMeta, missingSource:"proLiveMissing" }, { merge:true });

    batch.delete(clientLiveRef);
    batch.delete(proLiveRef);

    await batch.commit();
    return res.status(200).json({ ok:true });
  } catch (e) {
    console.error("finalizeUrgentConnection error:", e);
    return res.status(500).json({ ok:false, error: e.message || "server_error" });
  }
});


// ✅ initClientDoc — canonical clients/{uid} bootstrap
// Writes your NEW schema:
//
// clients/{uid} {
//   identity: { uid, clientId, role, phoneNumber, email, emailHash, firstName, lastName, gender, photo{...} },
//   onboarding: { startedAt, completedAt, steps:{ phone, name, email, legal, payment, photo, profile, allGoodSeen } },
//   legal: { tos{...}, privacy{...}, smsConsent },
//   wallet: { preferredMethodKey, country, currency, methods:[...] },
//   meta: { createdAt, updatedAt, signupStatus }
// }
//
// ✅ If doc already exists: lightly migrates legacy fields into this schema without overwriting real values.

exports.initClientDoc = onCall({ region: "us-central1" }, async (request) => {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "Must be signed in.");

  const uid = request.auth.uid;
  const data = request.data || {};

  const tokenPhone = String(request.auth.token?.phone_number || "").trim();
  const phoneNumber = tokenPhone || String(data.phoneNumber || "").trim();

  const smsConsent = Boolean(data.smsConsent ?? true);

  const now = admin.firestore.FieldValue.serverTimestamp();

  const year = new Date().getFullYear();
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  const newClientId = `CL-${year}-${rand}`;

  const country = "US";
  const currency = "USD";

  const ref = db.collection("clients").doc(uid);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const prev = snap.exists ? (snap.data() || {}) : {};

    // Legacy values (from older schemas)
    const legacyClientId = String(prev.clientID || prev.clientId || prev.identity?.clientId || "").trim();
    const legacyPhone = String(prev.phoneNumber || prev.identity?.phoneNumber || "").trim();

    if (!snap.exists) {
      tx.create(ref, {
        identity: {
          uid,
          clientId: newClientId,
          role: "client",
          phoneNumber: phoneNumber || "",

          email: null,
          emailHash: null,
          firstName: null,
          lastName: null,
          gender: "prefer_not",

          photo: {
            url: null,
            path: null,
            source: null,
            updatedAt: null,
          },
        },

        onboarding: {
          startedAt: now,
          completedAt: null,
          steps: {
            phone: true, // ✅ phone verified before initClientDoc finishes
            name: false,
            email: false,
            legal: false,
            payment: false,
            photo: false,
            profile: false,
            allGoodSeen: false,
          },
        },

        legal: {
          tos: { docId: null, version: null, acceptedAt: null },
          privacy: { docId: null, version: null, acceptedAt: null },
          smsConsent,
        },

        wallet: {
          preferredMethodKey: null,
          country,
          currency,
          methods: getDefaultPaymentMethods({ country, currency }),
        },

        meta: {
          createdAt: now,
          updatedAt: now,
          signupStatus: "phone_verified",
        },
      });

      return;
    }

    // ----- Exists: ensure structure + migrate lightly -----
    const identityPrev = prev.identity && typeof prev.identity === "object" ? prev.identity : {};
    const onboardingPrev = prev.onboarding && typeof prev.onboarding === "object" ? prev.onboarding : {};
    const stepsPrev = onboardingPrev.steps && typeof onboardingPrev.steps === "object" ? onboardingPrev.steps : {};

    const legalPrev = prev.legal && typeof prev.legal === "object" ? prev.legal : {};
    const walletPrev = prev.wallet && typeof prev.wallet === "object" ? prev.wallet : {};
    const metaPrev = prev.meta && typeof prev.meta === "object" ? prev.meta : {};

    // Accept older "payments" container if it exists
    const paymentsPrev = prev.payments && typeof prev.payments === "object" ? prev.payments : {};

    // Identity merge (prefer existing values, fall back to legacy, then new)
    const mergedIdentity = {
      uid,
      clientId: String(identityPrev.clientId || legacyClientId || newClientId).trim(),
      role: String(identityPrev.role || prev.role || "client"),
      phoneNumber: String(identityPrev.phoneNumber || legacyPhone || phoneNumber || "").trim(),

      email: identityPrev.email ?? prev.email ?? null,
      emailHash: identityPrev.emailHash ?? prev.emailHash ?? null,
      firstName: identityPrev.firstName ?? prev.firstName ?? null,
      lastName: identityPrev.lastName ?? prev.lastName ?? null,
      gender: identityPrev.gender ?? prev.gender ?? "prefer_not",

      photo:
        (identityPrev.photo && typeof identityPrev.photo === "object")
          ? identityPrev.photo
          : {
              url: prev.profilePic || null,
              path: prev.profilePicPath || null,
              source: prev.profilePicSource || null,
              updatedAt: null,
            },
    };

    // Onboarding merge (new schema w/ steps.phone + steps.allGoodSeen)
    const mergedOnboarding = {
      startedAt: onboardingPrev.startedAt || now,
      completedAt: onboardingPrev.completedAt || null,
      steps: {
        phone: stepsPrev.phone === true || true, // if they got here, phone is verified
        name: !!stepsPrev.name,
        email: !!stepsPrev.email,
        legal: !!stepsPrev.legal,
        payment: !!stepsPrev.payment,
        photo: !!stepsPrev.photo,
        profile: !!stepsPrev.profile,
        allGoodSeen: !!stepsPrev.allGoodSeen,
      },
    };

    // Legal merge (no "source" in your new schema)
    const mergedLegal = {
      tos: legalPrev.tos || prev.legal?.tos || { docId: null, version: null, acceptedAt: null },
      privacy: legalPrev.privacy || prev.legal?.privacy || { docId: null, version: null, acceptedAt: null },
      smsConsent:
        (legalPrev.smsConsent !== undefined)
          ? !!legalPrev.smsConsent
          : (prev.legal?.smsConsent !== undefined)
          ? !!prev.legal.smsConsent
          : (prev.legal?.sms?.consent ?? smsConsent),
    };

    // Wallet merge (prefer wallet; else migrate from old payments)
    const preferredFromOld =
      walletPrev.preferredMethodKey ??
      paymentsPrev.preferredMethod ??
      prev.preferredPaymentMethod ??
      prev.preferredMethodKey ??
      null;

    const methodsFromOld =
      (Array.isArray(walletPrev.methods) && walletPrev.methods.length)
        ? walletPrev.methods
        : (Array.isArray(paymentsPrev.methods) && paymentsPrev.methods.length)
        ? paymentsPrev.methods
        : getDefaultPaymentMethods({ country, currency });

    const mergedWallet = {
      preferredMethodKey: preferredFromOld,
      country: walletPrev.country || paymentsPrev.country || country,
      currency: walletPrev.currency || paymentsPrev.currency || currency,
      methods: methodsFromOld,
    };

    const mergedMeta = {
      createdAt: metaPrev.createdAt || prev.createdAt || now,
      updatedAt: now,
      signupStatus: String(metaPrev.signupStatus || prev.signupStatus || "phone_verified"),
    };

    tx.set(
      ref,
      {
        identity: mergedIdentity,
        onboarding: mergedOnboarding,
        legal: mergedLegal,
        wallet: mergedWallet,
        meta: mergedMeta,

        // optional: keep this for a while if older code still reads it
        // payments: admin.firestore.FieldValue.delete(),
      },
      { merge: true }
    );
  });

  return { ok: true, uid };
});





exports.saveClientName = onCall({ region: "us-central1" }, async (request) => {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "Must be signed in.");

  const uid = request.auth.uid;
  const data = request.data || {};

  const firstName = String(data.firstName || "").trim();
  const lastName  = String(data.lastName  || "").trim();

  if (!firstName || !lastName) {
    throw new HttpsError("invalid-argument", "firstName and lastName are required.");
  }

  const now = admin.firestore.FieldValue.serverTimestamp();
  const ref = db.collection("clients").doc(uid);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError("failed-precondition", "Client doc not initialized.");

    const prev = snap.data() || {};
    const onboardingPrev = (prev.onboarding && typeof prev.onboarding === "object") ? prev.onboarding : {};
    const stepsPrev = (onboardingPrev.steps && typeof onboardingPrev.steps === "object") ? onboardingPrev.steps : {};

    tx.set(ref, {
      identity: {
        ...(prev.identity || {}),
        firstName,
        lastName,
      },
      onboarding: {
        ...onboardingPrev,
        steps: { ...stepsPrev, name: true },
      },
      meta: {
        ...(prev.meta || {}),
        updatedAt: now,
        signupStatus: "name_captured",
      },
    }, { merge: true });
  });

  return { ok: true };
});


// ✅ saveClientEmail — writes into clients/{uid}.identity + onboarding.steps.email
// ✅ maintains emailIndex/{emailHash} uniqueness index
// ✅ releases old index if user changes email later

exports.saveClientEmail = onCall({ region: "us-central1" }, async (request) => {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "Must be signed in.");

  const uid = request.auth.uid;
  const data = request.data || {};

  const email = normalizeEmail(data.email);
  const isValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  if (!isValid) throw new HttpsError("invalid-argument", "Enter a valid email.");

  const now = admin.firestore.FieldValue.serverTimestamp();
  const h = emailHash(email);

  const clientRef = db.collection("clients").doc(uid);
  const indexRef = db.collection("emailIndex").doc(h);

  await db.runTransaction(async (tx) => {
    // IMPORTANT: in a transaction, do tx.get sequentially (not Promise.all)
    const clientSnap = await tx.get(clientRef);
    const indexSnap = await tx.get(indexRef);

    if (!clientSnap.exists) throw new HttpsError("failed-precondition", "Client doc not initialized.");

    // If someone else owns this email hash -> block
    if (indexSnap.exists) {
      const ownerUid = indexSnap.data()?.uid;
      if (ownerUid && ownerUid !== uid) {
        throw new HttpsError("already-exists", "That email is already in use.");
      }
    }

    const prev = clientSnap.data() || {};
    const prevIdentity = prev.identity && typeof prev.identity === "object" ? prev.identity : {};

    // release old hash if changed
    const prevHash = String(prevIdentity.emailHash || prev.emailHash || "").trim();
    if (prevHash && prevHash !== h) {
      const prevIndexRef = db.collection("emailIndex").doc(prevHash);
      const prevIndexSnap = await tx.get(prevIndexRef);
      if (prevIndexSnap.exists && prevIndexSnap.data()?.uid === uid) {
        tx.delete(prevIndexRef);
      }
    }

    // claim/update index
    tx.set(
      indexRef,
      {
        uid,
        email,
        updatedAt: now,
      },
      { merge: true }
    );

    const onboardingPrev = prev.onboarding && typeof prev.onboarding === "object" ? prev.onboarding : {};
    const stepsPrev = onboardingPrev.steps && typeof onboardingPrev.steps === "object" ? onboardingPrev.steps : {};

    tx.set(
      clientRef,
      {
        identity: {
          ...prevIdentity,
          email,
          emailHash: h,
        },
        onboarding: {
          ...onboardingPrev,
          steps: { ...stepsPrev, email: true },
        },
        meta: {
          ...(prev.meta || {}),
          updatedAt: now,
          signupStatus: "email_captured",
        },
      },
      { merge: true }
    );
  });

  return { ok: true, email };
});



// ✅ saveClientPolicies — matches your NEW slim schema
// Writes:
// - clients/{uid}.legal.tos / legal.privacy / legal.smsConsent   (NO legal.source)
// - clients/{uid}.onboarding.steps.legal = true
// - meta.updatedAt + meta.signupStatus

exports.saveClientPolicies = onCall({ region: "us-central1" }, async (request) => {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "Must be signed in.");

  const uid = request.auth.uid;
  const data = request.data || {};

  const acknowledged =
    data.acknowledged === true ||
    (data.acceptedTos === true && data.acceptedPrivacy === true);

  const tosReviewed = data.tosReviewed === true || data.acceptedTos === true;
  const privacyReviewed = data.privacyReviewed === true || data.acceptedPrivacy === true;

  if (!acknowledged || !tosReviewed || !privacyReviewed) {
    throw new HttpsError("invalid-argument", "Must acknowledge Terms & Privacy.");
  }

  const now = admin.firestore.FieldValue.serverTimestamp();
  const nowISO = new Date().toISOString();

  const tosDocId = String(data.tosDocId || "client_terms_of_service");
  const privacyDocId = String(data.privacyDocId || "client_privacy_policy");
  const tosVersion = data.tosVersion ?? null;
  const privacyVersion = data.privacyVersion ?? null;

  const smsConsent = Boolean(data.smsConsent ?? true);

  const ref = db.collection("clients").doc(uid);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError("failed-precondition", "Client doc not initialized.");

    const prev = snap.data() || {};
    const onboardingPrev = prev.onboarding && typeof prev.onboarding === "object" ? prev.onboarding : {};
    const stepsPrev =
      onboardingPrev.steps && typeof onboardingPrev.steps === "object" ? onboardingPrev.steps : {};

    tx.set(
      ref,
      {
        legal: {
          tos: { docId: tosDocId, version: tosVersion, acceptedAt: nowISO },
          privacy: { docId: privacyDocId, version: privacyVersion, acceptedAt: nowISO },
          smsConsent,
        },
        onboarding: {
          ...onboardingPrev,
          steps: { ...stepsPrev, legal: true },
        },
        meta: {
          ...(prev.meta || {}),
          updatedAt: now,
          signupStatus: "policies_accepted",
        },
      },
      { merge: true }
    );
  });

  return { ok: true };
});


// ✅ FULL REPLACEMENT
// exports.saveClientPaymentMethod
// - Keeps your existing schema + allowlist sanitizer
// - Adds server-side Stripe enrichment for CARD (last4/brand/exp) using stripePaymentMethodId
// - IMPORTANT: Stripe call happens OUTSIDE the Firestore transaction

// ✅ saveClientPaymentMethod — writes to clients/{uid}.wallet (NOT payments)
// Wallet schema:
// wallet: { preferredMethodKey, country, currency, methods:[ {methodKey, displayLabel, supported, selectedAt, enabled, status, setup?} ] }
//
// Status meanings:
// - "new"                  = never selected
// - "selected_pending_setup" = selected but not usable yet
// - "ready"                = usable right now

exports.saveClientPaymentMethod = onCall(
  { region: "us-central1", secrets: [STRIPE_SECRET_KEY] },
  async (request) => {
    if (!request.auth?.uid) throw new HttpsError("unauthenticated", "Must be signed in.");

    const uid = request.auth.uid;
    const data = request.data || {};

    const allowed = ["card", "apple_pay", "cash_app", "venmo", "paypal", "crypto"];
    const methodKey = String(data.methodKey || data.method || "").trim();

    if (!allowed.includes(methodKey)) {
      throw new HttpsError("invalid-argument", "Invalid payment method.");
    }

    const now = admin.firestore.FieldValue.serverTimestamp();
    const nowISO = new Date().toISOString();

    const country = String(data.country || "US").trim() || "US";
    const currency = String(data.currency || "USD").trim() || "USD";
    const source = String(data.source || "signup").slice(0, 50);

    const incomingSetup = data.setup && typeof data.setup === "object" ? data.setup : null;

    // Keep setup compact: only store provider facts you actually need later
    const setupAllowlist = {
      card: ["stripeCustomerId", "stripePaymentMethodId", "stripeSetupIntentId"],
      apple_pay: ["stripeCustomerId", "stripePaymentMethodId", "stripeSetupIntentId", "applePayEligible"],
      cash_app: ["cashAppCashtag", "providerAccountId", "providerPayerId"],
      venmo: ["venmoHandle", "providerAccountId", "providerPayerId"],
      paypal: ["paypalEmail", "providerAccountId", "providerPayerId"],
      crypto: ["cryptoWalletAddress", "cryptoNetwork", "cryptoPreferredAsset"],
    };

    function sanitizeSetup(method, setupObj) {
      if (!setupObj || typeof setupObj !== "object") return null;

      const out = {};
      for (const k of setupAllowlist[method] || []) {
        if (Object.prototype.hasOwnProperty.call(setupObj, k)) out[k] = setupObj[k];
      }

      if (method === "cash_app" && out.cashAppCashtag != null) {
        let tag = String(out.cashAppCashtag).trim();
        if (tag && !tag.startsWith("$")) tag = "$" + tag;
        tag = "$" + tag.slice(1).replace(/[^\w]/g, "").slice(0, 20);
        out.cashAppCashtag = tag.length >= 2 ? tag : null;
      }

      if (method === "venmo" && out.venmoHandle != null) {
        let h = String(out.venmoHandle).trim();
        if (h && !h.startsWith("@")) h = "@" + h;
        h = "@" + h.slice(1).replace(/[^\w]/g, "").slice(0, 20);
        out.venmoHandle = h.length >= 2 ? h : null;
      }

      if (method === "paypal" && out.paypalEmail != null) {
        const e = String(out.paypalEmail).trim().toLowerCase();
        out.paypalEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
      }

      if (method === "crypto") {
        if (out.cryptoWalletAddress != null) {
          const a = String(out.cryptoWalletAddress).trim();
          out.cryptoWalletAddress = a.length >= 10 ? a : null;
        }
        if (out.cryptoNetwork != null) out.cryptoNetwork = String(out.cryptoNetwork).trim() || null;
        if (out.cryptoPreferredAsset != null) out.cryptoPreferredAsset = String(out.cryptoPreferredAsset).trim() || null;
      }

      return out;
    }

    const sanitizedSetup = sanitizeSetup(methodKey, incomingSetup);

    // Stripe card display enrichment (optional but nice)
    let stripeCardDisplay = null;
    if (methodKey === "card" && sanitizedSetup?.stripePaymentMethodId) {
      try {
        const stripe = getStripe();
        const pm = await stripe.paymentMethods.retrieve(sanitizedSetup.stripePaymentMethodId);
        stripeCardDisplay = {
          cardLast4: pm?.card?.last4 ?? null,
          cardBrand: pm?.card?.brand ?? null,
          expMonth: pm?.card?.exp_month ?? null,
          expYear: pm?.card?.exp_year ?? null,
        };
      } catch (e) {
        console.warn("[saveClientPaymentMethod] retrieve PM failed:", e?.message || e);
      }
    }

    // Determine readiness (enabled means usable)
    const isReady = (() => {
      if (!sanitizedSetup) return false;
      if (methodKey === "card") {
        return !!(sanitizedSetup.stripeCustomerId && sanitizedSetup.stripePaymentMethodId);
      }
      // non-card: for now, any non-null setup means "ready"
      return true;
    })();

    function defaultLabel(k) {
      if (k === "card") return "Card";
      if (k === "apple_pay") return "Apple Pay";
      if (k === "cash_app") return "Cash App";
      if (k === "venmo") return "Venmo";
      if (k === "paypal") return "PayPal";
      return "Crypto";
    }

    const ref = db.collection("clients").doc(uid);

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new HttpsError("failed-precondition", "Client doc not initialized.");

      const prev = snap.data() || {};

      const onboardingPrev = prev.onboarding && typeof prev.onboarding === "object" ? prev.onboarding : {};
      const stepsPrev = onboardingPrev.steps && typeof onboardingPrev.steps === "object" ? onboardingPrev.steps : {};

      // ✅ wallet (new canonical)
      const walletPrev = prev.wallet && typeof prev.wallet === "object" ? prev.wallet : {};
      const methodsPrev =
        Array.isArray(walletPrev.methods) && walletPrev.methods.length
          ? walletPrev.methods
          : getDefaultPaymentMethods({ country, currency });

      // ✅ Update wallet.methods (upsert existing + keep unknown keys safe)
      const nextMethods = upsertMethods(methodsPrev, (k, ex) => {
        const base = {
          methodKey: k,
          displayLabel: ex?.displayLabel || defaultLabel(k),
          supported: ex?.supported !== false,
          selectedAt: ex?.selectedAt || null,
          enabled: ex?.enabled === true,
          status: ex?.status || "new",
          setup: ex?.setup ?? null,
        };

        // leave others alone
        if (k !== methodKey) return base;

        // selected method
        base.selectedAt = nowISO;

        // setup (sanitized)
        let setupOut = sanitizedSetup ? { ...sanitizedSetup } : null;
        if (k === "card" && setupOut && stripeCardDisplay) Object.assign(setupOut, stripeCardDisplay);

        // Optional: keep a tiny trace of source without bloating wallet root
        // (comment out if you want ZERO source anywhere)
        if (setupOut && source) setupOut._source = source;

        base.setup = setupOut;
        base.status = isReady ? "ready" : "selected_pending_setup";
        base.enabled = isReady;

        return base;
      });

      tx.set(
        ref,
        {
          wallet: {
            preferredMethodKey: methodKey,
            country: walletPrev.country || country,
            currency: walletPrev.currency || currency,
            methods: nextMethods,
          },
          onboarding: {
            ...onboardingPrev,
            steps: { ...stepsPrev, payment: true },
          },
          meta: {
            ...(prev.meta || {}),
            updatedAt: now,
            signupStatus: isReady ? "payment_ready" : "payment_method_selected",
          },
        },
        { merge: true }
      );
    });

    return { ok: true, methodKey, ready: isReady };
  }
);




// ✅ saveClientProfilePic — updated for your NEW slim schema
// Writes:
// - clients/{uid}.identity.photo = { url, path, source, updatedAt }  (keeps source inside photo only)
// - onboarding.steps.photo = true
// - meta.updatedAt + meta.signupStatus

exports.saveClientProfilePic = onCall({ region: "us-central1" }, async (request) => {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "Sign in required.");

  const uid = request.auth.uid;
  const data = request.data || {};

  const url = String(data.profilePic || data.url || "").trim();
  const path = String(data.profilePicPath || data.path || "").trim();
  const source = String(data.source || "signup").slice(0, 40);

  if (!url || !path) throw new HttpsError("invalid-argument", "Missing url/path.");
  if (!url.startsWith("https://")) throw new HttpsError("invalid-argument", "Invalid photo URL.");

  // ✅ tighten this to your real storage path convention
  // If your Storage path is "clients/{uid}/profile.jpg" then this is correct.
  if (!path.startsWith(`clients/${uid}/`)) {
    throw new HttpsError("permission-denied", "Invalid photo path.");
  }

  const now = admin.firestore.FieldValue.serverTimestamp();
  const nowISO = new Date().toISOString();
  const ref = db.collection("clients").doc(uid);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError("failed-precondition", "Client doc not initialized.");

    const prev = snap.data() || {};
    const onboardingPrev = prev.onboarding && typeof prev.onboarding === "object" ? prev.onboarding : {};
    const stepsPrev =
      onboardingPrev.steps && typeof onboardingPrev.steps === "object" ? onboardingPrev.steps : {};

    const identityPrev = prev.identity && typeof prev.identity === "object" ? prev.identity : {};
    const photoPrev = identityPrev.photo && typeof identityPrev.photo === "object" ? identityPrev.photo : {};

    tx.set(
      ref,
      {
        identity: {
          ...identityPrev,
          photo: {
            ...photoPrev, // keeps any future photo fields you add
            url,
            path,
            source,
            updatedAt: nowISO,
          },
        },
        onboarding: {
          ...onboardingPrev,
          steps: { ...stepsPrev, photo: true },
        },
        meta: {
          ...(prev.meta || {}),
          updatedAt: now,
          signupStatus: "photo_saved",
        },
      },
      { merge: true }
    );
  });

  return { ok: true, url, path };
});




// ✅ Set default client profile picture (server-side copy, no CORS)
// - Copies: defaults/profilePic/default.png  ->  clients/{uid}/profilePic/default.png
// - Ensures download token so it becomes a real HTTPS URL
// - Writes: clients/{uid}.profilePic + profilePicPath + timestamps
// - If profilePic already exists, returns existing values (no overwrite)

// ✅ setDefaultClientProfilePic — updated for your NEW slim schema
// Behavior:
// - If clients/{uid}.identity.photo already has a valid https url + clients/{uid}/ path → reuse it
// - Else copy defaults/profilePic/default.png → clients/{uid}/profilePic/default.png
// - Generate download token URL
// - Save identity.photo + onboarding.steps.photo=true + meta.updatedAt + meta.signupStatus
//
// Assumes:
// - Default image exists at Storage path: defaults/profilePic/default.png
// - You want to store download token in file metadata (Firebase Storage download URL pattern)

exports.setDefaultClientProfilePic = onCall({ region: "us-central1" }, async (request) => {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "Sign in required.");

  const uid = request.auth.uid;
  const data = request.data || {};
  const source = String(data.source || "signup_addphoto_skipped").slice(0, 40);

  const bucket = admin.storage().bucket();
  const defaultPath = "defaults/profilePic/default.png";
  const destPath = `clients/${uid}/profilePic/default.png`;

  try {
    const docRef = db.collection("clients").doc(uid);

    // ✅ If already set, return existing
    const snap = await docRef.get();
    if (snap.exists) {
      const existing = snap.data() || {};
      const existingUrl = String(existing.identity?.photo?.url || "").trim();
      const existingPath = String(existing.identity?.photo?.path || "").trim();

      if (existingUrl.startsWith("https://") && existingPath.startsWith(`clients/${uid}/`)) {
        return { ok: true, url: existingUrl, path: existingPath, reused: true };
      }
    }

    // ✅ Ensure default exists
    const defaultFile = bucket.file(defaultPath);
    const [exists] = await defaultFile.exists();
    if (!exists) throw new HttpsError("failed-precondition", "Default profile image missing in Storage.");

    // ✅ Copy into user's folder (idempotent-ish: overwrites if exists)
    const destFile = bucket.file(destPath);
    await defaultFile.copy(destFile);

    // ✅ Create a download token + set metadata
    const token = admin.firestore().collection("_tmp").doc().id;
    await destFile.setMetadata({
      contentType: "image/png",
      cacheControl: "public,max-age=86400",
      metadata: { firebaseStorageDownloadTokens: token },
    });

    const encoded = encodeURIComponent(destPath);
    const url = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encoded}?alt=media&token=${token}`;

    const now = admin.firestore.FieldValue.serverTimestamp();
    const nowISO = new Date().toISOString();

    // ✅ Save into Firestore (new schema)
    await db.runTransaction(async (tx) => {
      const s = await tx.get(docRef);
      if (!s.exists) throw new HttpsError("failed-precondition", "Client doc not initialized.");

      const prev = s.data() || {};
      const identityPrev = prev.identity && typeof prev.identity === "object" ? prev.identity : {};
      const onboardingPrev = prev.onboarding && typeof prev.onboarding === "object" ? prev.onboarding : {};
      const stepsPrev =
        onboardingPrev.steps && typeof onboardingPrev.steps === "object" ? onboardingPrev.steps : {};

      tx.set(
        docRef,
        {
          identity: {
            ...identityPrev,
            photo: { url, path: destPath, source, updatedAt: nowISO },
          },
          onboarding: {
            ...onboardingPrev,
            steps: { ...stepsPrev, photo: true },
          },
          meta: {
            ...(prev.meta || {}),
            updatedAt: now,
            signupStatus: "photo_saved",
          },
        },
        { merge: true }
      );
    });

    return { ok: true, url, path: destPath, reused: false };
  } catch (err) {
    console.error("setDefaultClientProfilePic error:", err);
    if (err instanceof HttpsError) throw err;
    throw new HttpsError("internal", "Failed to set default profile picture.");
  }
});





// ✅ Save Client Profile (first/last + gender) from profilecheckSheet
// Replaces: saveClientGender + saveClientProfile
// ✅ saveClientProfile — NEW schema
exports.saveClientProfile = onCall({ region: "us-central1" }, async (request) => {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "Sign in required.");

  const uid = request.auth.uid;
  const data = request.data || {};

  const firstName = String(data.firstName || "").trim();
  const lastName = String(data.lastName || "").trim();

  const rawGender = String(data.gender || "prefer_not").trim().toLowerCase();
  const allowed = new Set(["male", "female", "non_binary", "prefer_not"]);
  const gender = allowed.has(rawGender) ? rawGender : "prefer_not";

  if (!firstName || !lastName) {
    throw new HttpsError("invalid-argument", "firstName and lastName are required.");
  }

  const now = admin.firestore.FieldValue.serverTimestamp();
  const ref = db.doc(`clients/${uid}`);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError("failed-precondition", "Client doc not initialized.");

    const prev = snap.data() || {};
    const identityPrev = prev.identity && typeof prev.identity === "object" ? prev.identity : {};
    const onboardingPrev = prev.onboarding && typeof prev.onboarding === "object" ? prev.onboarding : {};
    const stepsPrev =
      onboardingPrev.steps && typeof onboardingPrev.steps === "object" ? onboardingPrev.steps : {};

    tx.set(
      ref,
      {
        identity: {
          ...identityPrev,
          firstName,
          lastName,
          gender,
        },
        onboarding: {
          ...onboardingPrev,
          steps: { ...stepsPrev, profile: true, name: true }, // ✅ profile implies name completed
        },
        meta: {
          ...(prev.meta || {}),
          updatedAt: now,
          signupStatus: "profile_saved",
        },
      },
      { merge: true }
    );
  });

  return { ok: true, firstName, lastName, gender };
});


// ✅ finalizeClientOnboarding — NEW schema (wallet + steps.allGoodSeen)
exports.finalizeClientOnboarding = onCall({ region: "us-central1" }, async (request) => {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "Sign in required.");

  const uid = request.auth.uid;
  const now = admin.firestore.FieldValue.serverTimestamp();

  const ref = db.doc(`clients/${uid}`);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError("failed-precondition", "Client doc not initialized.");

  const d = snap.data() || {};

  const identity = d.identity && typeof d.identity === "object" ? d.identity : {};
  const onboardingPrev = d.onboarding && typeof d.onboarding === "object" ? d.onboarding : {};
  const stepsPrev =
    onboardingPrev.steps && typeof onboardingPrev.steps === "object" ? onboardingPrev.steps : {};
  const legal = d.legal && typeof d.legal === "object" ? d.legal : {};
  const wallet = d.wallet && typeof d.wallet === "object" ? d.wallet : {};
  const methods = Array.isArray(wallet.methods) ? wallet.methods : [];

  const str = (v) => String(v ?? "").trim();

  const firstName = str(identity.firstName);
  const lastName = str(identity.lastName);
  const email = str(identity.email).toLowerCase();

  // ✅ policies
  const tosOk = !!str(legal?.tos?.acceptedAt);
  const privacyOk = !!str(legal?.privacy?.acceptedAt);
  const hasPolicies = tosOk && privacyOk;

  // ✅ wallet readiness
  const preferredKey = str(wallet.preferredMethodKey);
  const chosen = methods.find((m) => String(m?.methodKey || "") === preferredKey) || null;
  const walletReady = !!(preferredKey && chosen && (chosen.status === "ready" || chosen.enabled === true));

  // ✅ photo readiness
  const photo = identity.photo || {};
  const photoUrl = str(photo.url);
  const photoPath = str(photo.path);
  const photoReady =
    photoUrl.startsWith("https://") &&
    (photoPath.startsWith(`clients/${uid}/`) || photoPath.startsWith(`clients/${uid}/profilePic/`));

  // ✅ profile readiness (gender at least)
  const gender = str(identity.gender || "prefer_not");
  const profileReady = !!gender;

  // ✅ phone verified step should already be true (but we won't hard-require it)
  const missing = [];
  if (!firstName || !lastName) missing.push("name");
  if (!email) missing.push("email");
  if (!hasPolicies) missing.push("legal");
  if (!walletReady) missing.push("payment");
  if (!photoReady) missing.push("photo");
  if (!profileReady) missing.push("profile");

  if (missing.length) {
    throw new HttpsError(
      "failed-precondition",
      `Onboarding incomplete: missing ${missing.join(", ")}`,
      { missing }
    );
  }

  await ref.set(
    {
      onboarding: {
        ...onboardingPrev,
        completedAt: onboardingPrev.completedAt || now,
        steps: {
          ...stepsPrev,
          // keep phone true if already true
          phone: stepsPrev.phone === true ? true : stepsPrev.phone,
          name: true,
          email: true,
          legal: true,
          payment: true,
          photo: true,
          profile: true,
          allGoodSeen: true,
        },
      },
      meta: {
        ...(d.meta || {}),
        updatedAt: now,
        signupStatus: "ready",
      },
    },
    { merge: true }
  );

  return { ok: true };
});




// ✅ Callable Function — no CORS, use httpsCallable from the client
exports.stripeSetupIntentRequest = onCall(
  { region: "us-central1", secrets: [STRIPE_SECRET_KEY] },
  async (request) => {
    if (!request.auth?.uid) {
      throw new HttpsError("unauthenticated", "Sign in required.");
    }

    const uid = request.auth.uid;
    const data = request.data || {};

    const country = String(data.country || "US").trim() || "US";
    const currency = String(data.currency || "USD").trim() || "USD";

    const stripe = getStripe();
    const now = admin.firestore.FieldValue.serverTimestamp();

    const ref = db.collection("clients").doc(uid);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new HttpsError("failed-precondition", "Client doc not initialized.");
    }

    const doc = snap.data() || {};
    const identity = (doc.identity && typeof doc.identity === "object") ? doc.identity : {};
    const walletPrev = (doc.wallet && typeof doc.wallet === "object") ? doc.wallet : {};
    const methodsPrev = Array.isArray(walletPrev.methods)
      ? walletPrev.methods
      : getDefaultPaymentMethods({ country, currency });

    const email = String(identity.email || "").trim().toLowerCase() || undefined;

    const fullName = (() => {
      const fn = String(identity.firstName || "").trim();
      const ln = String(identity.lastName || "").trim();
      const name = `${fn} ${ln}`.trim();
      return name || undefined;
    })();

    // Try to locate existing stripeCustomerId inside wallet card setup
    const cardPrev = methodsPrev.find((m) => String(m?.methodKey || "") === "card") || null;
    let customerId = String(cardPrev?.setup?.stripeCustomerId || "").trim() || null;

    // Create customer if needed
    if (!customerId) {
      const customer = await stripe.customers.create({
        metadata: { uid, collection: "clients" },
        email,
        name: fullName,
      });
      customerId = customer.id;

      // Persist customerId into wallet.card.setup (transaction = safe)
      await db.runTransaction(async (tx) => {
        const s = await tx.get(ref);
        if (!s.exists) throw new HttpsError("failed-precondition", "Client doc not initialized.");

        const d = s.data() || {};
        const wallet = (d.wallet && typeof d.wallet === "object") ? d.wallet : {};
        const methods =
          Array.isArray(wallet.methods) && wallet.methods.length
            ? wallet.methods
            : getDefaultPaymentMethods({ country, currency });

        const nextMethods = upsertMethods(methods, (k, ex) => {
          const base = {
            methodKey: k,
            displayLabel: ex?.displayLabel || (k === "card" ? "Card" :
              k === "apple_pay" ? "Apple Pay" :
              k === "cash_app" ? "Cash App" :
              k === "venmo" ? "Venmo" :
              k === "paypal" ? "PayPal" : "Crypto"),
            supported: ex?.supported !== false,
            selectedAt: ex?.selectedAt || null,
            enabled: ex?.enabled === true,
            status: ex?.status || "new",
            setup: ex?.setup ?? null,
          };

          if (k !== "card") return base;

          base.setup = {
            ...(ex?.setup || {}),
            stripeCustomerId: customerId,
          };

          return base;
        });

        tx.set(
          ref,
          {
            wallet: {
              ...wallet,
              country: wallet.country || country,
              currency: wallet.currency || currency,
              methods: nextMethods,
            },
            meta: {
              ...(d.meta || {}),
              updatedAt: now,
            },
          },
          { merge: true }
        );
      });
    }

    // Create SetupIntent
    const setupIntent = await stripe.setupIntents.create({
      customer: customerId,
      usage: "off_session",
      automatic_payment_methods: { enabled: true },
      metadata: { uid, collection: "clients" },
    });

    return {
      ok: true,

      // ✅ return both so your existing cardSetup.js keeps working
      client_secret: setupIntent.client_secret,
      clientSecret: setupIntent.client_secret,

      customerId,
      setupIntentId: setupIntent.id,
    };
  }
);


exports.stripeSetDefaultPaymentMethod = onCall(
  { region: "us-central1", secrets: [STRIPE_SECRET_KEY] },
  async (request) => {
    if (!request.auth?.uid) {
      throw new HttpsError("unauthenticated", "Sign in required.");
    }

    const uid = request.auth.uid;
    const data = request.data || {};

    const setupIntentId = String(data.setupIntentId || "").trim();
    if (!setupIntentId) {
      throw new HttpsError("invalid-argument", "setupIntentId required.");
    }

    // optional, but keeps this function reusable
    const methodKey = String(data.methodKey || "card").trim();
    if (methodKey !== "card") {
      throw new HttpsError("invalid-argument", "This endpoint is for card only.");
    }

    const country = String(data.country || "US").trim() || "US";
    const currency = String(data.currency || "USD").trim() || "USD";
    const source = String(data.source || "signup_card_setup").slice(0, 50);

    const now = admin.firestore.FieldValue.serverTimestamp();
    const nowISO = new Date().toISOString();

    const ref = db.collection("clients").doc(uid);

    // 1) Load client + get stripeCustomerId from wallet.methods[].setup
    const snap = await ref.get();
    if (!snap.exists) {
      throw new HttpsError("failed-precondition", "Client doc not initialized.");
    }

    const prev = snap.data() || {};
    const walletPrev = (prev.wallet && typeof prev.wallet === "object") ? prev.wallet : {};
    const methodsPrev = Array.isArray(walletPrev.methods)
      ? walletPrev.methods
      : getDefaultPaymentMethods({ country, currency });

    // Try to find customerId in existing wallet card setup
    let customerId = null;
    const existingCard = methodsPrev.find((m) => String(m?.methodKey || "") === "card") || null;

    if (existingCard?.setup?.stripeCustomerId) {
      customerId = String(existingCard.setup.stripeCustomerId).trim() || null;
    }

    if (!customerId) {
      // Also scan any method setups for stripeCustomerId just in case
      for (const m of methodsPrev) {
        const cid = String(m?.setup?.stripeCustomerId || "").trim();
        if (cid) { customerId = cid; break; }
      }
    }

    if (!customerId) {
      throw new HttpsError("failed-precondition", "No stripeCustomerId found on client wallet methods.");
    }

    const stripe = getStripe();

    // 2) Retrieve + validate SetupIntent
    let si;
    try {
      si = await stripe.setupIntents.retrieve(setupIntentId);
    } catch (e) {
      throw new HttpsError("invalid-argument", "Invalid setupIntentId.");
    }

    if (!si || si.status !== "succeeded") {
      throw new HttpsError("failed-precondition", "SetupIntent not succeeded.");
    }

    // Stripe may return customer as string or object depending on API version
    const siCustomerId =
      typeof si.customer === "string" ? si.customer : (si.customer?.id || null);

    if (!siCustomerId || siCustomerId !== customerId) {
      throw new HttpsError("permission-denied", "SetupIntent does not belong to this customer.");
    }

    const paymentMethodId =
      typeof si.payment_method === "string" ? si.payment_method : (si.payment_method?.id || null);

    if (!paymentMethodId) {
      throw new HttpsError("failed-precondition", "No payment_method on SetupIntent.");
    }

    // Optional: enrich display fields for UI
    let stripeCardDisplay = null;
    try {
      const pm = await stripe.paymentMethods.retrieve(paymentMethodId);
      stripeCardDisplay = {
        cardLast4: pm?.card?.last4 ?? null,
        cardBrand: pm?.card?.brand ?? null,
        expMonth: pm?.card?.exp_month ?? null,
        expYear: pm?.card?.exp_year ?? null,
      };
    } catch (e) {
      // Non-fatal
      stripeCardDisplay = null;
    }

    // 3) Set customer default payment method
    await stripe.customers.update(customerId, {
      invoice_settings: { default_payment_method: paymentMethodId },
    });

    // 4) Persist into wallet (transaction so we don't clobber)
    await db.runTransaction(async (tx) => {
      const s = await tx.get(ref);
      if (!s.exists) throw new HttpsError("failed-precondition", "Client doc not initialized.");

      const d = s.data() || {};
      const wallet = (d.wallet && typeof d.wallet === "object") ? d.wallet : {};
      const methods =
        Array.isArray(wallet.methods) && wallet.methods.length
          ? wallet.methods
          : getDefaultPaymentMethods({ country, currency });

      const nextMethods = upsertMethods(methods, (k, ex) => {
        const base = {
          methodKey: k,
          displayLabel: ex?.displayLabel || (k === "card" ? "Card" :
            k === "apple_pay" ? "Apple Pay" :
            k === "cash_app" ? "Cash App" :
            k === "venmo" ? "Venmo" :
            k === "paypal" ? "PayPal" : "Crypto"),
          supported: ex?.supported !== false,
          country: ex?.country || country,
          currency: ex?.currency || currency,

          selectedAt: ex?.selectedAt || null,
          enabled: ex?.enabled === true,
          status: ex?.status || "new",
          setup: ex?.setup ?? null,
        };

        if (k !== "card") return base;

        // Card becomes selected + ready
        base.selectedAt = nowISO;
        base.enabled = true;
        base.status = "ready";
        base.setup = {
          ...(ex?.setup || {}),
          stripeCustomerId: customerId,
          stripePaymentMethodId: paymentMethodId,
          stripeSetupIntentId: setupIntentId,
          ...(stripeCardDisplay || {}),
        };

        return base;
      });

      tx.set(
        ref,
        {
          wallet: {
            ...wallet,
            preferredMethodKey: "card",
            country: wallet.country || country,
            currency: wallet.currency || currency,
            methods: nextMethods,
          },
          onboarding: {
            ...(d.onboarding || {}),
            steps: {
              ...((d.onboarding && d.onboarding.steps) ? d.onboarding.steps : {}),
              payment: true,
            },
          },
          meta: {
            ...(d.meta || {}),
            updatedAt: now,
            signupStatus: "payment_method_selected",
          },
        },
        { merge: true }
      );
    });

    return { ok: true, customerId, paymentMethodId };
  }
);


/* =======================================================================================
 * placesAutocomplete (NEW)
 * Secure Google Places Autocomplete proxy (server-side key)
 *
 * GET:
 *   /placesAutocomplete?input=1281%20N%20State%20St&country=us&limit=8
 *
 * Returns:
 *   { ok:true, predictions:[ { description, place_id, main_text, secondary_text, types } ] }
 * ======================================================================================= */
exports.placesAutocomplete = onRequest(
  { region: "us-central1", secrets: [GOOGLE_API_KEY] },
  async (req, res) => {
    // ---- CORS ----
    const allow = ["https://handyppl.com", "https://www.handyppl.com", "http://localhost:5000", "http://127.0.0.1:5000"];
    const origin = req.get("origin");
    if (allow.includes(origin)) {
      res.set("Access-Control-Allow-Origin", origin);
      res.set("Vary", "Origin");
    } else {
      // if you want it tighter, remove "*" and only allow your domains
      res.set("Access-Control-Allow-Origin", "*");
    }
    res.set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Firebase-AppCheck");
    res.set("Access-Control-Allow-Methods", "GET, OPTIONS");
    if (req.method === "OPTIONS") return res.status(204).send("");
    if (req.method !== "GET") return res.status(405).json({ ok: false, error: "method_not_allowed" });

    try {
      // (Optional) App Check - keep OFF if you’re calling from plain HTML without App Check wired yet
      // const token = req.header("X-Firebase-AppCheck");
      // if (!token) return res.status(401).json({ ok:false, error:"missing_app_check" });
      // await admin.appCheck().verifyToken(token);

      const apiKey = GOOGLE_API_KEY.value();
      if (!apiKey) return res.status(500).json({ ok: false, error: "missing_google_api_key" });

      const input = String(req.query.input || "").trim();
      const country = String(req.query.country || "us").trim().toLowerCase();
      const limit = Math.min(20, Math.max(1, Number(req.query.limit || 8)));

      if (input.length < 3) {
        return res.json({ ok: true, predictions: [] });
      }

      const url =
        "https://maps.googleapis.com/maps/api/place/autocomplete/json" +
        `?input=${encodeURIComponent(input)}` +
        `&types=address` +
        `&components=country:${encodeURIComponent(country)}` +
        `&key=${encodeURIComponent(apiKey)}`;

      const r = await fetch(url, { method: "GET" });
      const data = await r.json().catch(() => ({}));

      const status = data?.status || "UNKNOWN";
      if (status !== "OK" && status !== "ZERO_RESULTS") {
        console.error("[placesAutocomplete] Google error:", status, data?.error_message || "");
        return res.status(400).json({
          ok: false,
          error: "google_places_error",
          status,
          message: data?.error_message || null,
        });
      }

      const predsRaw = Array.isArray(data?.predictions) ? data.predictions : [];
      const predictions = predsRaw.slice(0, limit).map((p) => ({
        description: p.description,
        place_id: p.place_id,
        main_text: p.structured_formatting?.main_text || "",
        secondary_text: p.structured_formatting?.secondary_text || "",
        types: p.types || [],
      }));

      return res.json({ ok: true, predictions });
    } catch (e) {
      console.error("[placesAutocomplete] server error:", e);
      return res.status(500).json({ ok: false, error: "internal_error" });
    }
  }
);


/* =======================================================================================
 * placeDetails (NEW)
 * Given a place_id, return a formatted address + lat/lng (optional but super useful)
 *
 * GET:
 *   /placeDetails?placeId=ChIJ...&fields=formatted_address,geometry,address_component
 *
 * Returns:
 *   { ok:true, place:{ formatted_address, location:{lat,lng}, components:{...} } }
 * ======================================================================================= */
exports.placeDetails = onRequest(
  { region: "us-central1", secrets: [GOOGLE_API_KEY] },
  async (req, res) => {
    // ---- CORS ----
    const allow = ["https://handyppl.com", "https://www.handyppl.com", "http://localhost:5000", "http://127.0.0.1:5000"];
    const origin = req.get("origin");
    if (allow.includes(origin)) {
      res.set("Access-Control-Allow-Origin", origin);
      res.set("Vary", "Origin");
    } else {
      res.set("Access-Control-Allow-Origin", "*");
    }
    res.set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Firebase-AppCheck");
    res.set("Access-Control-Allow-Methods", "GET, OPTIONS");
    if (req.method === "OPTIONS") return res.status(204).send("");
    if (req.method !== "GET") return res.status(405).json({ ok: false, error: "method_not_allowed" });

    try {
      // (Optional) App Check
      // const token = req.header("X-Firebase-AppCheck");
      // if (!token) return res.status(401).json({ ok:false, error:"missing_app_check" });
      // await admin.appCheck().verifyToken(token);

      const apiKey = GOOGLE_API_KEY.value();
      if (!apiKey) return res.status(500).json({ ok: false, error: "missing_google_api_key" });

      const placeId = String(req.query.placeId || "").trim();
      if (!placeId) return res.status(400).json({ ok: false, error: "missing_placeId" });

      // default fields
      const fields = String(req.query.fields || "formatted_address,geometry,address_component").trim();

      const url =
        "https://maps.googleapis.com/maps/api/place/details/json" +
        `?place_id=${encodeURIComponent(placeId)}` +
        `&fields=${encodeURIComponent(fields)}` +
        `&key=${encodeURIComponent(apiKey)}`;

      const r = await fetch(url, { method: "GET" });
      const data = await r.json().catch(() => ({}));

      const status = data?.status || "UNKNOWN";
      if (status !== "OK") {
        console.error("[placeDetails] Google error:", status, data?.error_message || "");
        return res.status(400).json({
          ok: false,
          error: "google_places_error",
          status,
          message: data?.error_message || null,
        });
      }

      const result = data?.result || {};
      const loc = result?.geometry?.location || null;

      // optional: parse address components into something usable
      const components = {};
      const ac = Array.isArray(result.address_components) ? result.address_components : [];
      for (const c of ac) {
        const types = c.types || [];
        if (types.includes("street_number")) components.street_number = c.long_name;
        if (types.includes("route")) components.route = c.long_name;
        if (types.includes("locality")) components.city = c.long_name;
        if (types.includes("administrative_area_level_1")) components.state = c.short_name;
        if (types.includes("postal_code")) components.zip = c.long_name;
      }

      const formatted_address = result.formatted_address || null;

      return res.json({
        ok: true,
        place: {
          formatted_address,
          location: loc ? { lat: loc.lat, lng: loc.lng } : null,
          components,
        },
      });
    } catch (e) {
      console.error("[placeDetails] server error:", e);
      return res.status(500).json({ ok: false, error: "internal_error" });
    }
  }
);

exports.saveClientZip = onCall({ region: "us-central1" }, async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError("unauthenticated", "Sign in required.");
  }

  const uid = request.auth.uid;

  // accept zip as string or number
  const raw = String(request.data?.zip ?? "").trim();
  const zip = raw.replace(/\D/g, ""); // keep only digits

  if (zip.length !== 5) {
    throw new HttpsError("invalid-argument", "ZIP must be exactly 5 digits.");
  }

  await db.doc(`clients/${uid}`).set(
    {
      identity: { zip }, // ✅ this is the only thing we add/update
    },
    { merge: true }
  );

  return { ok: true, zip };
});


function pickEnabledCardMethod(wallet) {
  const methods = Array.isArray(wallet?.methods) ? wallet.methods : [];
  return methods.find(
    m => m.methodKey === "card" && m.enabled === true
  ) || null;
}

// IMPORTANT: create stripe INSIDE the function so analysis doesn't crash
function getStripe() {
  const key = STRIPE_SECRET_KEY.value();
  if (!key) throw new Error("Missing STRIPE_SECRET_KEY secret value");
  return require("stripe")(key);
}

function pickWalletMethod(client, preferredKey = "") {
  const methods = Array.isArray(client?.wallet?.methods) ? client.wallet.methods : [];

  const pref = String(preferredKey || "").trim();

  // Only consider enabled methods
  const enabled = methods.filter((m) => m?.enabled === true);

  // Prefer: preferredKey -> enabled card -> first enabled
  let chosen =
    (pref ? enabled.find((m) => String(m?.methodKey || "").trim() === pref) : null) ||
    enabled.find((m) => String(m?.methodKey || "").trim() === "card") ||
    enabled[0] ||
    null;

  return chosen;
}

async function chargeSavedCardInternal({
  stripe,
  db,
  uid,
  amountCents,
  currency,
  orderId,
  description,
}) {
  // 1) Load client doc
  const clientRef = db.collection("clients").doc(uid);
  const snap = await clientRef.get();
  if (!snap.exists) {
    throw new HttpsError("not-found", "Client profile not found.");
  }
  const client = snap.data() || {};

  // 2) Find preferred key (wherever you store it)
  const preferredKey =
    client?.identity?.preferredMethodKey ||
    client?.identity?.preferredMethod ||
    client?.wallet?.preferredMethodKey ||
    client?.payments?.preferredMethod ||
    "";

  // 3) Pick an enabled wallet method
  const chosen = pickWalletMethod(client, preferredKey);

  if (!chosen) {
    throw new HttpsError(
      "failed-precondition",
      "No enabled payment methods found on client."
    );
  }

  const methodKey = String(chosen?.methodKey || "").trim();
  const setup = chosen?.setup || {};

  // Your structure: wallet.methods[].setup.stripeCustomerId
  const customerId = setup?.stripeCustomerId || null;
  const paymentMethodId = setup?.stripePaymentMethodId || null;

  // Optional: sanity constraints
  const supported = chosen?.supported;
  const status = String(setup?.status || "").toLowerCase(); // "ready" expected

  if (supported === false) {
    throw new HttpsError(
      "failed-precondition",
      `Selected payment method (${methodKey}) is not supported.`
    );
  }

  if (!customerId) {
    throw new HttpsError(
      "failed-precondition",
      "No Stripe customer id on client wallet method."
    );
  }

  if (!paymentMethodId) {
    throw new HttpsError(
      "failed-precondition",
      "No Stripe payment method id on client wallet method."
    );
  }

  // If you want to enforce "ready"
  if (status && status !== "ready") {
    throw new HttpsError(
      "failed-precondition",
      `Payment method is not ready (status: ${status}).`
    );
  }

  // 4) Create & confirm PaymentIntent
  // Important: confirm true + off_session true makes it act like "charge saved card"
  // If it needs SCA, Stripe returns requires_action
  let pi;
  try {
    pi = await stripe.paymentIntents.create({
      amount: amountCents,
      currency,
      customer: customerId,
      payment_method: paymentMethodId,
      confirm: true,
      off_session: true,

      description: description || "Handy People charge",
      metadata: {
        uid,
        orderId: String(orderId || ""),
        methodKey,
      },
    });
  } catch (e) {
    // If SCA is required, Stripe can throw an error depending on config.
    // Sometimes it returns PI with requires_action, sometimes it throws.
    // We’ll try to surface the PI if present.
    const piFromErr = e?.raw?.payment_intent || null;
    if (piFromErr) {
      return {
        ok: true,
        status: piFromErr.status,
        paymentIntentId: piFromErr.id,
        clientSecret: piFromErr.client_secret || null,
        methodKey,
      };
    }
    throw new HttpsError(
      "failed-precondition",
      e?.message || "Payment failed."
    );
  }

  return {
    ok: true,
    status: pi.status,
    paymentIntentId: pi.id,
    clientSecret: pi.client_secret || null,
    methodKey,
  };
}

exports.createJobAndChargeSavedCard = onCall(
  { secrets: [STRIPE_SECRET_KEY] },
  async (req) => {
    const uid = req.auth?.uid;
    if (!uid) throw new HttpsError("unauthenticated", "Sign in required.");

    const d = req.data || {};

    // ---- validate money ----
    const amountCents = Number(d.amountCents);
    if (!Number.isFinite(amountCents) || amountCents <= 0) {
      throw new HttpsError("invalid-argument", "Invalid amount.");
    }

    const currency = String(d.currency || "usd").toLowerCase();

    // ---- firestore + stripe ----
    const db = admin.firestore();
    const stripe = Stripe(process.env.STRIPE_SECRET_KEY);

    // ---- create job doc ----
    const jobRef = db.collection("jobs").doc();
    const jobId = jobRef.id;

    // IMPORTANT:
    // Use Timestamp.now() for "startedAt" and VIP windows so we can add seconds.
    const startedAtTs = admin.firestore.Timestamp.now();
    const startedAtMs = startedAtTs.toMillis();

    // VIP windows (defaults — change if you want)
    const GOLD_WINDOW_SEC = Number.isFinite(Number(d.goldWindowSec))
      ? Number(d.goldWindowSec)
      : 30;

    const SILVER_WINDOW_SEC = Number.isFinite(Number(d.silverWindowSec))
      ? Number(d.silverWindowSec)
      : 30;

    const goldOnlyUntil = admin.firestore.Timestamp.fromMillis(
      startedAtMs + GOLD_WINDOW_SEC * 1000
    );

    const silverOnlyUntil = admin.firestore.Timestamp.fromMillis(
      startedAtMs + (GOLD_WINDOW_SEC + SILVER_WINDOW_SEC) * 1000
    );

    // Stage model:
    // - stage starts as "gold"
    // - stageExpiresAt = goldOnlyUntil
    // After that, your advance function (or opportunistic advancer) flips to silver/public.
    const initialStage = "gold";
    const initialStageExpiresAt = goldOnlyUntil;

    const nowServer = admin.firestore.FieldValue.serverTimestamp();

    // Normalize a few fields (clean + consistent)
    const jobType = d.jobType ?? null;
    const scope = String(d.scope || "").trim();
    const proTitle = d.proTitle ?? null;
    const address = d.address ?? null;

    const tierKey = d.tierKey ?? null;
    const tierLabel = d.tierLabel ?? null;

    const hours = Number(d.hours ?? 1);
    const hourlyRate = Number(d.hourlyRate ?? 0) || null;

    const preferredMethodKey = String(d.preferredMethodKey || "")
      .trim()
      .toLowerCase();

    // You said: this function charges saved CARD, so we force methodKey=card.
    const paymentMethodKey = "card";

    const photoCount = Math.max(0, Number(d.photoCount || 0));

    // Optional schedule label you already send from client ("Tue, Mar 5")
    const scheduleDateLabel = d.scheduleDate ?? null;

    // Optional geo if you later send it (safe, doesn’t break if missing)
    const lat = Number(d.lat);
    const lng = Number(d.lng);
    const hasGeo =
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lng) <= 180;

    await jobRef.set({
      // ✅ query-friendly top-level fields
      uid,
      status: "initiated",

      // ✅ meta
      meta: {
        source: "bookingflow",
        createdAt: nowServer,
        updatedAt: nowServer,
      },

      // ✅ job request
      job: {
        type: jobType, // e.g. "Installation"
        scope, // description text
        proTitle, // e.g. "Handyman"
        photos: {
          count: photoCount,
        },
      },

      // ✅ location
      location: {
        address,
        geo: hasGeo ? new admin.firestore.GeoPoint(lat, lng) : null,
      },

      // ✅ schedule
      schedule: {
        tier: {
          key: tierKey,
          label: tierLabel,
        },
        hours: Number.isFinite(hours) ? hours : 1,
        dateLabel: scheduleDateLabel,
      },

      // ✅ pricing
      pricing: {
        hourlyRate,
        hours: Number.isFinite(hours) ? hours : 1,
        amountCents,
        currency,
      },

      // ✅ payment map (starts as pending)
      payment: {
        methodKey: paymentMethodKey, // forced "card" here
        preferredMethodKey: preferredMethodKey || null, // informational
        paymentIntentId: null,
        status: "pending", // pending | requires_action | succeeded | failed
      },

      // ✅ matching map (VIP tier starter)
      matching: {
        status: "finding_pro", // finding_pro | claimed | on_the_way | in_progress | completed | cancelled
        mode: "broadcast",
        radiusMiles: 25,

        // Use real timestamp for stage math + client countdowns
        startedAt: startedAtTs,
        lastPingAt: null,

        claimedBy: null,
        claimedAt: null,
        claimSource: null, // "pro_app" | "admin" | "auto"
        claimLock: null,

        attemptsCount: 0,
        declinesCount: 0,
        timeoutsCount: 0,

        pingedProIds: [],
        attempts: [],

        // ✅ VIP Tier Fields
        stage: initialStage, // "gold" | "silver" | "public"
        stageExpiresAt: initialStageExpiresAt,

        // Optional but handy for debugging / analytics
        goldOnlyUntil,
        silverOnlyUntil,
        vip: {
          goldWindowSec: GOLD_WINDOW_SEC,
          silverWindowSec: SILVER_WINDOW_SEC,
          enabled: true,
        },
      },
    });

    try {
      // ---- charge saved card ----
      const chargeRes = await chargeSavedCardInternal({
        stripe,
        db,
        uid,
        amountCents,
        currency,
        orderId: jobId,
        description: `Handy People • ${String(jobType || "Job")}`,
      });

      // Map Stripe/charge status to your job status
      const nextStatus =
        chargeRes.status === "succeeded"
          ? "paid"
          : chargeRes.status === "requires_action"
          ? "requires_action"
          : "payment_failed";

      await jobRef.update({
        status: nextStatus,
        "meta.updatedAt": nowServer,

        payment: {
          methodKey: chargeRes.methodKey || paymentMethodKey,
          preferredMethodKey: preferredMethodKey || null,
          paymentIntentId: chargeRes.paymentIntentId || null,
          status: chargeRes.status || "unknown",
        },

        // keep matching alive after successful payment
        ...(nextStatus === "paid" ? { "matching.status": "finding_pro" } : {}),
      });

      return { ok: true, jobId, payment: chargeRes };
    } catch (err) {
      await jobRef.update({
        status: "payment_failed",
        "meta.updatedAt": nowServer,
        paymentError: err?.message || "unknown",
        "payment.status": "failed",
      });

      if (err instanceof HttpsError) throw err;
      throw new HttpsError("internal", err?.message || "Charge failed.");
    }
  }
);