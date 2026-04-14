// widgets/accountHeader.js

import { auth, db } from './firebase/firebaseInit.js';

import {
  collection,
  doc,
  getDocs,
  onSnapshot
} from 'https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js';


import {
  onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js';

/* -------------------- Currency state -------------------- */

const STORAGE_KEY_CURRENCY = 'selectedCurrency';

const STORAGE_KEY_BTC_RATE  = 'hp_btc_usd';
const STORAGE_KEY_XRP_RATE  = 'hp_xrp_usd';
const STORAGE_KEY_ETH_RATE  = 'hp_eth_usd';
const STORAGE_KEY_USDC_RATE = 'hp_usdc_usd';

let currentCurrency = localStorage.getItem(STORAGE_KEY_CURRENCY) || 'USD'; // 'USD' | 'USDC' | 'BTC' | 'ETH' | 'XRP'

let currentBtcUsd  = parseFloat(localStorage.getItem(STORAGE_KEY_BTC_RATE))  || null;
let currentXrpUsd  = parseFloat(localStorage.getItem(STORAGE_KEY_XRP_RATE))  || null;
let currentEthUsd  = parseFloat(localStorage.getItem(STORAGE_KEY_ETH_RATE))  || null;
// USDC stablecoin ~1 USD
let currentUsdcUsd = parseFloat(localStorage.getItem(STORAGE_KEY_USDC_RATE)) || 1;

/* ---- helper: map currency -> logo path ---- */

function getCurrencyIconSrc(code) {
  switch (code) {
    case 'BTC':  return '/images/BTC_logo.png';
    case 'ETH':  return '/images/ETH_logo.png';
    case 'XRP':  return '/images/XRP_logo.png';
    case 'USDC': return '/images/USDC_logo.png';
    case 'USD':
    default:     return '/images/USD_logo.png';
  }
}

/* ---- broadcast to pages ---- */

function dispatchCurrencyEvent() {
  window.dispatchEvent(
    new CustomEvent('hp-currency-changed', {
      detail: {
        currency: currentCurrency,
        btcUsd:  currentBtcUsd  || null,
        xrpUsd:  currentXrpUsd  || null,
        ethUsd:  currentEthUsd  || null,
        usdcUsd: currentUsdcUsd || 1
      }
    })
  );
}

/* ---- live rate fetchers ---- */

async function fetchBtcUsdRate() {
  try {
    const res = await fetch(
      'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd'
    );
    const data = await res.json();
    const rate = data?.bitcoin?.usd;
    if (typeof rate === 'number' && rate > 0) {
      currentBtcUsd = rate;
      localStorage.setItem(STORAGE_KEY_BTC_RATE, String(rate));
    }
  } catch (err) {
    console.error('Failed to fetch BTC/USD rate', err);
  } finally {
    dispatchCurrencyEvent();
  }
}

async function fetchXrpUsdRate() {
  try {
    const res = await fetch(
      'https://api.coingecko.com/api/v3/simple/price?ids=ripple&vs_currencies=usd'
    );
    const data = await res.json();
    const rate = data?.ripple?.usd;
    if (typeof rate === 'number' && rate > 0) {
      currentXrpUsd = rate;
      localStorage.setItem(STORAGE_KEY_XRP_RATE, String(rate));
    }
  } catch (err) {
    console.error('Failed to fetch XRP/USD rate', err);
  } finally {
    dispatchCurrencyEvent();
  }
}

async function fetchEthUsdRate() {
  try {
    const res = await fetch(
      'https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=usd'
    );
    const data = await res.json();
    const rate = data?.ethereum?.usd;
    if (typeof rate === 'number' && rate > 0) {
      currentEthUsd = rate;
      localStorage.setItem(STORAGE_KEY_ETH_RATE, String(rate));
    }
  } catch (err) {
    console.error('Failed to fetch ETH/USD rate', err);
  } finally {
    dispatchCurrencyEvent();
  }
}

function startClientNameListener() {
  onAuthStateChanged(auth, (user) => {
    if (!user) return;

    const clientRef = doc(db, 'clients', user.uid);

    onSnapshot(clientRef, (snap) => {
      if (!snap.exists()) return;

      const data = snap.data() || {};
      const first =
        String(data?.identity?.firstName || data?.firstName || '').trim();

      // do whatever you need with it:
      // 1) store globally
      window.HP_CLIENT_FIRST_NAME = first;

      // 2) optionally store for other pages
      if (first) localStorage.setItem('hp_first_name', first);
    });
  });
}


/* ---- central setter ---- */

function setCurrency(newCurrency) {
  if (!newCurrency || newCurrency === currentCurrency) return;

  currentCurrency = newCurrency;
  localStorage.setItem(STORAGE_KEY_CURRENCY, newCurrency);
  // this is what joblist.html reads
  localStorage.setItem('hp_currency', newCurrency);

  const currencyLabel = document.getElementById('currencyLabel');
  const currencyIcon  = document.getElementById('currencyIcon');

  if (currencyLabel) currencyLabel.textContent = newCurrency;
  if (currencyIcon) {
    currencyIcon.src = getCurrencyIconSrc(newCurrency);
    currencyIcon.alt = newCurrency;
  }

  if (newCurrency === 'BTC') {
    fetchBtcUsdRate();
  } else if (newCurrency === 'XRP') {
    fetchXrpUsdRate();
  } else if (newCurrency === 'ETH') {
    fetchEthUsdRate();
  } else if (newCurrency === 'USDC') {
    currentUsdcUsd = 1;
    localStorage.setItem(STORAGE_KEY_USDC_RATE, '1');
    dispatchCurrencyEvent();
  } else {
    // USD
    dispatchCurrencyEvent();
  }
}

/* -------------------- DOM setup -------------------- */

document.addEventListener('DOMContentLoaded', () => {
  console.log('accountHeader.js loaded');

  const accountHeaderHTML = `
  <div class="accountHeader-inner">

    <!-- Left: mobile hamburger -->
    <div class="hp-mobile-actions">
      <button class="hp-hamburger" id="hpHamburger" aria-label="Open menu">
        <span></span>
      </button>
    </div>

    <div class="left-spacer"></div>

    <div class="search-bar">
      <span>&#128269;</span>
      <input
        type="search"
        id="search"
        placeholder="Search services"
        readonly
        onfocus="this.removeAttribute('readonly'); setTimeout(() => this.select(), 0);"
        autocomplete="off"
        autocorrect="off"
        autocapitalize="off"
        spellcheck="false"
      />
      <div id="searchDropdown" class="search-dropdown" style="display:none;"></div>
    </div>

    <div class="right-spacer"></div>

    <div class="currency-cart-wrapper" id="currencyCartWrapper" style="display:none;">
      <div class="currency-dropdown">
        <button class="currency-toggle" id="currencyToggle">
          <img id="currencyIcon" class="currency-icon" src="${getCurrencyIconSrc(currentCurrency)}" alt="${currentCurrency}">
          <span id="currencyLabel">${currentCurrency}</span>
          <i class="fas fa-chevron-down"></i>
        </button>
        <div class="currency-menu" id="currencyMenu">
          <div data-currency="USD">
            <img class="currency-icon" src="/images/USD_logo.png" alt="USD"> USD
          </div>
          <div data-currency="USDC">
            <img class="currency-icon" src="/images/USDC_logo.png" alt="USDC"> USDC
          </div>
          <div data-currency="BTC">
            <img class="currency-icon" src="/images/BTC_logo.png" alt="BTC"> BTC
          </div>
          <div data-currency="ETH">
            <img class="currency-icon" src="/images/ETH_logo.png" alt="ETH"> ETH
          </div>
          <div data-currency="XRP">
            <img class="currency-icon" src="/images/XRP_logo.png" alt="XRP"> XRP
          </div>
        </div>
      </div>

      <a href="booking.html" class="cart-btn">
        <span class="cart-label">Cart</span>
        <div class="cart-icon-wrapper">
          <i class="fas fa-shopping-cart"></i>
          <span class="cart-badge" id="cart-badge" style="display:none;">0</span>
        </div>
      </a>
    </div>

  </div>
`;

  const accountHeaderContainer = document.createElement('div');
  accountHeaderContainer.classList.add('accountHeader');
  accountHeaderContainer.innerHTML = accountHeaderHTML;
  document.body.prepend(accountHeaderContainer);

  const currencyLabel   = document.getElementById('currencyLabel');
  const currencyIcon    = document.getElementById('currencyIcon');
  const currencyMenu    = document.getElementById('currencyMenu');
  const currencyToggle  = document.getElementById('currencyToggle');

  if (currencyLabel && currencyIcon) {
    currencyLabel.textContent = currentCurrency;
    currencyIcon.src = getCurrencyIconSrc(currentCurrency);
    currencyIcon.alt = currentCurrency;
  }

  if (currencyToggle && currencyMenu) {
    currencyToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      currencyMenu.classList.toggle('show');
    });

    document.querySelectorAll('.currency-menu div').forEach((item) => {
      item.addEventListener('click', (e) => {
        const selected = e.currentTarget.getAttribute('data-currency');
        setCurrency(selected);
        currencyMenu.classList.remove('show');
      });
    });

    document.addEventListener('click', () => currencyMenu.classList.remove('show'));
  }

  onAuthStateChanged(auth, (user) => {
    const wrapper = document.getElementById('currencyCartWrapper');
    if (wrapper) wrapper.style.display = user ? 'flex' : 'none';
  });

  const searchInput = document.getElementById('search');
  if (searchInput) searchInput.addEventListener('input', filterCategories);

  loadAccountServices();
startCartBadgeListener();
startClientNameListener();


  // Initial fetch / broadcast
  if (currentCurrency === 'BTC') {
    fetchBtcUsdRate();
  } else if (currentCurrency === 'XRP') {
    fetchXrpUsdRate();
  } else if (currentCurrency === 'ETH') {
    fetchEthUsdRate();
  } else if (currentCurrency === 'USDC') {
    currentUsdcUsd = 1;
    localStorage.setItem(STORAGE_KEY_USDC_RATE, '1');
    dispatchCurrencyEvent();
  } else {
    dispatchCurrencyEvent();
  }

  // Auto-refresh active crypto rate every 60s
  setInterval(() => {
    if (currentCurrency === 'BTC') {
      fetchBtcUsdRate();
    } else if (currentCurrency === 'XRP') {
      fetchXrpUsdRate();
    } else if (currentCurrency === 'ETH') {
      fetchEthUsdRate();
    }
  }, 60000);
});

