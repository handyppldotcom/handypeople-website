// /widgets/login-page.js
window.addEventListener('load', () => {
  if (typeof firebase === 'undefined') {
    console.error('Firebase not loaded yet. Check script order/paths.');
    return;
  }

  const auth = firebase.auth();
  const db   = firebase.firestore();

  const CHECK_URL = "https://us-central1-hp24app1.cloudfunctions.net/authCheckPhoneExists";

  const phoneInput    = document.getElementById('phone');
  const sendCodeBtn   = document.getElementById('sendCodeBtn');
  const verifyCodeBtn = document.getElementById('verifyCodeBtn');
  const guestBtn      = document.getElementById('guestBtn'); // ⬅️ new
  const loginForm     = document.getElementById('loginForm');
  const codeSection   = document.getElementById('codeSection');
  const codeInputsEl  = document.getElementById('codeInputs');

  let confirmationResult;
  let recaptchaVerifier = null;
  let widgetId = null;
  let allowRedirect = false;
  let isVerifying = false;

  // persist login across tabs/refresh
  auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(console.error);

  // store intended redirect (if any)
  const from = new URLSearchParams(location.search).get('from');
  if (from) sessionStorage.setItem('postLoginRedirect', from);

  function notifyParentLogin(uid) {
    try { window.parent.postMessage({ type: 'login-success', uid }, '*'); } catch (e) {}
  }
  function isInIframe() { try { return window.self !== window.top; } catch (_) { return true; } }

  auth.onAuthStateChanged((user) => {
    if (!user || !allowRedirect) return;
    if (isInIframe()) { notifyParentLogin(user.uid); }
    else {
      const dest = sessionStorage.getItem('postLoginRedirect') || "account.html";
      window.location.replace(dest);
    }
  });

  // --- Button state helpers ---
  function setSendBtnLoading(on = true) {
    if (on) {
      sendCodeBtn.disabled = true;
      sendCodeBtn.classList.add('is-loading');
      sendCodeBtn.setAttribute('aria-busy', 'true');
    } else {
      sendCodeBtn.disabled = false;
      sendCodeBtn.classList.remove('is-loading');
      sendCodeBtn.removeAttribute('aria-busy');
    }
  }
  function hideSendBtnCompletely() { sendCodeBtn.style.display = 'none'; }
  function showSendBtn() { sendCodeBtn.style.display = 'inline-flex'; setSendBtnLoading(false); }

  // --- UI helpers ---
  function showSection(el) { el.style.display = 'block'; }
  function hideSection(el) { el.style.display = 'none'; }
  function clearCodeBoxes() { document.querySelectorAll('#codeInputs .digit').forEach(i => i.value = ''); }
  function resetToPhoneStep() {
    hideSection(codeSection);
    showSection(loginForm);
    clearCodeBoxes();
    try { if (widgetId != null && window.grecaptcha) grecaptcha.reset(widgetId); } catch(_) {}
    showSendBtn();
  }
  function showToast(message) {
    const toast = document.getElementById('toast');
    if (!toast) { alert(message); return; }
    toast.textContent = message;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 3000);
  }

  // 🔹 Format US phone to E.164
  function normalizePhone(raw) {
    let digits = (raw || '').trim().replace(/\D/g, '');
    if (digits.length === 10) return '+1' + digits;
    if (digits.length === 11 && digits.startsWith('1')) return '+' + digits;
    return null;
  }

  // 🔹 Server pre-check
  async function phoneExistsInAuth(e164) {
  try {
    // Get App Check token (compat)
    const { token } = await firebase.appCheck().getToken(true);
    const r = await fetch(CHECK_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Firebase-AppCheck': token,     // <-- required by your function
      },
      body: JSON.stringify({ phone: e164 })
    });
    if (!r.ok) throw new Error('precheck failed');
    const j = await r.json();
    return !!(j && j.ok && j.exists);
  } catch (err) {
    console.warn('authCheckPhoneExists fallback:', err?.message || err);
    // Be permissive: let Firebase send the OTP rather than blocking sign-in.
    return true;
  }
}


  // 🔹 Continue as Guest (anon sign-in + redirect)
  guestBtn?.addEventListener('click', async () => {
    try {
      guestBtn.disabled = true;
      const cred = await auth.signInAnonymously();
      // If already signed in (e.g., returning anon), no-op
      const dest = sessionStorage.getItem('postLoginRedirect') || '/';
      allowRedirect = true;
      if (isInIframe()) notifyParentLogin(cred.user?.uid);
      else window.location.replace(dest);
    } catch (e) {
      console.error(e);
      showToast('Could not continue as guest. Please try again.');
    } finally {
      guestBtn.disabled = false;
    }
  });

  // 💥 Clear any current session (esp. anonymous) before starting login.
