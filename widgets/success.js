// widgets/success.js

export function showSuccessModal(title = "Success", message = "Operation completed successfully.", callback = null) {
    const existing = document.querySelector('.success-modal-overlay');
    if (existing) existing.remove();
  
    const overlay = document.createElement('div');
    overlay.className = 'success-modal-overlay';
  
    overlay.innerHTML = `
      <div class="success-modal">
        <div class="checkmark">✅</div>
        <h2>${title}</h2>
        <p>${message}</p>
        <button id="success-ok-btn">OK</button>
      </div>
    `;
  
    document.body.appendChild(overlay);
  
    document.getElementById('success-ok-btn').addEventListener('click', () => {
      document.body.removeChild(overlay);
      if (typeof callback === 'function') callback();
    });
  }
  