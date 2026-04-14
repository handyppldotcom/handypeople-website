// widgets/accountSidebar.js  — FULL REPLACEMENT

// ✅ Use the same initialized instances everywhere
import { app, auth, db } from './firebase/firebaseInit.js';

// ✅ Match the site SDK version (10.8.1)
import { doc, getDoc } from 'https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js';
import { signOut }      from 'https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js';

export async function loadAccountSidebar(uid, email) {
  const container = document.getElementById('sidebar-container');
  if (!container) return;

  // --- Determine if this is a "real" signed-in client vs anon/guest ---
  const user = auth?.currentUser || null;
  const isRealClient = !!(
    user &&
    !user.isAnonymous &&
    (
      user.email || email || (Array.isArray(user.providerData) && user.providerData.length > 0)
    )
  );

  let clientName = isRealClient ? 'Loading…' : 'Sign In';
  let clientEmail = isRealClient ? (email || user?.email || '') : '';

  // Only attempt to read profile data for real clients
  if (isRealClient && (uid || user?.uid)) {
    try {
      const realUid = uid || user.uid;
      const clientSnap = await getDoc(doc(db, 'clients', realUid));
      if (clientSnap.exists()) {
        const data = clientSnap.data() || {};
        clientName = `${data.firstName || ''} ${data.lastName || ''}`.trim() || 'Guest';
      } else {
        // No profile doc yet, but still a real auth user
        clientName = 'My Account';
      }
    } catch (err) {
      console.error('Sidebar fetch failed:', err);
      clientName = 'My Account';
    }
  }

  // --- Screen title from path ---
  const path = window.location.pathname;
  let screenTitle = 'My Account';
  if (path.includes('account.html')) screenTitle = 'Home';
  else if (path.includes('jobs.html')) screenTitle = 'Bookings';
  else if (path.includes('inbox.html')) screenTitle = 'Inbox';
  else if (path.includes('joblist.html')) screenTitle = 'Services';
  else if (path.includes('myPros.html')) screenTitle = 'My Pros';
  else if (path.includes('myPayments.html')) screenTitle = 'My Payments';
  else if (path.includes('reset-password.html')) screenTitle = 'Reset Password';
  else if (path.includes('connect.html')) screenTitle = 'Connect with Us';
  else if (path.includes('application.html')) screenTitle = 'Application';
  else if (path.includes('about.html')) screenTitle = 'About Handy People LLC';
  else if (path.includes('contact.html')) screenTitle = 'Contact Us';

  const userHref = isRealClient ? 'editAccount.html' : 'login.html';

  const sidebar = `
    <div class="sidebar-inner">
      <div class="top-section">
        <div class="screen-title">
          <h2>${screenTitle}</h2>
        </div>

        <a href="${userHref}" class="sidebar-link client-button user-button" id="userButtonLink" aria-label="Account">
          <div class="client-info-inner">
            <div class="client-name">${clientName}</div>
            <div class="client-email">${clientEmail}</div>
          </div>
        </a>

        <div class="nav-section">
          <ul>
            <li><a href="account.html" class="sidebar-link">🏠 Home</a></li>
            <li><a href="jobs.html" class="sidebar-link">📅 Bookings</a></li>
            <li><a href="inbox.html" class="sidebar-link">📬 Inbox</a></li>
            <li><a href="myPros.html" class="sidebar-link">👷 My Pros</a></li>
            <li><a href="myPayments.html" class="sidebar-link">💳 My Payments</a></li>
            <li class="dropdown">
              <button class="sidebar-link dropdown-toggle" id="servicesToggle">🛠️ Services</button>
              <div class="dropdown-content" id="servicesDropdown">
                <a href="joblist.html#search-all" class="sidebar-link">🔍 Search All Services</a>
                <a href="category.html#search-category" class="sidebar-link">📂 Search by Category</a>
              </div>
            </li>
          </ul>
        </div>
      </div>

      <div class="support-footer">
        <div class="support-links">
          <ul>
            <li><a href="connect.html" class="sidebar-link">Connect with Us</a></li>
            <li><a href="pwReset.html" class="sidebar-link">Reset Password</a></li>
            <li><a href="contact.html" class="sidebar-link">Contact Us</a></li>
            <li><a href="about.html" class="sidebar-link">About Handy People LLC</a></li>
            <li><a href="#" id="applicationBtn" class="sidebar-link">Application</a></li>
          </ul>
        </div>

        <div class="signout-footer">
          ${isRealClient ? `<a href="#" id="signOutBtn" class="sidebar-link">Sign Out</a>` : ''}
        </div>
      </div>
    </div>
  `;

  container.innerHTML = sidebar;

  // Extra guard: if someone manages to render a real name while still anon, force login on click
  const userBtn = document.getElementById('userButtonLink');
  if (userBtn) {
    userBtn.addEventListener('click', (e) => {
      // Runtime check (belt & suspenders)
      const u = auth?.currentUser || null;
      const reallyReal = !!(u && !u.isAnonymous && (u.email || (u.providerData && u.providerData.length)));
      if (!reallyReal) {
        e.preventDefault();
        window.location.href = 'login.html';
      }
    });
  }

  // highlight current page
  if (!path.includes('proProfile.html')) {
    const currentPage = path.split('/').pop();
    document.querySelectorAll('.sidebar-link').forEach(link => {
      const href = link.getAttribute('href');
      if (!link.classList.contains('user-button') && href && href === currentPage) {
        link.classList.add('active');
      }
    });
  }

  // sign out
  const signOutBtn = document.getElementById('signOutBtn');
  if (signOutBtn) {
    signOutBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      try {
        await signOut(auth);
        window.location.href = 'index.html';
      } catch (err) {
        console.error('Sign out failed:', err);
      }
    });
  }

  // services dropdown
  const servicesToggle    = document.getElementById('servicesToggle');
  const servicesDropdown  = document.getElementById('servicesDropdown');
  const dropdown          = servicesToggle?.closest('.dropdown');
  let dropdownLocked = false;

  if (servicesToggle && servicesDropdown && dropdown) {
    servicesToggle.addEventListener('click', (e) => {
      e.preventDefault();
      dropdownLocked = !dropdownLocked;
      servicesDropdown.classList.toggle('show', dropdownLocked);
      if (!dropdownLocked) servicesDropdown.style.display = 'none';
    });

    dropdown.addEventListener('mouseenter', () => {
      if (!dropdownLocked) servicesDropdown.style.display = 'flex';
    });

    dropdown.addEventListener('mouseleave', () => {
      if (!dropdownLocked) servicesDropdown.style.display = 'none';
    });
  }

  // mobile UI bits…
  if (!document.getElementById('hamburger-btn')) {
    const hamburgerBtn = document.createElement('button');
    hamburgerBtn.id = 'hamburger-btn';
    hamburgerBtn.innerHTML = '☰';
    document.body.appendChild(hamburgerBtn);
  }
  if (!document.getElementById('overlay')) {
    const overlay = document.createElement('div');
    overlay.id = 'overlay';
    overlay.className = 'overlay';
    document.body.appendChild(overlay);
  }
  const hamburgerBtn = document.getElementById('hamburger-btn');
  const overlayEl    = document.getElementById('overlay');
  const sidebarEl    = document.getElementById('sidebar-container');

  if (hamburgerBtn && overlayEl && sidebarEl) {
    hamburgerBtn.addEventListener('click', () => {
      sidebarEl.classList.toggle('show');
      overlayEl.classList.toggle('show');
      document.body.classList.toggle('sidebar-expanded');
    });
    overlayEl.addEventListener('click', () => {
      sidebarEl.classList.remove('show');
      overlayEl.classList.remove('show');
      document.body.classList.remove('sidebar-expanded');
    });
  }

  // “Application” WIP tip (unchanged)
  const appBtn = document.getElementById('applicationBtn');
  if (appBtn) {
    let tip = document.getElementById('applicationWipTip');
    if (!tip) {
      tip = document.createElement('div');
      tip.id = 'applicationWipTip';
      tip.style.position = 'absolute';
      tip.style.display = 'none';
      tip.style.zIndex = '9999';
      tip.style.background = '#0f172a';
      tip.style.color = '#fff';
      tip.style.padding = '6px 10px';
      tip.style.fontSize = '12px';
      tip.style.borderRadius = '8px';
      tip.style.boxShadow = '0 6px 18px rgba(0,0,0,.18)';
      tip.style.pointerEvents = 'none';
      tip.textContent = 'Work In Progress';
      document.body.appendChild(tip);
    }
    let hideTimer = null;
    const showTip = () => {
      const rect = appBtn.getBoundingClientRect();
      tip.style.left = `${rect.right + 10 + window.scrollX}px`;
      tip.style.top  = `${rect.top + rect.height / 2 + window.scrollY}px`;
      tip.style.transform = 'translateY(-50%)';
      tip.style.display = 'block';
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => { tip.style.display = 'none'; }, 2000);
    };
    appBtn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); showTip(); });
    const hideTip = () => { tip.style.display = 'none'; };
    window.addEventListener('scroll', hideTip, { passive: true });
    window.addEventListener('resize', hideTip);
    document.addEventListener('click', (e) => { if (e.target !== appBtn) hideTip(); });
  }
}