/* -------------------- Cart badge -------------------- */

function startCartBadgeListener() {
  onAuthStateChanged(auth, (user) => {
    const badge = document.getElementById('cart-badge');
    if (!badge) return;

    if (!user) {
      badge.style.display = 'none';
      return;
    }

    const cartRef = collection(db, 'clients', user.uid, 'cart_info');

    onSnapshot(cartRef, (snapshot) => {
      let count = 0;
      snapshot.forEach((d) => {
        if (d.id !== 'metadata') count++;
      });
      if (count > 0) {
        badge.style.display = 'block';
        badge.textContent = String(count);
      } else {
        badge.style.display = 'none';
      }
    });
  });
}

/* -------------------- Search data (unchanged) -------------------- */

let accountServices = [];

async function loadAccountServices() {
  try {
    const servicesSnap = await getDocs(collection(db, 'services'));
    const jobs = [];

    const jobFetches = servicesSnap.docs.map(async (serviceDoc) => {
      const jobsCol = collection(db, 'services', serviceDoc.id, 'Jobs');
      const jobSnap = await getDocs(jobsCol);
      jobSnap.forEach((jobDoc) => {
        const jobData = jobDoc.data();
        jobs.push({
          title: jobData.title || jobDoc.id,
          shortDescription: jobData.shortDescription || '',
          averagePrice: jobData.averagePrice || '',
          duration: jobData.duration || '',
          longDescription: jobData.longDescription || 'No description available.',
          categoryName: serviceDoc.id
        });
      });
    });

    await Promise.all(jobFetches);
    accountServices = jobs;
    console.log('Loaded services into header:', accountServices.length);
  } catch (err) {
    console.error('Failed to load header services:', err);
  }
}

