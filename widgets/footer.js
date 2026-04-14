const footer = document.createElement('footer');
footer.className = 'footer';

footer.innerHTML = `
  <div class="footer-container">
    <div class="footer-column">
      <h4>Handy People LLC</h4>
      <ul>
        <li><a href="/about.html">About</a></li>
        <li><a href="#" class="coming-soon">Partner With Us</a></li>
        <li><a href="#" class="coming-soon">Careers</a></li>
        <li><a href="#" class="coming-soon">Press</a></li>
        <li><a href="#" class="coming-soon">Blog</a></li>
      </ul>
    </div>
    <div class="footer-column">
      <h4>Customers</h4>
      <ul>
        <li><a href="#" class="coming-soon">How It Works</a></li>
        <li><a href="/signup.html">Sign Up</a></li>
        <li><a href="/services.html">Book a Service</a></li>
        <li><a href="#" class="coming-soon">Service Areas</a></li>
        <li><a href="#" class="coming-soon">Estimate Guide</a></li>
      </ul>
    </div>
    <div class="footer-column">
      <h4>Pros</h4>
      <ul>
        <li><a href="#" class="coming-soon">Pro Dashboard</a></li>
        <li><a href="/proInfo.html">Sign Up as a Pro</a></li>
        <li><a href="#" class="coming-soon">Pro Resources</a></li>
        <li><a href="#" class="coming-soon">Reviews</a></li>
        <li><a href="#" class="coming-soon">Pro App</a></li>
      </ul>
    </div>
    <div class="footer-column">
      <h4>Support</h4>
      <ul>
        <li><a href="#" class="coming-soon">Help Center</a></li>
        <li><a href="#" class="coming-soon">Safety</a></li>
        <li><a href="/tos.html">Terms of Use</a></li>
        <li><a href="/privacypolicy/privacy-policy.html">Privacy Policy</a></li>
        <li><a href="#" class="coming-soon">Do Not Sell My Info</a></li>
      </ul>
    </div>
    <div class="footer-column newsletter">
      <h4>Stay in the loop</h4>
      <form class="newsletter-form">
        <input type="email" placeholder="Enter your email" />
        <button type="submit">Subscribe</button>
      </form>
      <small class="newsletter-status" style="display:block;margin-top:6px;font-size:11px;color:#9ca3af;"></small>
      <div class="social-icons">
        <a href="#"><i class="fab fa-facebook-f"></i></a>
        <a href="#"><i class="fab fa-instagram"></i></a>
        <a href="#"><i class="fab fa-tiktok"></i></a>
        <a href="#"><i class="fab fa-x-twitter"></i></a>
      </div>
    </div>
  </div>
  <div class="footer-bottom">
    <p>© 2025 Handy People LLC. All rights reserved.</p>
  </div>

  <!-- Back to Top Button -->
  <button id="backToTop" title="Back to Top">↑</button>
`;

document.getElementById("footer").appendChild(footer);

// === Newsletter form -> shared subscribe helper ===
(function wireNewsletterForm() {
  const form = footer.querySelector(".newsletter-form");
  if (!form) return;

  const input = form.querySelector('input[type="email"]');
  const button = form.querySelector("button[type='submit']");
  const statusEl = footer.querySelector(".newsletter-status");

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!input) return;

    const rawEmail = (input.value || "").trim().toLowerCase();
    statusEl.textContent = "";
    statusEl.style.color = "#9ca3af";

    if (!rawEmail || !rawEmail.includes("@")) {
      statusEl.textContent = "Please enter a valid email.";
      statusEl.style.color = "#fca5a5";
      return;
    }

    if (typeof window.hpEmailSubscribe !== "function") {
      console.warn("hpEmailSubscribe helper not found. Is emailPopup.js loaded?");
      statusEl.textContent = "Subscription system is unavailable right now.";
      statusEl.style.color = "#fca5a5";
      return;
    }

    try {
      button.disabled = true;
      button.textContent = "Subscribing...";

      await window.hpEmailSubscribe(rawEmail, "footer");

      statusEl.textContent = "You’re in! Check your inbox for a welcome email.";
      statusEl.style.color = "#bbf7d0";
      input.value = "";
    } catch (err) {
      console.error("Footer subscribe error:", err);
      statusEl.textContent = "Could not subscribe. Please try again.";
      statusEl.style.color = "#fca5a5";
    } finally {
      button.disabled = false;
      button.textContent = "Subscribe";
    }
  });
})();

// === Back to Top Button Logic ===
window.addEventListener('scroll', () => {
  const btn = document.getElementById("backToTop");
  const scrollY = window.scrollY;
  const docHeight = document.documentElement.scrollHeight;
  const winHeight = window.innerHeight;

  // Trigger near bottom (within 100px)
  if (scrollY + winHeight >= docHeight - 100) {
    btn.classList.add("show");
  } else {
    btn.classList.remove("show");
  }
});

setTimeout(() => {
  const btn = document.getElementById("backToTop");
  if (btn) {
    btn.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }
}, 100);

// Handle Coming Soon Links
document.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll('.coming-soon').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      showComingSoonPopup(link);
    });
  });
});

function showComingSoonPopup(target) {
  const popup = document.createElement('div');
  popup.className = 'coming-soon-popup';
  popup.innerHTML = `<p>🚧 Coming soon...</p>`;
  document.body.appendChild(popup);

  const rect = target.getBoundingClientRect();
  const scrollTop = window.pageYOffset || document.documentElement.scrollTop;
  const scrollLeft = window.pageXOffset || document.documentElement.scrollLeft;

  popup.style.top = `${rect.top + scrollTop - 10}px`;
  popup.style.left = `${rect.left + scrollLeft + rect.width + 12}px`;

  setTimeout(() => popup.classList.add('show'), 10);
  setTimeout(() => {
    popup.classList.remove('show');
    setTimeout(() => popup.remove(), 300);
  }, 2500);
}
