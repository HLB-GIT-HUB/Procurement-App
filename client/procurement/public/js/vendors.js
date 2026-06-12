/**
 * vendors.js – Vendor directory sourced from Zoho Books.
 * Read-only for all roles; shows live sync status.
 */

const Vendors = (() => {

  let _state = {
    list:   [],
    filter: { search: '', status: '' },
    source: '',         // 'zoho-books' | 'demo'
    loading: false,
  };

  // ── RENDER LIST ────────────────────────────────────────────────────────────
  async function renderList() {
    UI.setTopbar('Vendors', 'Vendor directory synced from Zoho Books');
    UI.setTopbarActions(`
      <button class="btn btn-outline btn-sm" id="vendor-sync-btn" onclick="Vendors.refresh()">
        <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
          <polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/>
          <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
        </svg>
        Sync from Zoho Books
      </button>`);

    UI.setContent(`
      <div id="vendor-source-banner"></div>

      <div class="filter-bar">
        <div class="search-box" style="max-width:320px">
          <svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
          <input id="vendor-search" placeholder="Search by vendor name…"
            oninput="Vendors.onSearch(this.value)" />
        </div>
        <select class="form-control" style="width:auto" onchange="Vendors.onFilterStatus(this.value)">
          <option value="">All Status</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      <div class="card">
        <div class="card-body" style="padding:0">
          <div class="table-wrap">
            <table>
              <thead><tr>
                <th>Vendor Name</th>
                <th>Email</th>
                <th>Phone</th>
                <th>GSTIN</th>
                <th>Payment Terms</th>
                <th>Status</th>
                <th>Actions</th>
              </tr></thead>
              <tbody id="vendor-tbody">
                <tr><td colspan="7" style="text-align:center;padding:40px;color:var(--text-muted)">Loading…</td></tr>
              </tbody>
            </table>
          </div>
          <div id="vendor-count" style="padding:12px 20px;font-size:12px;color:var(--text-muted);border-top:1px solid var(--border)"></div>
        </div>
      </div>`);

    await loadList();
  }

  async function loadList() {
    try {
      const data   = await API.Vendors.list({ search: _state.filter.search, status: _state.filter.status });
      _state.list  = data.vendors || [];
      _state.source= data.source  || '';
      renderSourceBanner(data);
      renderTable();
    } catch (e) {
      Toast.error('Failed to load vendors: ' + e.message);
    }
  }

  function renderSourceBanner(data) {
    const banner = document.getElementById('vendor-source-banner');
    if (!banner) return;

    if (data.warning) {
      banner.innerHTML = `<div class="alert alert-warning" style="margin-bottom:16px">
        ⚠ ${data.warning}. Showing cached / demo vendor data.
      </div>`;
    } else if (data.source === 'zoho-books') {
      banner.innerHTML = `<div class="alert alert-success" style="margin-bottom:16px">
        ✓ Live data from Zoho Books — ${_state.list.length} vendor(s) loaded.
        <span style="float:right;font-size:11px;color:var(--text-muted)">Cached for 5 minutes</span>
      </div>`;
    } else {
      banner.innerHTML = `<div class="alert alert-info" style="margin-bottom:16px">
        ℹ Demo mode — configure Zoho Books credentials to show live vendor data.
        <a href="SETUP.md" target="_blank" style="margin-left:8px;font-weight:600">Setup guide →</a>
      </div>`;
    }
  }

  function renderTable() {
    const tbody = document.getElementById('vendor-tbody');
    if (!tbody) return;

    const count = document.getElementById('vendor-count');
    if (count) count.textContent = `${_state.list.length} vendor(s) found`;

    if (!_state.list.length) {
      tbody.innerHTML = `<tr><td colspan="7">
        <div class="empty-state">
          <svg width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24" style="color:var(--border);margin-bottom:12px">
            <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
            <circle cx="9" cy="7" r="4"/>
            <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
            <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
          </svg>
          <h4>No vendors found</h4>
          <p>Add vendors in Zoho Books, then click "Sync from Zoho Books".</p>
          <a href="https://books.zoho.in/app#/contacts/vendors" target="_blank" class="btn btn-primary btn-sm" style="margin-top:8px">
            Open Zoho Books →
          </a>
        </div>
      </td></tr>`;
      return;
    }

    tbody.innerHTML = _state.list.map(v => `
      <tr>
        <td>
          <div style="display:flex;align-items:center;gap:10px">
            <div style="width:34px;height:34px;border-radius:8px;background:var(--primary);
              display:flex;align-items:center;justify-content:center;
              font-size:13px;font-weight:700;color:#fff;flex-shrink:0">
              ${v.name.charAt(0).toUpperCase()}
            </div>
            <div>
              <div style="font-weight:600;font-size:13px">${v.name}</div>
              ${v.billingAddress ? `<div style="font-size:11px;color:var(--text-muted)">${v.billingAddress}</div>` : ''}
            </div>
          </div>
        </td>
        <td>${v.email || '—'}</td>
        <td>${v.phone || '—'}</td>
        <td style="font-size:12px;font-family:monospace">${v.gstin || '—'}</td>
        <td>${v.paymentTerms || '—'}</td>
        <td>
          ${v.status === 'active'
            ? '<span class="badge badge-approved">Active</span>'
            : '<span class="badge badge-rejected">Inactive</span>'}
        </td>
        <td>
          <button class="btn btn-ghost btn-sm" onclick="Vendors.viewDetail('${v.id}')" title="View details">
            ${UI.icons.eye}
          </button>
          <a href="https://books.zoho.in/app#/contacts/${v.id}" target="_blank"
            class="btn btn-ghost btn-sm" title="Open in Zoho Books">
            ${UI.icons.link}
          </a>
        </td>
      </tr>`).join('');
  }

  // ── DETAIL MODAL ────────────────────────────────────────────────────────────
  function viewDetail(id) {
    const v = _state.list.find(x => x.id === id);
    if (!v) return;

    document.getElementById('modal-detail-title').textContent = v.name;
    document.getElementById('modal-detail-body').innerHTML = `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:0">
        ${UI.detailRow('Vendor Name',     v.name)}
        ${UI.detailRow('Status',          v.status === 'active' ? '<span class="badge badge-approved">Active</span>' : '<span class="badge badge-rejected">Inactive</span>')}
        ${UI.detailRow('Email',           v.email    || '—')}
        ${UI.detailRow('Phone',           v.phone    || '—')}
        ${UI.detailRow('GSTIN',           `<code style="font-size:12px">${v.gstin || '—'}</code>`)}
        ${UI.detailRow('PAN',             `<code style="font-size:12px">${v.pan   || '—'}</code>`)}
        ${UI.detailRow('GST Treatment',   v.gstTreatment  || '—')}
        ${UI.detailRow('Currency',        v.currency || 'INR')}
        ${UI.detailRow('Payment Terms',   v.paymentTerms  || '—')}
        ${UI.detailRow('Billing Address', v.billingAddress|| '—')}
        ${UI.detailRow('Source',          `<span class="badge badge-submitted">${v.source === 'zoho-books' ? 'Zoho Books' : 'Demo'}</span>`)}
      </div>`;

    document.getElementById('modal-detail-footer').innerHTML = `
      <button class="btn btn-outline" onclick="UI.closeModal('modal-detail')">Close</button>
      <a href="https://books.zoho.in/app#/contacts/${v.id}" target="_blank" class="btn btn-primary">
        ${UI.icons.link} View in Zoho Books
      </a>`;

    UI.openModal('modal-detail');
  }

  // ── SYNC / REFRESH ──────────────────────────────────────────────────────────
  async function refresh() {
    const btn = document.getElementById('vendor-sync-btn');
    if (btn) { btn.disabled = true; btn.textContent = 'Syncing…'; }
    try {
      await API.Vendors.refresh();
      await loadList();
      Toast.success('Vendor list refreshed from Zoho Books.');
    } catch (e) {
      Toast.error('Sync failed: ' + e.message);
    } finally {
      if (btn) { btn.disabled = false; btn.innerHTML = `<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg> Sync from Zoho Books`; }
    }
  }

  function onSearch(val) {
    _state.filter.search = val;
    clearTimeout(_state._t);
    _state._t = setTimeout(() => loadList(), 350);
  }

  function onFilterStatus(val) {
    _state.filter.status = val;
    loadList();
  }

  /**
   * lookup(name) – Used by PO creation to check if a vendor exists.
   * Returns { exists, vendor } from the API.
   */
  async function lookup(name) {
    return API.Vendors.lookup(name);
  }

  return { renderList, loadList, viewDetail, refresh, onSearch, onFilterStatus, lookup };
})();
