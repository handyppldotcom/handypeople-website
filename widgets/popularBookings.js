// widgets/popularBookings.js — DROP-IN (matches your CSS)
import { app, db } from '/widgets/firebase/firebaseInit.js';
import {
  getDocs, collectionGroup, query, where, limit
} from 'https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js';
import {
  getStorage, ref, getDownloadURL
} from 'https://www.gstatic.com/firebasejs/10.8.1/firebase-storage.js';

const storage = getStorage(app);

// choose best image field (http url first, else storage path)
function pickRawImageValue(d) {
  if (!d || typeof d !== 'object') return null;
  const direct = ['imageUrl','imageURL','image','photoUrl','thumbnailUrl','coverUrl','primaryImageUrl','url'];
  for (const k of direct) {
    const v = d[k];
    if (typeof v === 'string' && /^https?:\/\//i.test(v)) return v;
  }
  const arrays = ['images','photos','gallery','thumbnails'];
  for (const k of arrays) {
    const arr = d[k];
    if (Array.isArray(arr)) {
      const hit = arr.find(x => typeof x === 'string' && /^https?:\/\//i.test(x));
      if (hit) return hit;
    }
  }
  const storageFields = ['storagePath','imagePath','path','imageUrl','imageURL','image','photoUrl','thumbnailUrl','coverPath','primaryImagePath'];
  for (const k of storageFields) {
    const v = d[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  for (const k of arrays) {
    const arr = d[k];
    if (Array.isArray(arr)) {
      const hit = arr.find(x => typeof x === 'string' && x.trim());
      if (hit) return hit.trim();
    }
  }
  return null;
}

async function resolveImageURL(d) {
  const raw = pickRawImageValue(d);
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  try {
    const r = ref(storage, raw);           // supports gs:// and relative paths
    return await getDownloadURL(r);
  } catch {
    return null;
  }
}

function svgFallback(title='Service') {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='640' height='360'>
    <defs><linearGradient id='g' x1='0' x2='1' y1='0' y2='1'>
      <stop offset='0%' stop-color='#34d399'/><stop offset='100%' stop-color='#10b981'/>
    </linearGradient></defs>
    <rect width='100%' height='100%' fill='url(#g)'/>
    <text x='50%' y='50%' dominant-baseline='middle' text-anchor='middle'
      font-family='Inter, Poppins, Arial' font-size='28' fill='white'>${(title||'').slice(0,24)}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export async function populateBookings() {
  const container = document.getElementById('popularServices');
  if (!container) return;

  container.innerHTML = '<div class="loading">Loading…</div>';

  try {
    const q = query(
      collectionGroup(db, 'Jobs'),          // change to 'jobs' if your collection is lowercase
      where('isPopular', '==', true),
      limit(4)                              // exactly 4 to match your grid
    );

    const snap = await getDocs(q);
    if (snap.empty) {
      container.innerHTML = '<div class="empty">No popular services yet.</div>';
      return;
    }

    const cards = await Promise.all(snap.docs.map(async (docSnap) => {
      const d = docSnap.data();
      const title = d.title || 'Service';
      const price = d.priceRange || (d.averagePrice ? `$${d.averagePrice}+` : '');
      const img = await resolveImageURL(d) || svgFallback(title);

      const el = document.createElement('div');
      el.className = 'booking-card-item';
      el.style.backgroundImage = `url('${img}')`;
      el.innerHTML = `
        <div class="info">
          <h4>${title}</h4>
          <p>${price}</p>
        </div>
      `;

      el.addEventListener('click', async (e) => {
  e.preventDefault();

  // Build the payload you already save
  const service = {
    title: d.title || '',
    shortDescription: d.shortDescription || '',
    longDescription: d.longDescription || '',
    duration: d.duration || '',
    averagePrice: d.averagePrice || '',
    categoryName: d.categoryName || '',
    jobId: docSnap.id
  };

  try {
    // Prefer the global gate (defined in index.html)
    if (typeof window.hpEnsureAuthOrGuest === 'function') {
      await window.hpEnsureAuthOrGuest();
    } else {
      // Fallback (optional): inline gate if the global isn’t available
      const [{ auth }] = await Promise.all([
        import('/widgets/firebase/firebaseInit.js'),
      ]);
      if (!auth.currentUser) {
        const { showGuestConsentModal } = await import('/widgets/guestModal.js');
        const { signInAnonymously } = await import('https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js');
        const ok = await showGuestConsentModal({
          title: 'Continue as Guest?',
          message: "You can browse and book without creating an account. We'll create a temporary guest session so your choices stick.",
          confirmLabel: 'Continue as Guest',
          cancelLabel: 'Sign In Instead',
          brand: '#10B981',
          brandDark: '#059669',
        });
        if (!ok) return; // user declined
        await signInAnonymously(auth);
      }
    }

    // Proceed to details
    localStorage.setItem('hp_selected_job', JSON.stringify(service));
    localStorage.removeItem('hp_questions');
    window.location.href = 'details.html';
  } catch (err) {
    if (err?.message === 'guest-declined') return; // user said no
    console.error('Popular booking gate error:', err);
    alert('Could not start a guest session. Please try again.');
  }
});


      return el;
    }));

    container.innerHTML = '';
    cards.forEach(c => container.appendChild(c));
  } catch (e) {
    console.error(e);
    container.innerHTML = '<div class="error">Failed to load services.</div>';
  }
}

// auto-run if loaded directly
if (document.currentScript?.type === 'module') {
  document.addEventListener('DOMContentLoaded', () => populateBookings());
}
