// Behaviour of the service catalog <nius-menu>. Its markup (cards, details dialogs, bundles, NIUS+)
// is rendered at build time into a declarative shadow root (src/components/home/nius-menu-render.js);
// this script draws nothing of it. It wires the buttons, keeps the cart controls and the dialogs in
// step with the cart (the cart-codes attribute, kept by cart-core.ts) and reports clicks as events.
(() => {
  const TRASH_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6"/></svg>';
  const czk = (value) => value.toLocaleString('cs-CZ');
  const escapeAttr = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

  class NiusMenu extends HTMLElement {
    static get observedAttributes() {
      return ['cart-codes'];
    }

    constructor() {
      super();
      // A browser without declarative shadow DOM keeps the template as a child: attach it here.
      if (!this.shadowRoot) {
        const template = this.querySelector('template[shadowrootmode]');
        this.attachShadow({ mode: 'open' });
        if (template) {
          this.shadowRoot.append(template.content.cloneNode(true));
          template.remove();
        }
      }
      this.cartCodes = [];
      this.wired = false;
    }

    connectedCallback() {
      if (!this.wired) {
        this.wired = true;
        try {
          this.labels = JSON.parse(this.shadowRoot.querySelector('.nius-root')?.dataset.labels || '{}');
        } catch {
          this.labels = {};
        }
        this.wire();
      }
      this.readCartCodes();
      this.syncCartButtons();
    }

    attributeChangedCallback(name, oldValue, newValue) {
      if (oldValue === newValue) return;
      this.readCartCodes();
      if (this.wired) this.syncCartButtons();
    }

    disconnectedCallback() {
      this.closeModal();
    }

    readCartCodes() {
      try {
        const codes = JSON.parse(this.getAttribute('cart-codes') || '[]');
        this.cartCodes = Array.isArray(codes) ? codes.filter(code => typeof code === 'string') : [];
      } catch {
        this.cartCodes = [];
      }
    }

    syncCartButtons() {
      this.shadowRoot.querySelectorAll('[data-cart-control]').forEach(control => {
        const count = String(this.cartCodes.filter(code => code === control.dataset.code).length);
        // The built markup is the empty control: redraw only when the count differs.
        if ((control.dataset.count || '0') === count) return;
        control.dataset.count = count;
        control.innerHTML = this.renderCartControl(control.dataset.name, Number(count));
      });
    }

    renderCartControl(name, count) {
      const t = this.labels;
      const safeName = escapeAttr(name);
      if (count === 0) {
        return `<button type="button" class="btn-cart" data-quick-add aria-label="${t.quickAdd}: ${safeName}">${t.quickAdd}</button>`;
      }
      const leftAction = count === 1 ? 'remove' : 'decrease';
      const leftLabel = count === 1 ? t.removeFromCart : t.decreaseQuantity;
      const leftIcon = count === 1 ? TRASH_ICON : '<span aria-hidden="true">−</span>';
      return `
        <div class="cart-stepper" aria-label="${t.inCart}: ${safeName}">
          <button type="button" data-quantity-action="${leftAction}" aria-label="${leftLabel}: ${safeName}">${leftIcon}</button>
          <span class="cart-count" aria-live="polite">${count}</span>
          <button type="button" data-quantity-action="increase" aria-label="${t.increaseQuantity}: ${safeName}"><span aria-hidden="true">+</span></button>
        </div>
      `;
    }

    wire() {
      const root = this.shadowRoot;

      root.querySelectorAll('.cat-tab').forEach(tab => {
        tab.addEventListener('click', () => {
          root.querySelectorAll('.cat-tab').forEach(other => other.classList.remove('active'));
          tab.classList.add('active');
          const filter = tab.dataset.filter;
          root.querySelectorAll('.cat-block').forEach(block => {
            block.toggleAttribute('hidden', filter !== 'all' && block.dataset.cat !== filter);
          });
        });
      });

      root.querySelectorAll('.drip-card').forEach(card => {
        card.addEventListener('click', (event) => {
          const control = card.querySelector('[data-cart-control]');
          const code = control?.dataset.code || '';
          const origin = event.target instanceof Element ? event.target : null;
          if (origin?.closest('[data-cart-control]')) {
            const quantityButton = origin.closest('[data-quantity-action]');
            if (quantityButton) {
              const delta = quantityButton.dataset.quantityAction === 'increase' ? 1 : -1;
              this.dispatchCartEvent('nius:change-cart-quantity', code, 'service_catalog', [], { delta });
            } else if (origin.closest('[data-quick-add]')) {
              this.dispatchCartEvent('nius:add-to-cart', code, 'service_catalog');
            }
            return;
          }
          window.dispatchEvent(new CustomEvent('nius:cta-click', {
            detail: { cta: 'view_service', source: 'service_catalog', service_code: code }
          }));
          this.openModal(card);
        });
      });

      root.querySelectorAll('.pkg-cta').forEach(link => {
        link.addEventListener('click', () => {
          window.dispatchEvent(new CustomEvent('nius:cta-click', {
            detail: { cta: 'whatsapp', source: 'package_card', package_id: link.dataset.packageId || '' }
          }));
        });
      });

      root.querySelectorAll('.sub-plan-cta').forEach(link => {
        link.addEventListener('click', () => {
          window.dispatchEvent(new CustomEvent('nius:cta-click', {
            detail: { cta: 'whatsapp', source: 'subscription_card', subscription_id: link.dataset.subscriptionId || '' }
          }));
        });
      });

      root.querySelectorAll('[data-modal]').forEach(modal => this.wireModal(modal));
    }

    wireModal(modal) {
      const code = modal.dataset.code;
      const price = Number(modal.dataset.price);

      modal.querySelector('[data-close]')?.addEventListener('click', () => this.closeModal());

      const addButton = modal.querySelector('[data-modal-add]');
      addButton?.addEventListener('click', (event) => {
        event.stopPropagation();
        const boosters = this.selectedBoosterCodes(modal);
        if (this.cartCodes.includes(code) && boosters.length === 0) {
          this.closeModal();
          this.dispatchCartEvent('nius:open-cart', code);
          return;
        }
        this.dispatchCartEvent('nius:add-to-cart', code, 'service_modal', boosters);
        this.closeModal();
      });

      modal.querySelectorAll('.upsell-chip').forEach(chip => {
        chip.addEventListener('click', (event) => {
          event.stopPropagation();
          if (chip.classList.contains('is-added')) return;
          const selected = chip.classList.toggle('is-selected');
          chip.setAttribute('aria-pressed', String(selected));
          chip.querySelector('.plus').textContent = selected ? '✓' : '+';
          const selectedChips = [...modal.querySelectorAll('.upsell-chip.is-selected')];
          const boostersTotal = selectedChips.reduce((sum, item) => sum + Number(item.dataset.price || 0), 0);
          const serviceInCart = this.cartCodes.includes(code);
          modal.querySelector('[data-total-row]').hidden = serviceInCart && selectedChips.length === 0;
          modal.querySelector('[data-total]').textContent = czk((serviceInCart ? 0 : price) + boostersTotal);
          if (addButton && serviceInCart) {
            addButton.textContent = selectedChips.length > 0 ? this.labels.addSelected : `${this.labels.viewCart} →`;
          }
        });
      });

      modal.addEventListener('click', (event) => {
        const rect = modal.getBoundingClientRect();
        if (event.target === modal && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) this.closeModal();
      });
      modal.addEventListener('cancel', (event) => { event.preventDefault(); this.closeModal(); });
      modal.addEventListener('close', () => this.releaseModal());
    }

    /** Brings a dialog to the state of the cart, as it was when the dialog was drawn on each opening. */
    resetModal(modal) {
      const code = modal.dataset.code;
      const inCart = this.cartCodes.includes(code);
      modal.querySelectorAll('.upsell-chip').forEach(chip => {
        const added = this.cartCodes.includes(chip.dataset.code);
        chip.classList.remove('is-selected');
        chip.classList.toggle('is-added', added);
        chip.setAttribute('aria-pressed', 'false');
        chip.disabled = added;
        chip.querySelector('.plus').textContent = added ? '✓' : '+';
        const status = chip.querySelector('.status');
        if (added && !status) {
          const label = document.createElement('span');
          label.className = 'status';
          label.textContent = this.labels.inCart;
          chip.querySelector('.price').before(label);
        } else if (!added) {
          status?.remove();
        }
      });
      modal.querySelector('[data-total-row]').hidden = inCart;
      modal.querySelector('[data-total]').textContent = czk(inCart ? 0 : Number(modal.dataset.price));
      const addButton = modal.querySelector('[data-modal-add]');
      addButton.textContent = inCart ? `${this.labels.viewCart} →` : this.labels.addToCart;
      addButton.dataset.existing = String(inCart);
      const hint = modal.querySelector('.modal-hint');
      if (hint) hint.hidden = inCart;
      const boosters = modal.querySelector('.upsell-box');
      if (boosters) boosters.open = false;
      const scroll = modal.querySelector('.modal-scroll');
      if (scroll) scroll.scrollTop = 0;
    }

    openModal(card) {
      const modal = this.shadowRoot.querySelector(`[data-modal-for="${card.dataset.drip}"]`);
      if (!modal) return;
      this.resetModal(modal);
      this.modalTrigger = card.querySelector('.drip-info');
      this.bodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      modal.showModal();
      window.dispatchEvent(new CustomEvent('nius:service-modal', { detail: { open: true } }));
    }

    closeModal() {
      const modal = this.shadowRoot.querySelector('[data-modal][open]');
      if (modal) modal.close();
      this.releaseModal();
    }

    releaseModal() {
      if (this.bodyOverflow === undefined || this.shadowRoot.querySelector('[data-modal][open]')) return;
      document.body.style.overflow = this.bodyOverflow;
      this.bodyOverflow = undefined;
      this.modalTrigger?.focus({ preventScroll: true });
      this.modalTrigger = null;
      window.dispatchEvent(new CustomEvent('nius:service-modal', { detail: { open: false } }));
    }

    selectedBoosterCodes(modal) {
      return [...modal.querySelectorAll('.upsell-chip.is-selected')]
        .map(chip => chip.dataset.code)
        .filter(Boolean);
    }

    dispatchCartEvent(name, code, source = 'service_modal', boosterCodes = [], extra = {}) {
      if (!code) return;
      window.dispatchEvent(new CustomEvent(name, {
        detail: { code, source, boosterCodes, ...extra },
        bubbles: true,
        composed: true,
      }));
    }
  }

  customElements.define('nius-menu', NiusMenu);
})();
