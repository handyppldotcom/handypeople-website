// ./widgets/live/liveBookingOverlay.js  (COMPAT VERSION)
// Uses window.db / window.auth / window.firebase from /widgets/firebase/firebaseinit-compat.js

/**
 * Live Booking Wizard (Map Overlay)
 * Requires these DOM IDs in account.html:
 *  - #liveBookingOverlay
 *  - #liveBookingCloseBtn
 *  - #liveBookingBody
 *
 * Flow:
 * pro selected -> category selected on pro card -> openLiveBookingOverlay({ proId, proName, milesAway, category })
 * -> jobs list -> questions -> total -> payment choice (full/deposit)
 */

// ---------------------------
// DOM
// ---------------------------
const ui = {
  overlay: document.getElementById("liveBookingOverlay"),
  close: document.getElementById("liveBookingCloseBtn"),
  body: document.getElementById("liveBookingBody"),
};

function assertUI() {
  if (!ui.overlay || !ui.close || !ui.body) {
    throw new Error(
      "Missing booking overlay DOM. Need #liveBookingOverlay, #liveBookingCloseBtn, #liveBookingBody in account.html"
    );
  }
}

// ---------------------------
// Firebase (Compat) - wait until window.firebase/db/auth exist
// ---------------------------
async function waitForCompatReady(timeoutMs = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (window.firebase && window.db && window.auth) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
}

async function getCompatAsync() {
  const ok = await waitForCompatReady();
  if (!ok) {
    throw new Error(
      "Firebase compat not ready. Ensure ./widgets/firebase/firebaseinit-compat.js is loaded BEFORE liveBookingOverlay.js"
    );
  }
  const firebase = window.firebase;
  const db = window.db;
  const auth = window.auth;
  const FieldValue = firebase.firestore.FieldValue;
  return { firebase, db, auth, FieldValue };
}

// ---------------------------
// Pricing config
// ---------------------------
const SALES_TAX_RATE = 0.077; // 7.7% sales tax
const DEFAULT_URGENT_UPCHARGE_RATE = 0.2; // 20%
const DEFAULT_URGENT_UPCHARGE_MIN = 25; // $25 min
const DEFAULT_DEPOSIT_RATE = 0.3; // 30%

// ---------------------------
// State
// ---------------------------
const state = {
  uid: null,
  pro: null,       // { proId, proName, milesAway, photoURL? }
  category: null,  // { id, title }
  job: null,       // { id, title, basePrice, urgentUpcharge?, urgentUpchargeRate?, urgentUpchargeMin?, depositRate? }

  questions: [],
  answers: {},     // { [qid]: { value:number, label:string } }
  qIndex: 0,

  pricing: { subtotal: 0, urgentFee: 0, tax: 0, total: 0, deposit: 0 },
};

