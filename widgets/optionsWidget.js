// START: Converted OptionsWidget logic into JS module
// ✅ Use already initialized app/db/auth from firebaseInit.js (10.8.1)
import { db, auth } from './firebase/firebaseInit.js';
import {
  doc,
  getDocs,
  updateDoc,
  getDoc,
  collection,
  deleteField,
  onSnapshot
} from 'https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js';

function showToast(message, duration = 2000) {
  const toast = document.createElement('div');
  toast.textContent = message;
  toast.className = 'fixed bottom-6 left-1/2 transform -translate-x-1/2 bg-emerald-600 text-white px-4 py-2 rounded shadow-lg z-50 text-sm transition-opacity opacity-0';
  document.body.appendChild(toast);

  // Animate in
  requestAnimationFrame(() => {
    toast.style.opacity = '1';
  });

  // Remove after duration
  setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => {
      document.body.removeChild(toast);
    }, 300);
  }, duration);
}


function showModal(option, uid) {
  const modal = document.createElement('div');
  modal.className = 'fixed inset-0 z-50 flex items-center justify-center bg-black/50';
  modal.innerHTML = `
    <div class="bg-white rounded-lg shadow-lg p-6 w-full max-w-md relative">
      <button class="absolute top-2 right-2 text-gray-500 hover:text-black" id="modalClose">×</button>
      <h2 class="text-lg font-bold mb-4 text-emerald-600">${option}</h2>
      <div class="space-y-4" id="modalSteps"></div>
      <div class="flex justify-end pt-4">
        <button class="text-sm px-4 py-2 rounded bg-emerald-600 text-white hover:bg-emerald-700" id="modalSubmit">Submit</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  const steps = modal.querySelector('#modalSteps');


  if ([
  'Recurring Service',
  'Standard Service',
  'Express Service',
  'Consultation'
].includes(option)) {
  
  const now = new Date();
  const todayStr = now.toISOString().split('T')[0];
  const today = new Date();
  const fourDaysLater = new Date(today);
  fourDaysLater.setDate(today.getDate() + 4);
  const fiveDaysLater = new Date(today);
  fiveDaysLater.setDate(today.getDate() + 5);

  const inputs = [];

  // === Date Field Placeholder ===
  inputs.push(`
    <div class="form-group">
      <label for="opt_date">Select a Date</label>
      <input type="text" id="opt_date" placeholder="MM-DD-YYYY" class="w-full p-2 border-2 border-emerald-200 rounded-md bg-emerald-50 text-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-400">
    </div>
  `);
// === Time Field ===
inputs.push(`
  <div class="form-group">
    <label for="opt_time">Select a Time</label>
    <select id="opt_time" class="w-full p-2 border vf rounded">
      <option value="">Select a Time</option>
      <optgroup label="Morning">
        <option style="font-weight: bold;">8:00 AM</option>
        <option style="font-weight: bold;">8:30 AM</option>
        <option style="font-weight: bold;">9:00 AM</option>
        <option style="font-weight: bold;">9:30 AM</option>
        <option style="font-weight: bold;">10:00 AM</option>
        <option style="font-weight: bold;">10:30 AM</option>
        <option style="font-weight: bold;">11:00 AM</option>
        <option style="font-weight: bold;">11:30 AM</option>
      </optgroup>
      <optgroup label="Afternoon">
        <option style="font-weight: bold;">12:00 PM</option>
        <option style="font-weight: bold;">12:30 PM</option>
        <option style="font-weight: bold;">1:00 PM</option>
        <option style="font-weight: bold;">1:30 PM</option>
        <option style="font-weight: bold;">2:00 PM</option>
        <option style="font-weight: bold;">2:30 PM</option>
        <option style="font-weight: bold;">3:00 PM</option>
        <option style="font-weight: bold;">3:30 PM</option>
        <option style="font-weight: bold;">4:00 PM</option>
        <option style="font-weight: bold;">4:30 PM</option>
      </optgroup>
      <optgroup label="Evening">
        <option style="font-weight: bold;">5:00 PM</option>
        <option style="font-weight: bold;">5:30 PM</option>
        <option style="font-weight: bold;">6:00 PM</option>
        <option style="font-weight: bold;">6:30 PM</option>
        <option style="font-weight: bold;">7:00 PM</option>
      </optgroup>
    </select>
  </div>
`);


  // === Recurring Fields ===
  if (option === 'Recurring Service') {
    inputs.push(`
      <div class="form-group">
        <label for="opt_frequency">Select Frequency</label>
        <select class="w-full p-2 border rounded" id="opt_frequency">
          <option value="">Select Frequency</option>
          <option>Weekly</option>
          <option>Bi-weekly</option>
          <option>Monthly</option>
        </select>
      </div>
    `);
    inputs.push(`
      <div class="form-group">
        <label for="opt_plan">Select Plan</label>
        <select class="w-full p-2 border rounded" id="opt_plan">
          <option value="">Select Plan</option>
          <option>3 months</option>
          <option>6 months</option>
          <option>12 months</option>
          <option>18 months</option>
          <option>24 months</option>
        </select>
      </div>
    `);
  }

  // === Notes Field (Required if not Recurring) ===
  if (option !== 'Recurring Service') {
    inputs.push(`
      <div class="form-group">
        <label for="opt_notes">Notes for the Professional <span class="text-red-500">*</span></label>
        <textarea id="opt_notes" required placeholder="Describe the job in your own words as best as you can..." class="w-full p-2 border-2 border-red-200 rounded-md bg-red-50 text-red-800 focus:outline-none focus:ring-2 focus:ring-red-400"></textarea>
      </div>
    `);
  }

  steps.innerHTML = inputs.join('');

  // ✅ Auto-adjust notes field style if filled
const notesField = document.getElementById('opt_notes');
if (notesField) {
  const resetNotesStyling = () => {
    if (notesField.value.trim().length > 0) {
      notesField.classList.remove('border-red-200', 'bg-red-50', 'text-red-800', 'focus:ring-red-400');
      notesField.classList.add('border-emerald-200', 'bg-emerald-50', 'text-emerald-800', 'focus:ring-emerald-400');
    } else {
      notesField.classList.remove('border-emerald-200', 'bg-emerald-50', 'text-emerald-800', 'focus:ring-emerald-400');
      notesField.classList.add('border-red-200', 'bg-red-50', 'text-red-800', 'focus:ring-red-400');
    }
  };

  // Initial check in case autofill or preloaded content
  resetNotesStyling();

  // Live updates on typing
  notesField.addEventListener('input', resetNotesStyling);
}


  // === Flatpickr Initialization ===
  let flatpickrConfig = { dateFormat: "m-d-Y" };

  if (option === 'Express Service') {
    flatpickrConfig.minDate = today;
    flatpickrConfig.maxDate = fourDaysLater;
  } else if (option === 'Standard Service') {
    flatpickrConfig.minDate = fiveDaysLater;
  } else {
    flatpickrConfig.minDate = today;
  }

  flatpickr("#opt_date", flatpickrConfig);

// (submit listener and rest of function stays unchanged)


document.getElementById('opt_date').addEventListener('change', () => {
  const selectedDate = new Date(document.getElementById('opt_date').value);
  const now = new Date();

  const timeDropdown = document.getElementById('opt_time');
  const options = Array.from(timeDropdown.querySelectorAll('option'));

  // Reset all options first
  options.forEach(opt => opt.disabled = false);

  // If today is selected, disable past time options
  if (selectedDate.toDateString() === now.toDateString()) {
    options.forEach(opt => {
      const optText = opt.textContent.trim().toLowerCase().replace(/\s/g, '');
      const currentHour = now.getHours();
      const currentMinutes = now.getMinutes();

      // Convert option like "2:30pm" to Date object
      const timeMatch = optText.match(/(\d{1,2}):(\d{2})(am|pm)/i);
      if (timeMatch) {
        let [ , hour, minute, period ] = timeMatch;
        hour = parseInt(hour);
        minute = parseInt(minute);
        if (period.toLowerCase() === 'pm' && hour !== 12) hour += 12;
        if (period.toLowerCase() === 'am' && hour === 12) hour = 0;

        if (hour < currentHour || (hour === currentHour && minute <= currentMinutes)) {
          opt.disabled = true;
        }
      }
    });
  }
});


}


 modal.querySelector('#modalSubmit').addEventListener('click', async () => {
  const docRef = doc(db, 'clients', uid, 'cart_info', 'metadata'); // ✅ move this up

  function formatDateToMMDDYYYY(isoDate) {
    const [year, month, day] = isoDate.split('-');
    return `${month}-${day}-${year}`;
  }

function formatTimeTo12Hour(timeStr) {
  const [hourStr, minute] = timeStr.split(':');
  let hour = parseInt(hourStr);
  const ampm = hour >= 12 ? 'PM' : 'AM';
  hour = hour % 12 || 12;
  return `${hour}:${minute} ${ampm}`;
}




const rawDate = document.getElementById('opt_date')?.value || '';
const rawTime = document.getElementById('opt_time')?.value || '';
const formattedTime = rawTime; // Already formatted like "5:00 PM"




const payload = {
  option,
  date: rawDate || 'N/A', // ✅ use as-is
  time: rawTime || 'N/A',
  notes: document.getElementById('opt_notes')?.value.trim() || 'N/A',
  frequency: document.getElementById('opt_frequency')?.value || 'N/A',
  plan: document.getElementById('opt_plan')?.value || 'N/A',
};




  try {
    const snap = await getDoc(docRef);
    if (!snap.exists()) throw new Error('No metadata document found. Please add items to your cart.');

    if (option !== 'Recurring Service') {
      const notesVal = document.getElementById('opt_notes')?.value.trim();
      if (!notesVal) {
        alert('Please describe the job in your own words before submitting.');
        return;
      }
    }

   await updateDoc(docRef, payload);
showToast('Saved successfully!');
document.body.removeChild(modal);
    await loadOptions(uid);
  } catch (error) {
    alert('Error handling metadata document: ' + error.message);
    console.error('Error:', error);
  }
});

  modal.querySelector('#modalClose').addEventListener('click', () => {
    document.body.removeChild(modal);
  });
}

function loadOptions(uid) {
  const container = document.getElementById('optionsWidget');
  const docRef = doc(db, 'clients', uid, 'cart_info', 'metadata');

  // Listen to metadata document in real-time
  onSnapshot(docRef, (docSnap) => {
    const data = docSnap.exists() ? docSnap.data() : {};
    const selectedOption = data.option || null;
    const availableOptions = Array.isArray(data.availableOptions) ? data.availableOptions : [];

    const allOptions = ['Recurring Service', 'Standard Service', 'Express Service', 'Consultation'];

    const buttons = allOptions.map(opt => {
      const icon = {
        'Recurring Service': '↻',
        'Standard Service': '🕒',
        'Express Service': '⚡',
        'Consultation': '📅'
      }[opt];

      const isAvailable = availableOptions.includes(opt);
      const isSelected = selectedOption === opt;
      const isShadowed = selectedOption !== null && selectedOption !== opt;

      return `
        <button class="flex items-center justify-center gap-2 text-sm font-medium px-4 py-2 rounded-md border w-full transition ${isSelected ? 'bg-emerald-100 border-emerald-600 text-emerald-800' : 'bg-white border-gray-300 text-gray-700'} ${!isAvailable || isShadowed ? 'opacity-40 cursor-not-allowed' : 'hover:border-emerald-500'}" ${!isAvailable || isShadowed ? 'disabled' : ''} data-opt="${opt}">
          <span>${icon}</span>
          <span>${opt}</span>
        </button>
      `;
    }).join('');

    const detailCard = selectedOption
      ? `
      <div class="relative mt-4 px-4 py-3 border border-gray-200 rounded-md shadow-sm bg-white text-sm text-gray-700 text-center">
        <button id="clearService" class="absolute top-1 left-2 text-[10px] text-gray-400 leading-none">X</button>
        <div class="grid grid-cols-1 gap-4">
          <div>
            <div class="font-semibold text-xs mb-1">📅 DATE</div>
            <div>${data.date || 'N/A'}</div>
          </div>
          <div>
            <div class="font-semibold text-xs mb-1">⏰ TIME</div>
            <div>${data.time || 'N/A'}</div>
          </div>
          <div class="break-words">
            <div class="font-semibold text-xs mb-1">📝 DESCRIPTION</div>
            <div class="whitespace-pre-line">${data.notes || 'N/A'}</div>
          </div>
        </div>
      </div>
    `
      : `
      <div class="text-center text-sm text-gray-500 py-2 italic">
        Select an option above to setup a date and time.
      </div>
    `;

    container.innerHTML = `
      <label class="block text-sm font-semibold text-gray-700 mb-2">Select a Service Option</label>
      <div class="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">${buttons}</div>
      <div id="optionDetailCard" class="p-4 border border-gray-200 rounded-md text-sm text-gray-600 bg-white shadow">${detailCard}</div>
    `;

    container.querySelectorAll('button[data-opt]').forEach(btn => {
      btn.addEventListener('click', () => {
        const option = btn.dataset.opt;
        showModal(option, uid);
      });
    });

    const clearBtn = container.querySelector('#clearService');
    if (clearBtn) {
      clearBtn.addEventListener('click', async () => {
        await updateDoc(docRef, {
          option: deleteField(),
          date: deleteField(),
          time: deleteField(),
          frequency: deleteField(),
          plan: deleteField(),
          notes: deleteField()
        });
        // No need to call loadOptions again — snapshot auto-updates
      });
    }
  });
}

onAuthStateChanged(auth, async (user) => {
  if (user) {
    await loadOptions(user.uid);
  }
});