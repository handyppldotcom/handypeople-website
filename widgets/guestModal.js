// widgets/guestModal.js
export function showGuestConsentModal(opts = {}) {
  const {
    title = 'Continue as Guest?',
    message = 'You can chat without creating an account. We’ll create a temporary guest session so you don’t lose your messages.',
    confirmLabel = 'Continue as Guest',
    cancelLabel = 'Cancel',
    brand = '#10B981',
    brandDark = '#059669',
    // ✅ NEW: where to send users if they choose to sign in instead
    signInHref = '/signup.html',
  } = opts;

  // inject styles once
  if (!document.getElementById('hp-guest-css')) {
    const s = document.createElement('style');
    s.id = 'hp-guest-css';
    s.textContent = `
      .hp-guest-backdrop{position:fixed;inset:0;background:rgba(2,8,23,.55);
        backdrop-filter:saturate(140%) blur(6px);display:flex;align-items:center;justify-content:center;
        z-index:999999;opacity:0;pointer-events:none;transition:opacity .18s ease}
      .hp-guest-backdrop.show{opacity:1;pointer-events:auto}
      .hp-guest-card{width:min(420px,92vw);background:#fff;border-radius:16px;box-shadow:0 18px 50px rgba(2,8,23,.35);
        overflow:hidden;transform:translateY(8px) scale(.98);transition:transform .2s ease}
      .hp-guest-backdrop.show .hp-guest-card{transform:translateY(0) scale(1)}
      .hp-guest-head{padding:18px 20px;background:linear-gradient(135deg,var(--hp),var(--hp-dark));color:#fff;
        display:flex;align-items:center;gap:12px}
      .hp-guest-icon{width:34px;height:34px;border-radius:10px;background:rgba(255,255,255,.18);
        display:grid;place-items:center}
      .hp-guest-title{font:600 16px/1.2 Inter,system-ui,Segoe UI,Roboto,Arial}
      .hp-guest-body{padding:16px 20px;font:14px/1.5 Inter,system-ui,Segoe UI,Roboto,Arial;color:#0f172a}
      .hp-guest-actions{display:flex;gap:10px;padding:14px 16px;background:#f8fafc;border-top:1px solid #e2e8f0;
        justify-content:flex-end}
      .hp-btn{border:0;border-radius:12px;padding:10px 14px;cursor:pointer;font:600 14px/1 Inter,system-ui}
      .hp-btn-cancel{background:#fff;border:1px solid #e5e7eb;color:#111827}
      .hp-btn-confirm{background:var(--hp);color:#fff}
      .hp-btn-confirm:hover{background:var(--hp-dark)}
      @media (prefers-reduced-motion: reduce){
        .hp-guest-backdrop,.hp-guest-card{transition:none}
      }
    `;
    document.head.appendChild(s);
  }

  // build DOM
  const root = document.createElement('div');
  root.className = 'hp-guest-backdrop';
  root.setAttribute('role','dialog');
  root.setAttribute('aria-modal','true');
  root.style.setProperty('--hp', brand);
  root.style.setProperty('--hp-dark', brandDark);
  root.innerHTML = `
    <div class="hp-guest-card" tabindex="-1">
      <div class="hp-guest-head">
        <div class="hp-guest-icon" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
            <path d="M21 12c0 4.97-4.03 9-9 9-1.5 0-2.91-.36-4.15-1L3 21l1-4.85A8.97 8.97 0 0 1 3 12C3 7.03 7.03 3 12 3s9 4.03 9 9Z" stroke="white" stroke-width="1.6"/><path d="M8 12.5l2.5 2.5L16 9.5" stroke="white" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </div>
        <div class="hp-guest-title">${title}</div>
      </div>
      <div class="hp-guest-body">${message}</div>
      <div class="hp-guest-actions">
        <button class="hp-btn hp-btn-cancel" data-cancel>${cancelLabel}</button>
        <button class="hp-btn hp-btn-confirm" data-confirm>${confirmLabel}</button>
      </div>
    </div>
  `;
  document.body.appendChild(root);

  // focus trap
  const confirmBtn = root.querySelector('[data-confirm]');
  const cancelBtn  = root.querySelector('[data-cancel]');
  const card       = root.querySelector('.hp-guest-card');
  const focusables = [cancelBtn, confirmBtn];
  let lastFocus = document.activeElement;

  function open() {
    requestAnimationFrame(() => {
      root.classList.add('show');
      confirmBtn.focus();
    });
  }

  function close(answer) {
    root.classList.remove('show');
    setTimeout(() => {
      root.remove();
      lastFocus && lastFocus.focus?.();
      resolver(answer);
    }, 150);
  }

  // ✅ NEW: redirect to unified auth page
  function goSignIn() {
    root.classList.remove('show');
    setTimeout(() => {
      root.remove();
      // resolve as "declined guest" for callers that care
      resolver(false);
      window.location.href = signInHref;
    }, 150);
  }

  function onKey(e){
    if (e.key === 'Escape') { e.preventDefault(); close(false); }
    if (e.key === 'Tab') {
      const idx = focusables.indexOf(document.activeElement);
      if (e.shiftKey && (idx <= 0)) { e.preventDefault(); focusables[focusables.length-1].focus(); }
      if (!e.shiftKey && (idx === focusables.length-1)) { e.preventDefault(); focusables[0].focus(); }
    }
    if (e.key === 'Enter' && document.activeElement === confirmBtn) {
      e.preventDefault(); close(true);
    }
  }

  // interactions
  confirmBtn.addEventListener('click', () => close(true));
  // ✅ changed: cancel now redirects
  cancelBtn.addEventListener('click', () => goSignIn());
  // clicking backdrop still just closes (no redirect)
  root.addEventListener('click', (e) => { if (e.target === root) close(false); });
  card.addEventListener('keydown', onKey);

  open();

  // promise
  let resolver;
  return new Promise((res) => { resolver = res; });
}