// ---------------------------
// Helpers
// ---------------------------
function money(n) {
  const v = Number(n || 0);
  return v.toLocaleString(undefined, { style: "currency", currency: "USD" });
}
function round2(n) {
  return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
}
function escapeHtml(s = "") {
  return String(s).replace(/[&<>"']/g, (m) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  }[m]));
}
async function requireAuth() {
  const { auth } = await getCompatAsync();
  const u = auth.currentUser;
  if (!u) throw new Error("Not signed in.");
  return u.uid;
}
function showOverlay() {
  ui.overlay.style.display = "flex";
}
function hideOverlay() {
  ui.overlay.style.display = "none";
  ui.body.innerHTML = "";
}
export function closeOverlay() {
  hideOverlay();
}

function setError(msg) {
  ui.body.innerHTML = `
    <div style="padding:18px;">
      <div style="font-weight:950;color:#0f172a;font-size:18px;margin-bottom:6px;">Something went wrong</div>
      <div style="color:#b91c1c;font-weight:800;">${escapeHtml(msg || "Unknown error")}</div>
      <button id="hpErrClose" class="hp-btn hp-btn--primary" type="button" style="margin-top:14px;width:100%;">Close</button>
    </div>
  `;
  const b = document.getElementById("hpErrClose");
  if (b) b.onclick = closeOverlay;
}

// ---------------------------
// Public API
// ---------------------------
export async function openLiveBookingOverlay(proPayload) {
  try {
    assertUI();

    // ✅ MUST await
    state.uid = await requireAuth();

    state.pro = {
      proId: proPayload?.proId || null,
      proName: proPayload?.proName || "Professional",
      milesAway: typeof proPayload?.milesAway === "number" ? proPayload.milesAway : null,
      photoURL: proPayload?.photoURL || null,
    };

    const cat = String(proPayload?.category || "").trim();
    if (!cat) throw new Error("Missing category. Select a category first.");

    state.category = { id: cat, title: cat };

    // reset wizard
    state.job = null;
    state.questions = [];
    state.answers = {};
    state.qIndex = 0;
    state.pricing = { subtotal: 0, urgentFee: 0, tax: 0, total: 0, deposit: 0 };

    showOverlay();
    ui.close.onclick = closeOverlay;

    await renderJobsStep();
  } catch (err) {
    console.error("openLiveBookingOverlay error:", err);
    try {
      showOverlay();
      setError(err?.message || "Could not open booking flow.");
    } catch (_) {}
  }
}

async function loadJobQuestions(jobId) {
  const { db } = await getCompatAsync();

  const docSnap = await db.collection("services").doc(jobId).get();
  const data = docSnap.exists ? (docSnap.data() || {}) : {};
  const qs = Array.isArray(data.questions) ? data.questions : [];

  return qs.map((q, idx) => ({
    id: q.id || `q${idx + 1}`,
    title: q.title || `Question ${idx + 1}`,
    type: q.type || "select", // select | number | text
    required: q.required !== false,
    options: Array.isArray(q.options) ? q.options : [],
  }));
}

// ---------------------------
// Draft persistence (Compat)
// ---------------------------
async function persistCartDraft() {
  const { db, FieldValue } = await getCompatAsync();
  const uid = state.uid;

  const payload = {
    proId: state.pro?.proId || null,
    proName: state.pro?.proName || null,
    milesAway: state.pro?.milesAway ?? null,

    categoryId: state.category?.id || null,
    categoryTitle: state.category?.title || null,

    jobId: state.job?.id || null,
    jobTitle: state.job?.title || null,

    basePrice: Number(state.job?.basePrice || 0),
    responses: state.answers,

    pricingPreview: state.pricing,

    updatedAt: FieldValue.serverTimestamp(),
    createdAt: FieldValue.serverTimestamp(),
    source: "account_live_map_overlay",
  };

  await db
    .collection("clients")
    .doc(uid)
    .collection("cart_info")
    .doc("draft")
    .set(payload, { merge: true });
}

// ---------------------------
// Pricing
// ---------------------------
function calcTotalsLocal() {
  const base = Number(state.job?.basePrice || 0);

  let answersTotal = 0;
  for (const v of Object.values(state.answers)) {
    if (typeof v?.value === "number") answersTotal += v.value;
  }

  const subtotal = round2(base + answersTotal);

  let urgentFee = 0;

  const fixed = Number(state.job?.urgentUpcharge || 0);
  const rate = Number(state.job?.urgentUpchargeRate || 0);
  const min  = Number(state.job?.urgentUpchargeMin || 0);

  if (fixed > 0) {
    urgentFee = fixed;
  } else {
    const r = rate > 0 ? rate : DEFAULT_URGENT_UPCHARGE_RATE;
    const m = min  > 0 ? min  : DEFAULT_URGENT_UPCHARGE_MIN;
    urgentFee = Math.max(m, subtotal * r);
  }
  urgentFee = round2(urgentFee);

  const preTax = round2(subtotal + urgentFee);
  const tax = round2(preTax * SALES_TAX_RATE);
  const total = round2(preTax + tax);

  const depRate =
    Number(state.job?.depositRate || 0) > 0 ? Number(state.job.depositRate) : DEFAULT_DEPOSIT_RATE;

  const deposit = round2(total * depRate);

  state.pricing = { subtotal, urgentFee, tax, total, deposit };
  return state.pricing;
}

// ---------------------------
// Step 1: Jobs list (COMPAT Firestore)
// services/{CATEGORY_NAME}/Jobs/{JOB_DOC}
// then loads questions from:
// services/{CATEGORY}/Jobs/{JOB}/jobDetails/detailsForm
// and pricing from:
// services/{CATEGORY}/Jobs/{JOB}/jobDetails/pricingParameters
// ---------------------------
async function renderJobsStep() {
  const { db } = await getCompatAsync();

  // screen
  ui.body.innerHTML = `
    <div class="hp-live-wrap" style="padding:18px;">
      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;">
        <div>
          <div style="font-weight:900;font-size:18px;color:#0f172a;">
            ${escapeHtml(state.pro?.proName || "Pro")}
          </div>
          <div style="color:#64748b;font-size:13px;margin-top:2px;">
            ${escapeHtml(state.category?.title || "")}
            ${typeof state.pro?.milesAway === "number" ? ` • ${state.pro.milesAway.toFixed(2)} mi` : ""}
          </div>
        </div>

        <div style="display:flex;gap:10px;align-items:center;">
          <button type="button" class="hp-btn hp-btn--ghost" id="hpCloseOverlaySmall">Close</button>
          <button type="button" class="hp-xbtn" id="hpCloseOverlayX" aria-label="Close">×</button>
        </div>
      </div>

      <h3 style="margin:14px 0 10px;color:#0f172a;">Choose a job</h3>

      <div id="hpJobsList" class="hp-list"></div>
      <div id="hpJobsError" class="hp-error" style="margin-top:10px;"></div>
    </div>
  `;

  // close wiring
  const close1 = document.getElementById("hpCloseOverlaySmall");
  const close2 = document.getElementById("hpCloseOverlayX");
  if (close1) close1.onclick = closeOverlay;
  if (close2) close2.onclick = closeOverlay;

  const listEl = document.getElementById("hpJobsList");
  const errEl  = document.getElementById("hpJobsError");
  if (!listEl) return;

  listEl.textContent = "Loading jobs…";
  if (errEl) errEl.textContent = "";

  try {
    const categoryName = String(state.category?.id || state.category?.title || "").trim();
    if (!categoryName) throw new Error("Missing category.");

    // ✅ EXACT path from your Firestore console:
    const jobsSnap = await db
      .collection("services")
      .doc(categoryName)
      .collection("Jobs")
      .get();

    if (jobsSnap.empty) {
      listEl.innerHTML = `<div class="error">No jobs found for this category.</div>`;
      return;
    }

    // normalize list
    const jobs = [];
    jobsSnap.forEach((docSnap) => {
      const data = docSnap.data() || {};
      jobs.push({
        id: docSnap.id, // this is the JOB DOC id (ex: "Art Installation and Picture Hanging")
        title: String(data.title || docSnap.id),
        // if basePrice isn't on the job doc, that's OK — we’ll pull basePrice from pricingParameters later
        basePrice: Number(data.basePrice || 0),

        depositRate: Number(data.depositRate || 0),
        urgentUpcharge: Number(data.urgentUpcharge || 0),
        urgentUpchargeRate: Number(data.urgentUpchargeRate || 0),
        urgentUpchargeMin: Number(data.urgentUpchargeMin || 0),

        raw: data,
      });
    });

    jobs.sort((a, b) => String(a.title).localeCompare(String(b.title)));

    // render
    listEl.innerHTML = "";
    jobs.forEach((job) => {
      const b = document.createElement("button");
      b.className = "hp-itembtn";
      b.type = "button";
      b.innerHTML = `
        <strong>${escapeHtml(job.title)}</strong>
        <span>${job.basePrice ? `From ${money(job.basePrice)}` : "View options"}</span>
      `;

      b.onclick = async () => {
        // lock UI
        b.disabled = true;
        b.style.opacity = "0.75";
        if (errEl) errEl.textContent = "";

        try {
          const cat = String(state.category?.id || state.category?.title || "").trim();
          if (!cat) throw new Error("Missing category.");

          // set selected job state (basePrice may be overwritten by pricingParameters.basePrice)
          state.job = {
            id: job.id,
            title: job.title,
            basePrice: job.basePrice,
            urgentUpcharge: job.urgentUpcharge,
            urgentUpchargeRate: job.urgentUpchargeRate,
            urgentUpchargeMin: job.urgentUpchargeMin,
            depositRate: job.depositRate,
          };

          // ✅ load details form questions
          const form = await loadJobDetailsForm({ categoryName: cat, jobId: job.id });
          state.questions = Array.isArray(form?.questions) ? form.questions : [];
          state.qIndex = 0;

          // ✅ load pricing parameters (basePrice + option add-ons)
          const pricing = await loadJobPricingParameters({ categoryName: cat, jobId: job.id });

          // store the whole pricing object so Question step can read pricing.map
          state.pricing = pricing;

          // make sure job basePrice uses pricingParameters.basePrice if present
          if (pricing && typeof pricing.basePrice === "number" && pricing.basePrice > 0) {
            state.job.basePrice = pricing.basePrice;
          }

          await persistCartDraft();
          await renderQuestionStep();
        } catch (e) {
          console.error("job click failed:", e);
          if (errEl) errEl.textContent = e?.message || "Could not open job.";
          b.disabled = false;
          b.style.opacity = "";
        }
      };

      listEl.appendChild(b);
    });
  } catch (err) {
    console.error("renderJobsStep failed:", err);
    listEl.innerHTML = `<div class="error">Failed to load jobs.</div>`;
    if (errEl) errEl.textContent = err?.message || "Failed to load jobs.";
  }
}




async function loadJobDetailsForm({ categoryName, jobId }) {
  const { db } = await getCompatAsync();

  const ref = db
    .collection("services")
    .doc(categoryName)
    .collection("Jobs")
    .doc(jobId)
    .collection("jobDetails")
    .doc("detailsForm");

  const snap = await ref.get();
  if (!snap.exists) return { questions: [] };

  const data = snap.data() || {};
  const questions = Array.isArray(data.questions) ? data.questions : [];

  // Normalize to what our renderer expects
 const normalized = questions.map((q, i) => {
  const rawType = String(q.type || "").toLowerCase();

  // map Firestore types → your UI types
  const uiType =
    rawType === "multiple_choice" ? "select" :
    rawType === "number" ? "number" :
    "text";

  // Firestore options are strings → your UI wants {label,value}
  const opts = Array.isArray(q.options)
    ? q.options.map((label) => ({ label: String(label), value: 0 }))
    : [];

  return {
    id: `q${i + 1}`,
    title: String(q.question || q.title || `Question ${i + 1}`),
    type: uiType,
    required: q.required !== false,
    options: opts,
  };
});


  return { questions: normalized, raw: data };
}

async function loadJobPricingParameters({ categoryName, jobId }) {
  const { db } = await getCompatAsync();

  const ref = db
    .collection("services")
    .doc(categoryName)
    .collection("Jobs")
    .doc(jobId)
    .collection("jobDetails")
    .doc("pricingParameters");

  const snap = await ref.get();
  if (!snap.exists) return { basePrice: 0, maxPrice: 0, map: {} };

  const data = snap.data() || {};
  const basePrice = Number(data.basePrice || 0);
  const maxPrice = Number(data.maxPrice || 0);

  // everything else is the dollar maps
  const map = { ...data };
  delete map.basePrice;
  delete map.maxPrice;

  return { basePrice, maxPrice, map, raw: data };
}



async function renderQuestionStep() {
  const q = state.questions[state.qIndex];

  if (!q) {
    calcTotalsLocal();
    await persistCartDraft();
    return renderTotalStep();
  }

  ui.body.innerHTML = `
    <div style="padding:18px;">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px;">
        <button id="hpBackToJobs" class="hp-linkbtn" type="button">← Jobs</button>
        <div style="color:#64748b;font-size:12px;text-align:right;">
          ${escapeHtml(state.job?.title || "")} • ${state.qIndex + 1}/${state.questions.length}
        </div>
      </div>

      <h3 style="margin:0 0 12px;color:#0f172a;">
        ${escapeHtml(q.title)}${q.required ? "" : ` <span style="color:#64748b;font-size:12px;">(optional)</span>`}
      </h3>

      <div id="hpQBody"></div>

      <div style="display:flex;gap:10px;margin-top:14px;">
        <button id="hpPrevQ" class="hp-btn hp-btn--ghost" type="button" ${state.qIndex === 0 ? "disabled" : ""}>Back</button>
        <button id="hpNextQ" class="hp-btn hp-btn--primary" type="button" style="flex:1;">
          ${state.qIndex === state.questions.length - 1 ? "Submit" : "Next"}
        </button>
      </div>
    </div>
  `;

  document.getElementById("hpBackToJobs").onclick = () => renderJobsStep();


  const prev = document.getElementById("hpPrevQ");
  if (prev) {
    prev.onclick = () => {
      if (state.qIndex > 0) {
        state.qIndex--;
        renderQuestionStep();
      }
    };
  }

  const qBody = document.getElementById("hpQBody");
  qBody.innerHTML = "";

  const saved = state.answers[q.id]?.value;

  if (q.type === "select") {
    const wrap = document.createElement("div");
    wrap.className = "hp-list";

    (q.options || []).forEach((opt) => {
      const label = opt?.label ?? String(opt?.value ?? "");
      const val = typeof opt?.value === "number" ? opt.value : Number(opt?.value || 0);

      const b = document.createElement("button");
      b.className = "hp-itembtn";
      b.type = "button";
      b.innerHTML = `
        <strong>${escapeHtml(label)}</strong>
        <span>${val >= 0 ? `+${money(val)}` : money(val)}</span>
      `;
      if (saved === val) b.style.borderColor = "#10b981";

     b.onclick = async () => {
  const qText = String(q.title || "").trim();
const optLabel = String(label || "").trim();

// pricingParameters stores maps by either question text OR some category key
let add = 0;
const pricingMap = state.pricing?.map || {};

// 1) if pricingParameters has a map under the QUESTION TEXT
if (pricingMap[qText] && typeof pricingMap[qText] === "object") {
  const v = pricingMap[qText][optLabel];
  if (typeof v === "number") add = v;
}

// 2) else if pricingParameters has a map under the OPTION LABEL itself (like Concrete/Drywall/Other)
if (!add && typeof pricingMap[optLabel] === "number") {
  add = pricingMap[optLabel];
}

state.answers[q.id] = {
  question: qText,
  label: optLabel,
  addOn: Number(add || 0),
};

  await persistCartDraft();
  renderQuestionStep(); // re-render to show highlight
};


      wrap.appendChild(b);
    });

    qBody.appendChild(wrap);
  } else if (q.type === "number") {
    const input = document.createElement("input");
    input.type = "number";
    input.value = saved ?? "";
    input.placeholder = "Enter a number";
    input.style.width = "100%";
    input.style.padding = "12px";
    input.style.borderRadius = "14px";
    input.style.border = "1px solid #e2e8f0";
    input.oninput = () => {
      const v = Number(input.value || 0);
      state.answers[q.id] = { value: v, label: String(v) };
    };
    qBody.appendChild(input);
  } else {
    const input = document.createElement("textarea");
    input.value = state.answers[q.id]?.label ?? "";
    input.placeholder = "Type your answer…";
    input.style.width = "100%";
    input.style.minHeight = "110px";
    input.style.padding = "12px";
    input.style.borderRadius = "14px";
    input.style.border = "1px solid #e2e8f0";
    input.oninput = () => {
      state.answers[q.id] = { value: 0, label: input.value };
    };
    qBody.appendChild(input);
  }

  document.getElementById("hpNextQ").onclick = async () => {
    if (q.required && !state.answers[q.id]) {
      alert("Please answer this question.");
      return;
    }

    if (state.qIndex < state.questions.length - 1) {
      state.qIndex++;
      renderQuestionStep();
      return;
    }

    calcTotalsLocal();
    await persistCartDraft();
    renderTotalStep();
  };
}

function renderTotalStep() {
  const t = calcTotalsLocal();

  ui.body.innerHTML = `
    <div style="padding:18px;">
      <button id="hpBackToQuestions" class="hp-linkbtn" type="button">← Questions</button>

      <h3 style="margin:10px 0 12px;color:#0f172a;">Total</h3>

      <div class="hp-summary">
        <div class="hp-summary__row"><span>Subtotal</span><strong>${money(t.subtotal)}</strong></div>
        <div class="hp-summary__row"><span>Urgent upcharge</span><strong>${money(t.urgentFee)}</strong></div>
        <div class="hp-summary__row"><span>Sales tax (7.7%)</span><strong>${money(t.tax)}</strong></div>
        <div class="hp-summary__row hp-summary__row--grand"><span>Total</span><strong>${money(t.total)}</strong></div>
      </div>

      <button id="hpContinueToPay" class="hp-btn hp-btn--primary hp-btn--full" type="button" style="margin-top:12px;">
        Continue to payment
      </button>
    </div>
  `;

  document.getElementById("hpBackToQuestions").onclick = () => {
    state.qIndex = Math.max(0, state.questions.length - 1);
    renderQuestionStep();
  };

  document.getElementById("hpContinueToPay").onclick = renderPaymentStep;
}

function renderPaymentStep() {
  const t = calcTotalsLocal();

  ui.body.innerHTML = `
    <div style="padding:18px;">
      <button id="hpBackToTotal" class="hp-linkbtn" type="button">← Total</button>
      <h3 style="margin:10px 0 12px;color:#0f172a;">Payment</h3>

      <div class="hp-payopts">
        <button id="hpPayFull" class="hp-paycard" type="button">
          <div class="hp-paycard__title">Pay full</div>
          <div class="hp-paycard__sub">Fastest dispatch</div>
          <div class="hp-paycard__amt">${money(t.total)}</div>
        </button>

        <button id="hpPayDeposit" class="hp-paycard" type="button">
          <div class="hp-paycard__title">Pay deposit</div>
          <div class="hp-paycard__sub">Reserve the pro</div>
          <div class="hp-paycard__amt">${money(t.deposit)}</div>
        </button>
      </div>

      <div id="hpPaymentError" class="hp-error" style="margin-top:10px;"></div>
    </div>
  `;

  document.getElementById("hpBackToTotal").onclick = renderTotalStep;

  const err = document.getElementById("hpPaymentError");

  document.getElementById("hpPayFull").onclick = () => {
    if (err) err.textContent = "Next: wire Stripe + cloud functions for FULL payment.";
  };

  document.getElementById("hpPayDeposit").onclick = () => {
    if (err) err.textContent = "Next: wire Stripe + cloud functions for DEPOSIT payment.";
  };
}

