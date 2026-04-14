// /widgets/addressWidget.js  (FULL REPLACEMENT, 10.8.1 aligned)

// ✅ Use the already-initialized instances
import { db, auth } from './firebase/firebaseInit.js';
import {
  doc,
  getDoc,
  updateDoc
} from 'https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js';

let currentUserId = '';
let selectedAddressDetails = null;

onAuthStateChanged(auth, async (user) => {
  if (user) {
    currentUserId = user.uid;
    await fetchUserAddresses();
  }
});

async function fetchUserAddresses() {
  const select = document.getElementById('addressSelect');
  if (!select) return;

  // Placeholder first option
  select.innerHTML = '<option value="">Select a Location</option>';

  if (!currentUserId) return;

  const addressDocRef = doc(db, 'clients', currentUserId, 'otherAddresses', 'addressBook');
  const docSnap = await getDoc(addressDocRef);
  if (!docSnap.exists()) return;

  const data = docSnap.data() || {};
  const addresses = [];

  // Build a normalized list; prefer a top-level key named "defaultAddress" or value.isDefault === true
  for (const [key, value] of Object.entries(data)) {
    if (value && typeof value === 'object') {
      const formatted = [
        value.street ?? '',
        value.city ?? '',
        value.state ?? '',
        value.zip ?? ''
      ].filter(Boolean).join(' ');

      const isDefault = key === 'defaultAddress' || value.isDefault === true;
      addresses.push({ ...value, formatted, isDefault });
    }
  }

  // Put default first if any
  addresses.sort((a, b) => (b.isDefault === true) - (a.isDefault === true));

  const lastSelected = localStorage.getItem('selectedAddressFormatted');
  let matched = false;

  for (const address of addresses) {
    const opt = document.createElement('option');
    opt.textContent = address.formatted || '(Incomplete address)';
    opt.value = JSON.stringify(address);
    // try to re-select the last used address
    if (lastSelected && address.formatted === lastSelected) {
      opt.selected = true;
      matched = true;
    }
    select.appendChild(opt);
  }

  // If nothing matched, pick first real address (index 1 due to placeholder)
  if (!matched && select.options.length > 1) {
    select.selectedIndex = 1;
  }

  // Populate fields from the current selection (if any)
  if (select.value) {
    populateAddressFields(select.value);
  }

  // Update fields whenever user changes selection
  select.addEventListener('change', (e) => {
    if (e.target.value) populateAddressFields(e.target.value);
  }, { once: true }); // prevent duplicate listeners if function called again
}

window.populateAddressFields = (json) => {
  try {
    const selected = JSON.parse(json);
    selectedAddressDetails = selected;

    const { street = '', city = '', state = '', zip = '', formatted = '' } = selected;
    localStorage.setItem('selectedAddressFormatted', formatted);

    // Only populate if those fields exist
    const streetEl = document.getElementById('street');
    const cityEl   = document.getElementById('city');
    const stateEl  = document.getElementById('state');
    const zipEl    = document.getElementById('zip');

    if (streetEl) streetEl.value = street;
    if (cityEl)   cityEl.value   = city;
    if (stateEl)  stateEl.value  = state;
    if (zipEl)    zipEl.value    = zip;

    // Mirror into the client's root doc for convenience
    if (currentUserId) {
      const clientRef = doc(db, 'clients', currentUserId);
      updateDoc(clientRef, { street, city, state, zip })
        .then(() => console.log('Client document updated successfully in Firestore.'))
        .catch((error) => console.error('Error updating client document in Firestore:', error));
    }
  } catch (e) {
    console.error('Failed to parse selected address JSON:', e);
  }
};
