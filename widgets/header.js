// widgets/header.js
import { app, auth, db } from './firebase/firebaseInit.js';
import { onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js';
import { doc, getDoc, collection, onSnapshot } from 'https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js';

document.addEventListener('DOMContentLoaded', () => {
  console.log('header.js loaded');

  const headerContainer = document.createElement('div');

  onAuthStateChanged(auth, async (user) => {
    // 👇 only consider "logged in" if NOT anonymous
    const isLoggedIn = !!(user && !user.isAnonymous);

    let firstName = 'User';
    let cartCount = 0;

    if (isLoggedIn) {
      try {
        // fetch client name
        const userSnap = await getDoc(doc(db, 'clients', user.uid));
        if (userSnap.exists()) {
  const data = userSnap.data() || {};
  firstName = (data?.identity?.firstName || data?.firstName || 'User');
}


        // live cart badge count
        const cartRef = collection(db, 'clients', user.uid, 'cart_info');
        onSnapshot(cartRef, (snapshot) => {
          let count = 0;
          snapshot.forEach(d => { if (d.id !== 'metadata') count++; });
          const badgeEl = document.querySelector('.cart-count');
          if (!badgeEl) return;
          if (count > 0) { badgeEl.style.display = 'inline-block'; badgeEl.textContent = String(count); }
          else { badgeEl.style.display = 'none'; }
        });
      } catch (e) {
        console.error('Header data load failed:', e);
      }
    }

    const savedCurrency = localStorage.getItem('selectedCurrency') || 'USD';

    const currencyDropdownHTML = `
      <div class="currency-dropdown">
        <button class="currency-toggle" id="currencyToggle">
          🇺🇸 <span id="currencyLabel">${savedCurrency}</span>
          <i class="fas fa-chevron-down"></i>
        </button>
        <div class="currency-menu" id="currencyMenu">
          <div data-currency="USD">🇺🇸 USD</div>
          <div data-currency="BTC">₿ BTC</div>
          <div data-currency="ETH">Ξ ETH</div>
        </div>
      </div>
    `;

    const cartButtonHTML = `
      <a href="/booking.html" class="cart-btn">
        <span class="cart-label">Cart</span>
        <div class="cart-icon-wrapper">
          <i class="fas fa-shopping-cart"></i>
          <span class="cart-count" style="display:none;">${cartCount}</span>
        </div>
      </a>
    `;

    const headerHTML = `
      <header>
        <div class="container header-bar">
          <div class="logo-container">
            <a href="/" class="logo-link">
              <img src="/images/HPICON.png" class="logo" alt="Logo" />
            </a>
            <a href="/services.html" class="all-services-btn">All Services</a>
            <a href="/contact.html" class="help-btn">Help</a>
          </div>

          <div class="nav-wrapper">
            <nav class="nav">
              <ul>
                ${!isLoggedIn ? `<li><a href="/proInfo.html" class="pro-clean">I’m a Pro</a></li>` : ''}
              </ul>
            </nav>
            <div class="auth-buttons">
              ${
                isLoggedIn
                  ? `
                    ${currencyDropdownHTML}
                    <div class="greeting-wrap">
                      <div class="user-dropdown">
                        <button class="user-toggle" id="userToggle">Hi, ${firstName}</button>
                        <div class="user-menu" id="userMenu">
                          <a href="/account.html"><i class="fas fa-home"></i> Home</a>
                          <button id="signOutBtn"><i class="fas fa-sign-out-alt"></i> Sign Out</button>
                        </div>
                      </div>
                    </div>
                    ${cartButtonHTML}
                  `
                  : `
  <a href="/signup.html" class="auth-btn">Login</a>

                  `
              }
            </div>
          </div>
        </div>
      </header>
    `;

    headerContainer.innerHTML = headerHTML;
    // Reusing the same node prevents duplicates on state changes
    if (!headerContainer.isConnected) document.body.prepend(headerContainer);

    // wire up dropdowns & signout
    setTimeout(() => {
      const userToggle     = document.getElementById('userToggle');
      const userMenu       = document.getElementById('userMenu');
      const signOutBtn     = document.getElementById('signOutBtn');
      const currencyMenu   = document.getElementById('currencyMenu');
      const currencyToggle = document.getElementById('currencyToggle');

      if (currencyToggle) {
        currencyToggle.addEventListener('click', (e) => {
          e.stopPropagation();
          currencyMenu?.classList.toggle('show');
        });
      }

      if (userToggle) {
        userToggle.addEventListener('click', (e) => {
          e.stopPropagation();
          userMenu?.classList.toggle('show');
        });
      }

      if (signOutBtn) {
        signOutBtn.addEventListener('click', async () => {
          try { await signOut(auth); window.location.href = '/'; }
          catch (err) { console.error('Sign out failed:', err); }
        });
      }

      document.addEventListener('click', () => {
        currencyMenu?.classList.remove('show');
        userMenu?.classList.remove('show');
      });
    }, 0);
  });
});
