/**
 * ui.js – Shared UI utilities: Toast, Modal, Loading, icons, formatting helpers
 */

// ── Toast ──────────────────────────────────────────────────────────────────
const Toast = (() => {
  function show(msg, type = 'info', duration = 3500) {
    const icons = {
      success: '✓', error: '✕', warning: '⚠', info: 'ℹ'
    };
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.innerHTML = `
      <span style="font-size:16px;font-weight:700">${icons[type]}</span>
      <span class="toast-msg">${msg}</span>
      <button class="toast-close" onclick="this.parentElement.remove()">✕</button>`;
    document.getElementById('toast-container').appendChild(el);
    setTimeout(() => el.remove(), duration);
  }
  return {
    success: m => show(m, 'success'),
    error:   m => show(m, 'error', 5000),
    warning: m => show(m, 'warning'),
    info:    m => show(m, 'info'),
  };
})();

// ── Loading ────────────────────────────────────────────────────────────────
const Loading = {
  show: () => document.getElementById('loading-overlay').classList.add('active'),
  hide: () => document.getElementById('loading-overlay').classList.remove('active'),
};

// ── Modal ──────────────────────────────────────────────────────────────────
const UI = (() => {
  function openModal(id)  { document.getElementById(id).classList.add('open');  }
  function closeModal(id) { document.getElementById(id).classList.remove('open'); }

  function closeAllModals() {
    document.querySelectorAll('.modal-overlay.open').forEach(m => m.classList.remove('open'));
  }

  // Close modal on backdrop click
  document.addEventListener('click', e => {
    if (e.target.classList.contains('modal-overlay')) closeAllModals();
  });

  // Format helpers
  function fmtCurrency(n) {
    return '₹ ' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function fmtDate(d) {
    if (!d) return '—';
    return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function fmtDateTime(d) {
    if (!d) return '—';
    return new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function badgeHtml(status) {
    const map = {
      draft:      ['badge-draft',     'Draft'],
      pending:    ['badge-pending',   'Pending Approval'],
      approved:   ['badge-approved',  'Approved'],
      rejected:   ['badge-rejected',  'Rejected'],
      converted:  ['badge-converted', 'Converted'],
      submitted:  ['badge-submitted', 'Submitted'],
      review:     ['badge-review',    'Under Review'],
      'po-created':['badge-po-created','PO Created'],
    };
    const [cls, label] = map[status] || ['badge-draft', status];
    return `<span class="badge ${cls}">${label}</span>`;
  }

  function roleLabel(role) {
    const map = { admin: 'Administrator', founder: 'Founder', finance: 'Finance Dept.', it: 'IT Department' };
    return map[role] || role;
  }

  // SVG icons used throughout
  const icons = {
    dashboard:  `<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>`,
    pr:         `<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>`,
    quotation:  `<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><line x1="9" y1="12" x2="15" y2="12"/><line x1="9" y1="16" x2="12" y2="16"/></svg>`,
    po:         `<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>`,
    reports:    `<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`,
    users:      `<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
    plus:       `<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
    eye:        `<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`,
    edit:       `<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`,
    check:      `<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>`,
    x:          `<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
    download:   `<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
    upload:     `<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>`,
    convert:    `<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>`,
    trash:      `<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>`,
    link:       `<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`,
    file:       `<svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><polyline points="13 2 13 9 20 9"/></svg>`,
    books:      `<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`,
    vendor:     `<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`,
  };

  // Build nav based on role
  function buildNav(role) {
    const nav = document.getElementById('sidebar-nav');
    const sections = {
      admin:   [
        { section: 'Main' },
        { id: 'dashboard',         label: 'Dashboard',         icon: icons.dashboard },
        { section: 'Procurement' },
        { id: 'purchase-requests', label: 'Purchase Requests', icon: icons.pr },
        { id: 'quotations',        label: 'Quotations',        icon: icons.quotation },
        { id: 'purchase-orders',   label: 'Purchase Orders',   icon: icons.po },
        { id: 'vendors',           label: 'Vendors',           icon: icons.vendor },
        { section: 'Analytics' },
        { id: 'reports',           label: 'Reports',           icon: icons.reports },
        { section: 'Settings' },
        { id: 'users',             label: 'User Management',   icon: icons.users },
      ],
      founder: [
        { section: 'Main' },
        { id: 'dashboard',         label: 'Dashboard',         icon: icons.dashboard },
        { section: 'Approvals' },
        { id: 'purchase-requests', label: 'Purchase Requests', icon: icons.pr },
        { id: 'quotations',        label: 'Quotations',        icon: icons.quotation },
        { section: 'Directory' },
        { id: 'vendors',           label: 'Vendors',           icon: icons.vendor },
        { section: 'Analytics' },
        { id: 'reports',           label: 'Reports',           icon: icons.reports },
      ],
      finance: [
        { section: 'Main' },
        { id: 'dashboard',         label: 'Dashboard',         icon: icons.dashboard },
        { section: 'Procurement' },
        { id: 'quotations',        label: 'Quotations',        icon: icons.quotation },
        { id: 'purchase-orders',   label: 'Purchase Orders',   icon: icons.po },
        { id: 'vendors',           label: 'Vendors',           icon: icons.vendor },
        { section: 'Analytics' },
        { id: 'reports',           label: 'Reports',           icon: icons.reports },
      ],
      it: [
        { section: 'Main' },
        { id: 'dashboard',         label: 'Dashboard',         icon: icons.dashboard },
        { section: 'Procurement' },
        { id: 'purchase-requests', label: 'Purchase Requests', icon: icons.pr },
        { id: 'quotations',        label: 'Quotations',        icon: icons.quotation },
        { id: 'vendors',           label: 'Vendors',           icon: icons.vendor },
        { section: 'Analytics' },
        { id: 'reports',           label: 'Reports',           icon: icons.reports },
      ],
    };

    const items = sections[role] || sections.it;
    nav.innerHTML = items.map(item => {
      if (item.section) return `<div class="nav-section">${item.section}</div>`;
      return `<div class="nav-item" data-page="${item.id}" onclick="App.navigate('${item.id}')">
        ${item.icon}<span>${item.label}</span>
        <span class="nav-badge" id="badge-${item.id}" style="display:none">0</span>
      </div>`;
    }).join('');
  }

  function setActivePage(id) {
    document.querySelectorAll('.nav-item').forEach(el => {
      el.classList.toggle('active', el.dataset.page === id);
    });
  }

  function setTopbar(title, subtitle) {
    document.getElementById('page-title').textContent    = title;
    document.getElementById('page-subtitle').textContent = subtitle || '';
  }

  function setTopbarActions(html) {
    document.getElementById('topbar-actions').innerHTML = html;
  }

  function setContent(html) {
    document.getElementById('page-content').innerHTML = html;
  }

  function updateBadge(id, count) {
    const el = document.getElementById(`badge-${id}`);
    if (!el) return;
    el.style.display = count > 0 ? '' : 'none';
    el.textContent   = count;
  }

  // Generic detail row
  function detailRow(label, value) {
    return `<div style="display:flex;gap:8px;padding:8px 0;border-bottom:1px solid var(--border);">
      <span style="font-size:12px;font-weight:600;color:var(--text-muted);width:160px;flex-shrink:0;">${label}</span>
      <span style="font-size:13px;color:var(--text);flex:1;">${value || '—'}</span>
    </div>`;
  }

  // Pagination
  function paginationHtml(page, totalPages, onClickFn) {
    if (totalPages <= 1) return '';
    let html = `<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px;align-items:center;">
      <span style="font-size:12px;color:var(--text-muted);">Page ${page} of ${totalPages}</span>`;
    if (page > 1) html += `<button class="btn btn-outline btn-sm" onclick="${onClickFn}(${page - 1})">← Prev</button>`;
    if (page < totalPages) html += `<button class="btn btn-outline btn-sm" onclick="${onClickFn}(${page + 1})">Next →</button>`;
    html += '</div>';
    return html;
  }

  return {
    openModal, closeModal, closeAllModals,
    fmtCurrency, fmtDate, fmtDateTime, badgeHtml, roleLabel,
    icons, buildNav, setActivePage, setTopbar, setTopbarActions, setContent,
    updateBadge, detailRow, paginationHtml,
  };
})();
