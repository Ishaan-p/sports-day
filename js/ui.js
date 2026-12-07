/* JC Sports Day website: small UI helpers (icons, dialogs, toasts, files, QR codes, camera scanning). */
window.SD = window.SD || {};
(function (SD) {
  'use strict';

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const ICONS = {
    dashboard: '<path d="M3 13h8V3H3zM13 21h8V11h-8zM3 21h8v-6H3zM13 3v6h8V3z"/>',
    events: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M8 2v4M16 2v4M3 10h18"/>',
    inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5h13l3.5 7v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z"/>',
    sheet: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/>',
    check2: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
    trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
    sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    wifi: '<path d="M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M2 9a15 15 0 0 1 20 0"/><circle cx="12" cy="19.5" r="1" fill="currentColor"/>',
    wifiOff: '<path d="M2 2l20 20M8.5 16a5 5 0 0 1 7 0M5 12.5a10 10 0 0 1 5.2-2.8M16.7 10.4A10 10 0 0 1 19 12.5M2 9a15 15 0 0 1 4.2-2.9M10.7 5.1A15 15 0 0 1 22 9"/><circle cx="12" cy="19.5" r="1" fill="currentColor"/>',
    cloud: '<path d="M18 10h-1.3A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    alert: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
    qr: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM18 18h3v3h-3zM14 20h2M20 14h1"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
    radio: '<rect x="5" y="8" width="14" height="14" rx="2"/><path d="M9 2l2 6M9 13h6M9 17h6"/>',
    star: '<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    ipad: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M11 18h2"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    refresh: '<path d="M21 2v6h-6M3 12a9 9 0 0 1 15-6.7L21 8M3 22v-6h6M21 12a9 9 0 0 1-15 6.7L3 16"/>',
    edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4z"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  };
  const icon = (name, cls) => `<svg class="ic ${cls || ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;

  /* ---------- dialogs ---------- */
  let modalClose = null;
  function modal(opts) {
    closeModal();
    const root = document.getElementById('modal-root');
    root.innerHTML = `
      <div class="modal-backdrop" data-close="1"></div>
      <div class="modal tone-${opts.tone || 'plain'} ${opts.wide ? 'is-wide' : ''} ${opts.xwide ? 'is-xwide' : ''}" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div class="modal-head">
          ${opts.icon ? `<span class="modal-ic">${icon(opts.icon)}</span>` : ''}
          <div class="modal-titles">${opts.eyebrow ? `<div class="eyebrow">${esc(opts.eyebrow)}</div>` : ''}<h2 id="modal-title">${esc(opts.title)}</h2></div>
          <button class="icon-btn modal-x" data-close="1" aria-label="Close">${icon('x')}</button>
        </div>
        <div class="modal-body">${opts.body || ''}</div>
        ${opts.actions && opts.actions.length ? `<div class="modal-actions">${opts.actions.map((a, i) => `<button class="btn ${a.kind || 'ghost'}" data-modal-act="${i}" ${a.disabled ? 'disabled' : ''}>${a.icon ? icon(a.icon) : ''}${esc(a.label)}</button>`).join('')}</div>` : ''}
      </div>`;
    root.hidden = false;
    const onClick = (e) => {
      const act = e.target.closest('[data-modal-act]');
      if (act) {
        const a = opts.actions[Number(act.dataset.modalAct)];
        const keep = a.onClick ? a.onClick(root.querySelector('.modal')) : false;
        if (keep !== true) closeModal();
        return;
      }
      if (e.target.closest('[data-close]') && !opts.sticky) closeModal();
    };
    const onKey = (e) => { if (e.key === 'Escape' && !opts.sticky) closeModal(); };
    root.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    modalClose = () => {
      root.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey);
      root.hidden = true;
      root.innerHTML = '';
      if (opts.onClose) opts.onClose();
    };
    const first = root.querySelector('.modal-actions .btn.primary') || root.querySelector('.modal-x');
    if (first && !opts.noFocus) first.focus();
    if (opts.onOpen) opts.onOpen(root.querySelector('.modal'));
    return root.querySelector('.modal');
  }
  function closeModal() { if (modalClose) { const f = modalClose; modalClose = null; f(); } }
  const modalOpen = () => !!modalClose;

  function toast(msg, kind) {
    const root = document.getElementById('toast-root');
    const el = document.createElement('div');
    el.className = 'toast ' + (kind || '');
    el.innerHTML = `${icon(kind === 'bad' ? 'alert' : kind === 'gold' ? 'star' : 'check')}<span>${esc(msg)}</span>`;
    root.appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, 4200);
  }

  /* ---------- files ---------- */
  function copyText(text) {
    try {
      navigator.clipboard.writeText(text).then(() => toast('Copied'), () => toast('Copy was blocked by the browser. Use Download instead.', 'bad'));
    } catch (e) { toast('Copy was blocked by the browser. Use Download instead.', 'bad'); }
  }
  function download(name, text, type) {
    const blob = new Blob([type === 'csv' || /\.csv$/.test(name) ? '﻿' + text : text], { type: (type === 'json' || /\.json$/.test(name)) ? 'application/json' : 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function readFile(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => reject(new Error('Could not read ' + file.name));
      r.readAsText(file);
    });
  }

  /* ---------- QR ---------- */
  function qrSvg(text) {
    if (!window.qrcode) return '<div class="qr-missing">The QR library did not load.</div>';
    window.qrcode.stringToBytes = window.qrcode.stringToBytesFuncs['UTF-8'];
    const q = window.qrcode(0, 'M');
    q.addData(text, 'Byte');
    q.make();
    return q.createSvgTag({ cellSize: 4, margin: 3, scalable: true });
  }
  function decodeImageData(data, w, h) {
    const res = window.jsQR ? window.jsQR(data, w, h, { inversionAttempts: 'attemptBoth' }) : null;
    return res && res.data ? res.data : null;
  }
  // Read a QR code from a photo (the runner's picture of the iPad screen).
  function decodeQrFile(file) {
    return new Promise((resolve, reject) => {
      if (!window.jsQR) { reject(new Error('The QR reader did not load.')); return; }
      const img = new Image();
      img.onload = () => {
        const tries = [1600, 1000, 2400];
        for (const max of tries) {
          const scale = Math.min(1, max / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * scale);
          c.height = Math.round(img.height * scale);
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0, c.width, c.height);
          const text = decodeImageData(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
          if (text) { URL.revokeObjectURL(img.src); resolve(text); return; }
        }
        URL.revokeObjectURL(img.src);
        reject(new Error(file.name + ': no QR code found. Retake the photo closer, straight on and without glare.'));
      };
      img.onerror = () => reject(new Error(file.name + ' is not an image.'));
      img.src = URL.createObjectURL(file);
    });
  }
  // Live scanning with the computer's or phone's camera. Returns a stop() function.
  async function startCamera(video, onText) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('This browser cannot use the camera here. Upload a photo instead.');
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
    video.srcObject = stream;
    video.setAttribute('playsinline', '');
    await video.play();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let running = true;
    let last = '';
    let lastAt = 0;
    const loop = () => {
      if (!running) return;
      if (video.readyState >= 2) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0);
        const text = decodeImageData(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
        if (text && (text !== last || Date.now() - lastAt > 4000)) { last = text; lastAt = Date.now(); onText(text); }
      }
      setTimeout(() => requestAnimationFrame(loop), 120);
    };
    loop();
    return () => { running = false; stream.getTracks().forEach((t) => t.stop()); video.srcObject = null; };
  }

  const houseTag = (label, form) => `<span class="form-tag h-${esc(String(form).charAt(0))}"><i></i>${esc(label)}</span>`;
  const medal = (place) => (place && place <= 3 ? `<span class="medal m${place}">${place}</span>` : `<span class="place-n">${place || '–'}</span>`);
  const clock = (ms) => (ms ? new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }) : '–');
  const list = (items) => `<ul class="msg-list">${items.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>`;

  SD.ui = { esc, icon, modal, closeModal, modalOpen, toast, copyText, download, readFile, qrSvg, decodeQrFile, startCamera, houseTag, medal, clock, list };
})(window.SD);
