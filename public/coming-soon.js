/**
 * Monivo Coming Soon Modal
 * A shared utility to replace browser alerts with a premium UI.
 */

const ComingSoonModal = {
  inject() {
    if (document.getElementById('mnv-coming-soon-modal')) return;

    const styles = `
      #mnv-coming-soon-modal {
        position: fixed;
        inset: 0;
        z-index: 10000;
        display: none;
        align-items: center;
        justify-content: center;
        padding: 24px;
        background: rgba(15, 14, 12, 0.92);
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      }
      #mnv-coming-soon-modal.on {
        display: flex;
        animation: mnvFadeIn 0.3s ease;
      }
      .mnv-cs-card {
        background: #1A1917;
        border: 1px solid rgba(201, 168, 76, 0.3);
        border-radius: 24px;
        width: 100%;
        max-width: 420px;
        padding: 40px 32px;
        text-align: center;
        box-shadow: 0 20px 50px rgba(0, 0, 0, 0.5);
        transform: translateY(20px);
        transition: transform 0.4s cubic-bezier(0.16, 1, 0.3, 1);
        position: relative;
      }
      #mnv-coming-soon-modal.on .mnv-cs-card {
        transform: translateY(0);
      }
      .mnv-cs-icon {
        font-size: 48px;
        margin-bottom: 24px;
        display: inline-block;
      }
      .mnv-cs-title {
        font-size: 24px;
        font-weight: 700;
        color: #FFFFFF;
        margin-bottom: 12px;
        letter-spacing: -0.02em;
      }
      .mnv-cs-feature {
        color: #C9A84C;
        display: block;
        margin-bottom: 16px;
        font-size: 14px;
        text-transform: uppercase;
        letter-spacing: 0.1em;
        font-weight: 600;
      }
      .mnv-cs-desc {
        font-size: 15px;
        color: #A0A09E;
        line-height: 1.6;
        margin-bottom: 32px;
      }
      .mnv-cs-btn {
        width: 100%;
        padding: 16px;
        background: #C9A84C;
        color: #0F0E0C;
        border: none;
        border-radius: 99px;
        font-size: 16px;
        font-weight: 700;
        cursor: pointer;
        transition: all 0.2s;
      }
      .mnv-cs-btn:hover {
        background: #D4B96A;
        transform: scale(1.02);
      }
      .mnv-cs-close {
        position: absolute;
        top: 20px;
        right: 20px;
        background: none;
        border: none;
        color: #555;
        font-size: 18px;
        cursor: pointer;
        padding: 4px;
      }
      @keyframes mnvFadeIn {
        from { opacity: 0; }
        to { opacity: 1; }
      }
    `;

    const styleSheet = document.createElement("style");
    styleSheet.innerText = styles;
    document.head.appendChild(styleSheet);

    const html = `
      <div id="mnv-coming-soon-modal" onclick="ComingSoonModal.close(event)">
        <div class="mnv-cs-card" onclick="event.stopPropagation()">
          <button class="mnv-cs-close" onclick="ComingSoonModal.close()">✕</button>
          <div class="mnv-cs-icon">✨</div>
          <div class="mnv-cs-title">Coming Soon</div>
          <div id="mnv-cs-feature" class="mnv-cs-feature">New Feature</div>
          <p class="mnv-cs-desc">
            We're perfecting this feature to ensure it meets Monivo's high standards. 
            You'll be notified as soon as it's ready.
          </p>
          <button class="mnv-cs-btn" onclick="ComingSoonModal.backToDashboard()">Back to Dashboard</button>
        </div>
      </div>
    `;

    document.body.insertAdjacentHTML('beforeend', html);
  },

  show(featureName = 'This feature') {
    this.inject();
    const modal = document.getElementById('mnv-coming-soon-modal');
    const featureEl = document.getElementById('mnv-cs-feature');
    if (featureEl) featureEl.textContent = featureName;
    modal.classList.add('on');
    document.body.style.overflow = 'hidden';
  },

  close(event) {
    const modal = document.getElementById('mnv-coming-soon-modal');
    if (!modal) return;
    if (event && event.target !== modal && !event.target.classList.contains('mnv-cs-close') && !event.target.classList.contains('mnv-cs-btn')) return;
    modal.classList.remove('on');
    document.body.style.overflow = '';
  },

  backToDashboard() {
    this.close();
    if (window.location.pathname === '/' || window.location.pathname === '/index.html') {
      return;
    }
    window.location.href = '/?tab=today';
  }
};

// Expose to window
window.showComingSoon = (feature) => ComingSoonModal.show(feature);
