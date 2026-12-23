  function showConfirmModal({
    title = 'تأیید عملیات',
    message = '',
    subMessage = '',
    subMessageType = '',
    confirmText = 'تأیید',
    cancelText = 'انصراف',
    type = 'danger',
    icon = '',
    onConfirm = () => {},
    onCancel = () => {},
  }) {
    if (typeof hideHighlightToolbar === 'function') {
      hideHighlightToolbar();
    }
    const existingOverlays = document.querySelectorAll('#app-confirm-modal-overlay');
    existingOverlays.forEach((oldOverlay) => {
      if (typeof oldOverlay._closeModal === 'function') {
        oldOverlay._closeModal(true);
      } else {
        oldOverlay.remove();
      }
    });

    const overlay = document.createElement('div');
    overlay.id = 'app-confirm-modal-overlay';
    overlay.className = 'no-print fixed inset-0 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center z-[90] p-4 transition-opacity';

    let dotColor = 'bg-rose-600';
    let iconBg = 'bg-rose-100 text-rose-700';
    let confirmBtnClass = 'bg-rose-600 hover:bg-rose-700 text-white shadow-2xs';
    let defaultIcon = '🗑️';

    if (type === 'warning') {
      dotColor = 'bg-amber-500';
      iconBg = 'bg-amber-100 text-amber-800';
      confirmBtnClass = 'bg-amber-600 hover:bg-amber-700 text-white shadow-2xs';
      defaultIcon = '⚠️';
    } else if (type === 'info') {
      dotColor = 'bg-indigo-600';
      iconBg = 'bg-indigo-100 text-indigo-700';
      confirmBtnClass = 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-2xs';
      defaultIcon = '✨';
    } else if (type === 'primary') {
      dotColor = 'bg-blue-600';
      iconBg = 'bg-blue-100 text-blue-700';
      confirmBtnClass = 'bg-blue-600 hover:bg-blue-700 text-white shadow-2xs';
      defaultIcon = '📋';
    }

    const modalIcon = icon || defaultIcon;

    overlay.innerHTML = `
      <div class="bg-white rounded-2xl border border-slate-300 shadow-2xl max-w-sm w-full p-5 text-right space-y-4 animate-scale-up" dir="rtl">
        <div class="flex items-center justify-between border-b border-slate-200 pb-3">
          <div class="flex items-center gap-2">
            <span class="w-2.5 h-2.5 rounded-full ${dotColor}"></span>
            <h3 id="app-confirm-modal-title" class="text-xs font-bold text-slate-900"></h3>
          </div>
          <button type="button" id="btn-modal-cancel-x" class="text-slate-400 hover:text-slate-700 text-lg font-bold leading-none cursor-pointer" aria-label="بستن">&times;</button>
        </div>

        <div class="flex items-start gap-3">
          <div id="app-confirm-modal-icon" class="w-10 h-10 rounded-xl ${iconBg} flex items-center justify-center text-lg shrink-0 select-none shadow-2xs"></div>
          <div id="app-confirm-modal-body" class="text-xs text-slate-600 font-medium leading-relaxed pt-1"></div>
        </div>

        <div class="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
          <button 
            type="button" 
            id="btn-modal-cancel" 
            class="px-4 py-2 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold transition shadow-2xs cursor-pointer active:scale-95"
          ></button>
          <button 
            type="button" 
            id="btn-modal-confirm" 
            class="px-4 py-2 rounded-xl ${confirmBtnClass} text-xs font-bold transition shadow-2xs cursor-pointer active:scale-95"
          ></button>
        </div>
      </div>
    `;

    const titleEl = overlay.querySelector('#app-confirm-modal-title');
    if (titleEl) titleEl.textContent = title;

    const iconEl = overlay.querySelector('#app-confirm-modal-icon');
    if (iconEl) {
      if (modalIcon instanceof Node) {
        iconEl.appendChild(modalIcon);
      } else {
        iconEl.textContent = modalIcon;
      }
    }

    const cancelBtn = overlay.querySelector('#btn-modal-cancel');
    if (cancelBtn) cancelBtn.textContent = cancelText;

    const confirmBtn = overlay.querySelector('#btn-modal-confirm');
    if (confirmBtn) confirmBtn.textContent = confirmText;

    const bodyEl = overlay.querySelector('#app-confirm-modal-body');
    if (bodyEl) {
      renderModalBody(bodyEl, message, subMessage, subMessageType);
    }

    document.body.appendChild(overlay);

    let isClosed = false;
    const closeModal = (invokeCancel = false) => {
      if (isClosed) return;
      isClosed = true;
      document.removeEventListener('keydown', handleKeyDown);
      overlay._closeModal = null;
      overlay.remove();
      if (invokeCancel && typeof onCancel === 'function') {
        onCancel();
      }
    };

    overlay._closeModal = closeModal;

    const handleKeyDown = (e) => {
      if (!overlay || (!overlay.isConnected && !document.body.contains(overlay))) {
        document.removeEventListener('keydown', handleKeyDown);
        return;
      }
      const overlays = document.querySelectorAll('#app-confirm-modal-overlay');
      if (overlays.length === 0 || overlays[overlays.length - 1] !== overlay) {
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        closeModal();
        if (typeof onCancel === 'function') onCancel();
      } else if (e.key === 'Enter') {
        const cancelBtnEl = overlay.querySelector('#btn-modal-cancel');
        const cancelXBtnEl = overlay.querySelector('#btn-modal-cancel-x');
        if (
          document.activeElement === cancelBtnEl || 
          document.activeElement === cancelXBtnEl ||
          (cancelBtnEl && cancelBtnEl.contains(document.activeElement)) ||
          (cancelXBtnEl && cancelXBtnEl.contains(document.activeElement))
        ) {
          e.preventDefault();
          closeModal();
          if (typeof onCancel === 'function') onCancel();
          return;
        }
        if (type === 'danger' || type === 'warning') {
          const confirmBtnEl = overlay.querySelector('#btn-modal-confirm');
          if (document.activeElement !== confirmBtnEl && !(confirmBtnEl && confirmBtnEl.contains(document.activeElement))) {
            return;
          }
        }
        e.preventDefault();
        closeModal();
        if (typeof onConfirm === 'function') onConfirm();
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    overlay.querySelector('#btn-modal-cancel-x')?.addEventListener('click', () => {
      closeModal();
      if (typeof onCancel === 'function') onCancel();
    });

    overlay.querySelector('#btn-modal-cancel')?.addEventListener('click', () => {
      closeModal();
      if (typeof onCancel === 'function') onCancel();
    });

    overlay.querySelector('#btn-modal-confirm')?.addEventListener('click', () => {
      closeModal();
      if (typeof onConfirm === 'function') onConfirm();
    });

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        closeModal();
        if (typeof onCancel === 'function') onCancel();
      }
    });

    setTimeout(() => {
      if (type === 'danger' || type === 'warning') {
        (overlay.querySelector('#btn-modal-cancel') || overlay.querySelector('#btn-modal-confirm'))?.focus();
      } else {
        (overlay.querySelector('#btn-modal-confirm') || overlay.querySelector('#btn-modal-cancel'))?.focus();
      }
    }, 40);
  }

  function renderModalBody(container, message, subMessage, subMessageType) {
    container.replaceChildren();

    function appendItem(parent, item) {
      if (item === null || item === undefined) return;
      if (item instanceof Node) {
        parent.appendChild(item);
      } else if (typeof item === 'object') {
        if (item.strong || item.bold) {
          const strong = document.createElement('strong');
          strong.className = 'font-bold text-slate-900';
          strong.textContent = item.strong || item.bold;
          parent.appendChild(strong);
        } else if (item.text) {
          const span = document.createElement('span');
          span.textContent = item.text;
          if (item.className) span.className = item.className;
          parent.appendChild(span);
        }
      } else {
        const str = String(item);
        const lines = str.split(/<br\s*\/?>|\n/gi);
        lines.forEach((line, idx) => {
          if (idx > 0) parent.appendChild(document.createElement('br'));
          const parts = line.split(/(<strong[^>]*>.*?<\/strong>|<b[^>]*>.*?<\/b>)/gi);
          parts.forEach(part => {
            if (/^<(?:strong|b)[^>]*>(.*?)<\/(?:strong|b)>$/i.test(part)) {
              const innerText = part.replace(/^<(?:strong|b)[^>]*>|<\/(?:strong|b)>$/gi, '').replace(/<[^>]*>/g, '');
              const strongEl = document.createElement('strong');
              strongEl.className = 'font-bold text-slate-900';
              strongEl.textContent = innerText;
              parent.appendChild(strongEl);
            } else {
              const cleanText = part.replace(/<[^>]*>/g, '');
              if (cleanText) {
                parent.appendChild(document.createTextNode(cleanText));
              }
            }
          });
        });
      }
    }

    if (Array.isArray(message)) {
      const p = document.createElement('div');
      p.className = 'leading-relaxed text-slate-600';
      message.forEach(item => appendItem(p, item));
      container.appendChild(p);
    } else if (message instanceof Node) {
      container.appendChild(message);
    } else if (typeof message === 'object' && message !== null) {
      const p = document.createElement('div');
      p.className = 'leading-relaxed text-slate-600';
      if (message.text) {
        appendItem(p, message.text);
      }
      container.appendChild(p);
      if (message.subText || message.note) {
        subMessage = subMessage || message.subText || message.note;
        subMessageType = subMessageType || message.subType || message.subMessageType;
      }
    } else if (message) {
      const p = document.createElement('div');
      p.className = 'leading-relaxed text-slate-600';
      appendItem(p, message);
      container.appendChild(p);
    }

    if (subMessage) {
      const subDiv = document.createElement('div');
      subDiv.id = 'app-confirm-modal-submessage';
      const colorCls = subMessageType === 'danger' ? 'text-rose-700' :
                       subMessageType === 'warning' ? 'text-amber-800' :
                       subMessageType === 'info' ? 'text-indigo-700' :
                       subMessageType === 'success' ? 'text-emerald-700' :
                       'text-slate-500';
      subDiv.className = `${colorCls} text-[11px] font-semibold mt-1.5 leading-normal`;
      subDiv.textContent = typeof subMessage === 'string' ? subMessage.replace(/<[^>]*>/g, '') : String(subMessage);
      container.appendChild(subDiv);
    }
  }