function filterCategories() {
  const inputEl  = document.getElementById('search');
  const dropdown = document.getElementById('searchDropdown');
  if (!inputEl || !dropdown) return;

  const input = inputEl.value.toLowerCase();
  dropdown.innerHTML = '';
  dropdown.style.display = 'none';
  if (!input) return;

  const filtered = accountServices.filter(s => s.title.toLowerCase().includes(input));

  if (filtered.length === 0) {
    dropdown.innerHTML = '<div style="padding:10px;color:#888;">No results found</div>';
    dropdown.style.display = 'block';
    return;
  }

  filtered.forEach((service, index) => {
    const item = document.createElement('div');
    const regex = new RegExp(input, 'gi');
    const highlighted = service.title.replace(regex, m => `<strong>${m}</strong>`);
    item.innerHTML = `${highlighted}`;
    item.classList.add('dropdown-item');
    item.dataset.index = String(index);
    item.tabIndex = 0;
    item.addEventListener('click', () => handleServiceClick(service));
    item.addEventListener('mouseover', () => item.classList.add('hovered'));
    item.addEventListener('mouseout',  () => item.classList.remove('hovered'));
    dropdown.appendChild(item);
  });

  dropdown.style.display = 'block';

  let activeIndex = -1;
  inputEl.onkeydown = (e) => {
    const items = dropdown.querySelectorAll('.dropdown-item');
    if (e.key === 'ArrowDown') {
      activeIndex = (activeIndex + 1) % items.length;
      updateFocus(items, activeIndex);
    } else if (e.key === 'ArrowUp') {
      activeIndex = (activeIndex - 1 + items.length) % items.length;
      updateFocus(items, activeIndex);
    } else if (e.key === 'Enter' && activeIndex >= 0) {
      items[activeIndex].click();
    }
  };

  document.addEventListener('click', (e) => {
    if (!dropdown.contains(e.target) && e.target !== inputEl) {
      dropdown.style.display = 'none';
    }
  }, { once: true });
}