// This prevents Firebase from trying to link the phone to an anon account.
async function prepareForLogin() {
  const u = auth.currentUser;
  if (!u) return;
  try {
    if (u.isAnonymous) {
      sessionStorage.setItem('hp_old_anon_uid', u.uid); // optional if you want to migrate guest data later
      await u.delete();  // preferred: removes the temp anon user
    } else {
      await auth.signOut();
    }
  } catch {
    // If delete fails (needs recent login), fall back to signOut.
    await auth.signOut();
  }
}


  // --- Send code ---
  sendCodeBtn.addEventListener('click', async () => {
  setSendBtnLoading(true);

  const e164 = normalizePhone(phoneInput.value);
  if (!e164) {
    setSendBtnLoading(false);
    alert('Please enter a valid US phone number.');
    return;
  }

  try {
    const exists = await phoneExistsInAuth(e164);
    if (!exists) {
      window.location.href = `signup.html?phone=${encodeURIComponent(e164)}`;
      return;
    }

    // 🔑 New: clear anon/other session so we do a clean sign-in (not a link)
    await prepareForLogin();

    if (!recaptchaVerifier) {
      recaptchaVerifier = new firebase.auth.RecaptchaVerifier('recaptcha-container', {
        size: 'invisible',
        callback: () => {},
        'expired-callback': () => { showSendBtn(); }
      });
      widgetId = await recaptchaVerifier.render();
    }

    await recaptchaVerifier.verify();
    confirmationResult = await auth.signInWithPhoneNumber(e164, recaptchaVerifier);

    showToast('Verification code sent!');
    hideSection(loginForm);
    showSection(codeSection);
    clearCodeBoxes();
    document.querySelector('#codeInputs .digit')?.focus();
    hideSendBtnCompletely();

    // (Web OTP API block unchanged)
  } catch (error) {
    alert('Error: ' + error.message);
    try { if (widgetId != null && window.grecaptcha) grecaptcha.reset(widgetId); } catch(_) {}
    showSendBtn();
  }
});


  // --- Pro account check ---
  async function isProAccountByUid(uid) {
    const doc = await db.collection('professionals').doc(uid).get();
    if (!doc.exists) return false;
    const data = doc.data() || {};
    return data.role === 'professional' || data.isPro === true || !!data.stripeAccountId;
  }

  // --- Code helpers & verification flow ---
  function getCodeInputs() {
    return Array.from(document.querySelectorAll('#codeInputs .digit'));
  }
  function getEnteredCode() {
    return getCodeInputs().map(i => i.value.replace(/\D/g, '').slice(0,1)).join('');
  }
  function fillCodeBoxes(code) {
    const digits = (code || '').replace(/\D/g,'').slice(0,6).split('');
    const inputs = getCodeInputs();
    inputs.forEach((inp, i) => inp.value = digits[i] || '');
    const nextIndex = Math.min(digits.length, 5);
    (inputs[nextIndex] || inputs[5]).focus();
  }
  function canVerifyNow() {
    return getEnteredCode().length === 6 && confirmationResult && !isVerifying;
  }

  async function migrateGuestDataIfAny(oldUid, newUid) {
    // NO-OP for link flow (UID stays same).
    // Kept here in case you ever need to copy guest data when a full sign-in occurs.
    // Example pattern:
    // await copyCollection(`/guests/${oldUid}/cart`, `/guests/${newUid}/cart`);
    return;
  }

  async function runVerificationFlow() {
  if (!canVerifyNow()) { showToast('Please enter the 6-digit code.'); return; }

  const code = getEnteredCode();
  isVerifying = true;
  verifyCodeBtn.disabled = true;

  try {
    allowRedirect = false;

    const verificationId = confirmationResult.verificationId;
    const phoneCred = firebase.auth.PhoneAuthProvider.credential(verificationId, code);

    const current = auth.currentUser;
    let finalUser = null;

    if (current && current.isAnonymous) {
      // Try to link anon → phone; if phone already belongs to an account, sign in to that instead.
      try {
        const linked = await current.linkWithCredential(phoneCred);
        finalUser = linked.user;
      } catch (e) {
        if (
          e?.code === 'auth/credential-already-in-use' ||
          e?.code === 'auth/account-exists-with-different-credential'
        ) {
          const signed = await auth.signInWithCredential(phoneCred);
          finalUser = signed.user;

          // optional guest data migration
          try {
            const oldAnon = sessionStorage.getItem('hp_old_anon_uid');
            if (oldAnon && oldAnon !== finalUser.uid) {
              await migrateGuestDataIfAny(oldAnon, finalUser.uid);
              sessionStorage.removeItem('hp_old_anon_uid');
            }
          } catch (_) {}
        } else {
          console.error(e);
          showToast('Verification failed. Please try again.');
          return;
        }
      }
    } else {
      // Normal sign-in path (this is the usual path after prepareForLogin())
      try {
        const cred = await confirmationResult.confirm(code);
        finalUser = cred.user;
      } catch (err) {
        if (err?.code === 'auth/invalid-verification-code' || err?.code === 'auth/code-expired') {
          showToast('That code is invalid or expired. Try again.');
        } else {
          showToast('Sign-in failed. Please try again.');
        }
        return;
      }
    }

    if (!finalUser) {
      showToast('Sign-in failed. Please try again.');
      resetToPhoneStep();
      return;
    }

    // Pro account guard
    let isPro = false;
    try { isPro = await isProAccountByUid(finalUser.uid); }
    catch (err) {
      await auth.signOut().catch(()=>{});
      showToast("We couldn't verify account type right now. Please try again.");
      resetToPhoneStep();
      return;
    }
    if (isPro) {
      await auth.signOut().catch(()=>{});
      showToast("This phone is registered as a Pro account and can't log in here.");
      resetToPhoneStep();
      return;
    }

    allowRedirect = true;
    showToast('Signed in!');
    if (isInIframe()) { notifyParentLogin(finalUser.uid); }
    else {
      const dest = sessionStorage.getItem('postLoginRedirect') || "account.html";
      window.location.replace(dest);
    }
  } finally {
    isVerifying = false;
    verifyCodeBtn.disabled = false;
  }
}


  // --- Typing, backspace, Enter, and PASTE handling ---
  const codeBoxes = getCodeInputs();

  codeBoxes.forEach((input, index, inputs) => {
    input.addEventListener('input', () => {
      input.value = input.value.replace(/\D/g, '').slice(0,1);
      if (input.value && index < inputs.length - 1) inputs[index + 1].focus();
      if (canVerifyNow()) runVerificationFlow();
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && input.value === '' && index > 0) inputs[index - 1].focus();
      if (e.key === 'Enter') { e.preventDefault(); runVerificationFlow(); }
    });
    input.addEventListener('paste', (e) => {
      const text = (e.clipboardData || window.clipboardData).getData('text') || '';
      const digits = text.replace(/\D/g,'').slice(0,6);
      if (!digits) return;
      e.preventDefault();
      fillCodeBoxes(digits);
      if (digits.length === 6 && canVerifyNow()) runVerificationFlow();
    });
  });

  codeInputsEl.addEventListener('paste', (e) => {
    const text = (e.clipboardData || window.clipboardData).getData('text') || '';
    const digits = text.replace(/\D/g,'').slice(0,6);
    if (!digits) return;
    e.preventDefault();
    fillCodeBoxes(digits);
    if (digits.length === 6 && canVerifyNow()) runVerificationFlow();
  });

  codeSection.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); runVerificationFlow(); }
  });

  verifyCodeBtn.addEventListener('click', runVerificationFlow);
});