function updateFocus(items, index) {
  items.forEach((item, i) => {
    item.classList.toggle('hovered', i === index);
    if (i === index) item.focus();
  });
}

async function handleServiceClick(service) {
  const user = auth.currentUser;
  if (!user) {
  alert('Please sign in first.');
  window.location.href = 'signup.html';
  return;
}


  const cartInfoCol = collection(db, 'clients', user.uid, 'cart_info');
  const cartInfoSnap = await getDocs(cartInfoCol);

  let existingCategoryName = null;
  cartInfoSnap.forEach((docSnap) => {
    if (docSnap.id === 'metadata') {
      existingCategoryName = docSnap.data()?.categoryName || null;
    }
  });

  if (existingCategoryName && existingCategoryName !== service.categoryName) {
    const modal   = document.getElementById('categoryModal');
    const message = document.getElementById('categoryModalMessage');
    if (message) {
      message.innerHTML = `
        You currently have services for a <strong>${existingCategoryName} Professional</strong> in your cart.
        <br><br>
        To add more services, they must also be for a <strong>${existingCategoryName} Professional</strong>.
        <br><br>
        To switch categories, complete your current checkout or remove existing items first.
      `;
    }
    const browseBtn = document.getElementById('browseCategoryBtn');
    if (browseBtn) {
      browseBtn.onclick = () => {
        const encodedCategory = encodeURIComponent(existingCategoryName);
        window.location.href = `jobCategory.html?category=${encodedCategory}`;
      };
    }
    if (modal) modal.style.display = 'block';
    return;
  }

  localStorage.setItem('hp_selected_job', JSON.stringify(service));
  localStorage.removeItem('hp_questions');
  window.location.href = 'details.html';
}

export { loadAccountServices };