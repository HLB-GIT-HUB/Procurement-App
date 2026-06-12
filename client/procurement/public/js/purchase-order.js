/**
 * purchase-order.js
 * Finance creates POs from approved quotations, then syncs to Zoho Books.
 * PO creation screen mirrors Zoho Books UI conventions.
 */

const PurchaseOrder = (() => {

  let _state = {
    list:        [],
    currentPage: 1,
    totalPages:  1,
    filter:      { status: '', search: '' },
    editing:     null,
    qt:          null,
    po:          null,
    items:       [],
    terms:       [],
  };

  const PAYMENT_TERMS = ['Net 15', 'Net 30', 'Net 45', 'Net 60', 'Due on Receipt', 'Custom'];
  const DELIVERY_TERMS = ['Ex-Works', 'FOB', 'CIF', 'DDP', 'DAP'];

  // ── LIST ──────────────────────────────────────────────────────────────────
  async function renderList() {
    UI.setTopbar('Purchase Orders', 'Manage purchase orders and sync with Zoho Books');
    UI.setTopbarActions('');

    UI.setContent(`
      <div class="filter-bar">
        <div class="search-box">
          <svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <input id="po-search" placeholder="Search by PO number, vendor…" oninput="PurchaseOrder.onSearch(this.value)" />
        </div>
        <select class="form-control" style="width:auto" onchange="PurchaseOrder.onFilterStatus(this.value)">
          <option value="">All Status</option>
          <option value="draft">Draft</option>
          <option value="issued">Issued</option>
          <option value="synced">Synced to Zoho Books</option>
        </select>
        <button class="btn btn-outline btn-sm" onclick="PurchaseOrder.loadList()">Refresh</button>
      </div>
      <div class="card">
        <div class="card-body" style="padding:0">
          <div class="table-wrap">
            <table>
              <thead><tr>
                <th>PO No.</th><th>Linked QT</th><th>Vendor</th><th>Delivery Date</th>
                <th>Total Amount</th><th>Created By</th><th>Status</th><th>Zoho Books</th><th>Actions</th>
              </tr></thead>
              <tbody id="po-tbody"><tr><td colspan="9" style="text-align:center;padding:40px;color:var(--text-muted)">Loading…</td></tr></tbody>
            </table>
          </div>
          <div id="po-pagination" style="padding:16px 20px;"></div>
        </div>
      </div>`);

    await loadList();
  }

  async function loadList(page = 1) {
    try {
      const data = await API.PO.list({ page, limit: 15, status: _state.filter.status, search: _state.filter.search });
      _state.list        = data.records    || [];
      _state.currentPage = data.page       || 1;
      _state.totalPages  = data.totalPages || 1;
      renderTable();
    } catch (e) { Toast.error(e.message); }
  }

  function renderTable() {
    const tbody = document.getElementById('po-tbody');
    if (!tbody) return;

    if (!_state.list.length) {
      tbody.innerHTML = `<tr><td colspan="9"><div class="empty-state">${UI.icons.po}
        <h4>No purchase orders yet</h4><p>Create a PO from an approved quotation.</p></div></td></tr>`;
      return;
    }

    tbody.innerHTML = _state.list.map(po => {
      const syncBtn = Auth.requireRole('finance', 'admin') && po.status !== 'synced'
        ? `<button class="btn btn-sm btn-outline" onclick="PurchaseOrder.syncToBooks('${po.id}')">${UI.icons.books} Sync</button>`
        : po.status === 'synced'
          ? `<a href="${po.zohoBooksUrl || '#'}" target="_blank" class="btn btn-sm btn-ghost" title="View in Zoho Books">${UI.icons.link} View</a>`
          : '—';

      return `<tr>
        <td><strong style="color:var(--primary)">${po.poNumber}</strong></td>
        <td><span style="font-size:12px;color:var(--info)">${po.qtNumber || '—'}</span></td>
        <td>${po.vendorName}</td>
        <td>${UI.fmtDate(po.deliveryDate)}</td>
        <td style="font-weight:600">${UI.fmtCurrency(po.totalAmount)}</td>
        <td>${po.createdByName}</td>
        <td>${UI.badgeHtml(po.status)}</td>
        <td>${syncBtn}</td>
        <td>
          <div style="display:flex;gap:6px">
            <button class="btn btn-ghost btn-sm" onclick="PurchaseOrder.viewDetail('${po.id}')">${UI.icons.eye}</button>
            ${po.status === 'draft' && Auth.requireRole('finance', 'admin')
              ? `<button class="btn btn-outline btn-sm" onclick="PurchaseOrder.showForm('${po.id}',null)">${UI.icons.edit}</button>`
              : ''}
            <button class="btn btn-ghost btn-sm" onclick="PurchaseOrder.download('${po.id}')">${UI.icons.download}</button>
          </div>
        </td>
      </tr>`;
    }).join('');

    document.getElementById('po-pagination').innerHTML =
      UI.paginationHtml(_state.currentPage, _state.totalPages, 'PurchaseOrder.loadList');
  }

  // ── Vendor autocomplete ──────────────────────────────────────────────────
  let _vendorCache = null;

  async function _getVendors() {
    if (_vendorCache) return _vendorCache;
    try {
      const data   = await API.Vendors.list({});
      _vendorCache = (data.vendors || []).filter(v => v.status === 'active');
    } catch { _vendorCache = []; }
    return _vendorCache;
  }

  async function onVendorInput(val) {
    const dropdown   = document.getElementById('po-vendor-dropdown');
    const statusEl   = document.getElementById('po-vendor-status');
    const alertEl    = document.getElementById('vendor-not-found-alert');
    if (alertEl) alertEl.remove();

    if (!val.trim()) { hideVendorDropdown(); return; }

    const vendors = await _getVendors();
    const matches = vendors.filter(v => v.name.toLowerCase().includes(val.toLowerCase())).slice(0, 8);

    if (!dropdown) return;
    if (!matches.length) {
      dropdown.style.display = 'block';
      dropdown.innerHTML = `<div style="padding:10px 14px;font-size:12px;color:var(--danger)">
        No matching vendor in Zoho Books.
        <a href="https://books.zoho.in/app#/contacts/vendors/new" target="_blank" style="color:var(--danger);font-weight:600">Create vendor →</a>
      </div>`;
      if (statusEl) statusEl.innerHTML = `<span style="color:var(--danger)">⚠ Vendor not found in Zoho Books</span>`;
      return;
    }

    dropdown.style.display = 'block';
    dropdown.innerHTML = matches.map(v => `
      <div onclick="PurchaseOrder.selectVendor('${v.name.replace(/'/g, "\\'")}')"
        style="padding:10px 14px;cursor:pointer;border-bottom:1px solid var(--border);font-size:13px"
        onmouseover="this.style.background='var(--bg)'" onmouseout="this.style.background=''">
        <div style="font-weight:500">${v.name}</div>
        <div style="font-size:11px;color:var(--text-muted)">${v.billingAddress || v.email || ''}</div>
      </div>`).join('');

    if (statusEl) statusEl.innerHTML = '';
  }

  function selectVendor(name) {
    const input    = document.getElementById('po-vendor');
    const statusEl = document.getElementById('po-vendor-status');
    if (input)    input.value = name;
    if (statusEl) statusEl.innerHTML = `<span style="color:var(--success)">✓ Valid Zoho Books vendor</span>`;
    hideVendorDropdown();

    // Auto-fill payment terms from vendor data
    const v = (_vendorCache || []).find(x => x.name === name);
    if (v?.paymentTerms) {
      const ptSelect = document.getElementById('po-payment-terms');
      if (ptSelect) {
        const opt = [...ptSelect.options].find(o => o.value === v.paymentTerms);
        if (opt) ptSelect.value = v.paymentTerms;
      }
    }
    if (v?.billingAddress) {
      const addrField = document.getElementById('po-vendor-address');
      if (addrField && !addrField.value) addrField.value = v.billingAddress;
    }
  }

  function showVendorDropdown() {
    const input = document.getElementById('po-vendor');
    if (input?.value) onVendorInput(input.value);
  }

  function hideVendorDropdown() {
    const d = document.getElementById('po-vendor-dropdown');
    if (d) d.style.display = 'none';
  }

  function onSearch(val)       { _state.filter.search = val; clearTimeout(_state._t); _state._t = setTimeout(() => loadList(1), 350); }
  function onFilterStatus(val) { _state.filter.status = val; loadList(1); }

  // ── FORM ──────────────────────────────────────────────────────────────────
  async function showForm(poId = null, qtId = null) {
    _state.editing = poId;
    Loading.show();
    try {
      if (poId) {
        // Edit existing PO
        _state.po    = await API.PO.get(poId);
        _state.qt    = null;
        _state.items = _state.po.items || [];
      } else if (qtId) {
        // Create from quotation
        _state.qt    = await API.QT.get(qtId);
        _state.po    = null;
        // Pre-populate items from approved vendor selections
        _state.items = (_state.qt.items || []).map(item => {
          const selVendor = _state.qt.approvedSelections?.[item.id];
          const vq        = (item.vendors || []).find(v => v.vendorName === selVendor) || {};
          return {
            id:          item.id,
            name:        item.name,
            description: item.description,
            qty:         vq.qty         || item.qty,
            rate:        vq.rate        || 0,
            subTotal:    vq.subTotal    || 0,
            vendorName:  selVendor      || '',
            unit:        'Nos',
            taxRate:     18,
            taxAmount:   (vq.subTotal || 0) * 0.18,
            total:       (vq.subTotal || 0) * 1.18,
          };
        });
      } else {
        _state.po    = null;
        _state.qt    = null;
        _state.items = [_blankItem()];
      }
    } catch (e) { Toast.error(e.message); Loading.hide(); return; }
    finally { Loading.hide(); }

    const po = _state.po;
    const qt = _state.qt;

    UI.setTopbar(poId ? `Edit PO – ${po.poNumber}` : 'Create Purchase Order', 'Create a vendor purchase order');
    UI.setTopbarActions(`<button class="btn btn-outline" onclick="PurchaseOrder.renderList()">← Back to List</button>`);

    const uniqueVendors = [...new Set(_state.items.map(i => i.vendorName).filter(Boolean))];

    UI.setContent(`
      <div class="card">
        <div class="card-header">
          ${UI.icons.po}
          <h3>${poId ? `Edit – ${po.poNumber}` : 'New Purchase Order'}</h3>
          ${qt ? `<span style="font-size:12px;color:var(--text-muted)">From Quotation: <strong>${qt.qtNumber}</strong></span>` : ''}
        </div>
        <div class="card-body">

          <!-- PO Header (mirrors Zoho Books PO screen) -->
          <div class="form-grid" style="margin-bottom:24px">
            <div class="form-group">
              <label class="form-label">Vendor Name *
                <span style="font-weight:400;color:var(--text-muted);font-size:11px;margin-left:6px">
                  Must exist in Zoho Books
                </span>
              </label>
              <div style="position:relative">
                <input class="form-control" id="po-vendor"
                  value="${po?.vendorName || (uniqueVendors[0] || '')}"
                  placeholder="Type to search Zoho Books vendors…"
                  autocomplete="off"
                  oninput="PurchaseOrder.onVendorInput(this.value)"
                  onfocus="PurchaseOrder.showVendorDropdown()"
                  onblur="setTimeout(()=>PurchaseOrder.hideVendorDropdown(),200)" />
                <div id="po-vendor-dropdown" style="display:none;position:absolute;top:100%;left:0;right:0;
                  background:var(--surface);border:1.5px solid var(--primary-light);border-top:none;
                  border-radius:0 0 var(--radius) var(--radius);z-index:100;max-height:200px;overflow-y:auto;
                  box-shadow:var(--shadow)"></div>
              </div>
              <div id="po-vendor-status" style="font-size:11px;margin-top:4px"></div>
            </div>
            <div class="form-group">
              <label class="form-label">PO Date *</label>
              <input class="form-control" type="date" id="po-date" value="${po?.poDate || new Date().toISOString().split('T')[0]}" />
            </div>
            <div class="form-group">
              <label class="form-label">Expected Delivery Date</label>
              <input class="form-control" type="date" id="po-delivery-date" value="${po?.deliveryDate || ''}" />
            </div>
            <div class="form-group">
              <label class="form-label">Payment Terms</label>
              <select class="form-control" id="po-payment-terms">
                ${PAYMENT_TERMS.map(t => `<option ${po?.paymentTerms === t ? 'selected' : ''}>${t}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Delivery Terms</label>
              <select class="form-control" id="po-delivery-terms">
                ${DELIVERY_TERMS.map(t => `<option ${po?.deliveryTerms === t ? 'selected' : ''}>${t}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Reference / Quotation Ref</label>
              <input class="form-control" id="po-reference" value="${po?.reference || qt?.qtNumber || ''}" placeholder="QT or vendor ref number" />
            </div>
            <div class="form-group full">
              <label class="form-label">Vendor Address</label>
              <textarea class="form-control" id="po-vendor-address" rows="2" placeholder="Vendor billing address">${po?.vendorAddress || ''}</textarea>
            </div>
            <div class="form-group full">
              <label class="form-label">Delivery Address</label>
              <textarea class="form-control" id="po-delivery-address" rows="2" placeholder="Delivery / ship-to address">${po?.deliveryAddress || ''}</textarea>
            </div>
          </div>

          <!-- Line Items -->
          <h4 style="font-size:14px;font-weight:600;margin-bottom:12px">Line Items</h4>
          <div class="table-wrap">
            <table class="subform-table" id="po-items-table">
              <thead><tr>
                <th>#</th><th>Item / Description</th><th>Qty</th><th>Unit</th>
                <th>Rate (₹)</th><th>Tax %</th><th>Tax Amt (₹)</th><th>Total (₹)</th><th></th>
              </tr></thead>
              <tbody id="po-items-body"></tbody>
              <tfoot id="po-tfoot"></tfoot>
            </table>
          </div>
          <button type="button" class="add-row-btn" onclick="PurchaseOrder.addItem()">
            ${UI.icons.plus} Add Item
          </button>

          <!-- Notes / Terms -->
          <div class="form-grid" style="margin-top:24px">
            <div class="form-group full">
              <label class="form-label">Terms & Conditions</label>
              <textarea class="form-control" id="po-terms" rows="3" placeholder="Payment terms, warranty, delivery clauses…">${po?.terms || ''}</textarea>
            </div>
            <div class="form-group full">
              <label class="form-label">Internal Notes</label>
              <textarea class="form-control" id="po-notes" rows="2" placeholder="Internal notes (not visible to vendor)">${po?.notes || ''}</textarea>
            </div>
          </div>

          <div class="form-actions">
            <button class="btn btn-outline" onclick="PurchaseOrder.renderList()">Cancel</button>
            <button class="btn btn-ghost" onclick="PurchaseOrder.savePO('draft')">Save Draft</button>
            <button class="btn btn-primary" onclick="PurchaseOrder.savePO('issue')">Issue PO</button>
          </div>
        </div>
      </div>`);

    renderItemsTable();
  }

  function _blankItem() {
    return { id: Date.now() + Math.random(), name: '', description: '', qty: 1, unit: 'Nos', rate: 0, taxRate: 18, taxAmount: 0, subTotal: 0, total: 0 };
  }

  function addItem() {
    _state.items.push(_blankItem());
    renderItemsTable();
  }

  function removeItem(idx) {
    _state.items.splice(idx, 1);
    if (!_state.items.length) _state.items.push(_blankItem());
    renderItemsTable();
  }

  function renderItemsTable() {
    const tbody = document.getElementById('po-items-body');
    const tfoot = document.getElementById('po-tfoot');
    if (!tbody) return;

    tbody.innerHTML = _state.items.map((item, i) => `
      <tr>
        <td style="color:var(--text-muted);text-align:center">${i + 1}</td>
        <td>
          <input placeholder="Item name" value="${item.name || ''}" oninput="PurchaseOrder.updateItem(${i},'name',this.value)" />
          <input placeholder="Description / spec" value="${item.description || ''}" style="margin-top:4px;font-size:12px;color:var(--text-muted)"
            oninput="PurchaseOrder.updateItem(${i},'description',this.value)" />
        </td>
        <td><input type="number" min="1" value="${item.qty || 1}" oninput="PurchaseOrder.updateItem(${i},'qty',this.value)" style="width:70px" /></td>
        <td>
          <select oninput="PurchaseOrder.updateItem(${i},'unit',this.value)" style="width:70px">
            ${['Nos','Kg','Ltrs','Mtr','Box','Set','Pcs'].map(u => `<option ${item.unit===u?'selected':''}>${u}</option>`).join('')}
          </select>
        </td>
        <td><input type="number" min="0" step="0.01" value="${item.rate || 0}" oninput="PurchaseOrder.updateItem(${i},'rate',this.value)" style="width:100px" /></td>
        <td>
          <select onchange="PurchaseOrder.updateItem(${i},'taxRate',this.value)" style="width:70px">
            ${[0,5,12,18,28].map(r => `<option value="${r}" ${item.taxRate==r?'selected':''}>${r}%</option>`).join('')}
          </select>
        </td>
        <td id="po-tax-${i}" class="subtotal">${UI.fmtCurrency(item.taxAmount)}</td>
        <td id="po-total-${i}" class="subtotal" style="font-weight:700">${UI.fmtCurrency(item.total)}</td>
        <td><button type="button" style="background:none;border:none;color:var(--danger);cursor:pointer;padding:4px"
          onclick="PurchaseOrder.removeItem(${i})">${UI.icons.trash}</button></td>
      </tr>`).join('');

    updateTotals();
  }

  function updateItem(idx, field, value) {
    if (['qty','rate','taxRate'].includes(field)) {
      _state.items[idx][field] = parseFloat(value) || 0;
    } else {
      _state.items[idx][field] = value;
    }
    const item      = _state.items[idx];
    item.subTotal   = item.qty * item.rate;
    item.taxAmount  = item.subTotal * (item.taxRate / 100);
    item.total      = item.subTotal + item.taxAmount;

    const taxCell   = document.getElementById(`po-tax-${idx}`);
    const totalCell = document.getElementById(`po-total-${idx}`);
    if (taxCell)   taxCell.textContent   = UI.fmtCurrency(item.taxAmount);
    if (totalCell) totalCell.textContent = UI.fmtCurrency(item.total);
    updateTotals();
  }

  function updateTotals() {
    const tfoot = document.getElementById('po-tfoot');
    if (!tfoot) return;

    const subTotal  = _state.items.reduce((s, i) => s + (i.subTotal   || 0), 0);
    const taxTotal  = _state.items.reduce((s, i) => s + (i.taxAmount  || 0), 0);
    const grandTotal= _state.items.reduce((s, i) => s + (i.total      || 0), 0);

    tfoot.innerHTML = `
      <tr><td colspan="7" style="text-align:right;color:var(--text-muted)">Sub Total</td>
        <td style="font-weight:600">${UI.fmtCurrency(subTotal)}</td><td></td></tr>
      <tr><td colspan="7" style="text-align:right;color:var(--text-muted)">Total Tax</td>
        <td style="font-weight:600">${UI.fmtCurrency(taxTotal)}</td><td></td></tr>
      <tr><td colspan="7" style="text-align:right;font-weight:700;font-size:14px">Grand Total</td>
        <td style="font-weight:700;font-size:16px;color:var(--primary)">${UI.fmtCurrency(grandTotal)}</td><td></td></tr>`;
  }

  function _collectForm() {
    const subTotal  = _state.items.reduce((s, i) => s + (i.subTotal  || 0), 0);
    const taxTotal  = _state.items.reduce((s, i) => s + (i.taxAmount || 0), 0);
    const total     = _state.items.reduce((s, i) => s + (i.total     || 0), 0);
    return {
      vendorName:       document.getElementById('po-vendor')?.value.trim(),
      poDate:           document.getElementById('po-date')?.value,
      deliveryDate:     document.getElementById('po-delivery-date')?.value,
      paymentTerms:     document.getElementById('po-payment-terms')?.value,
      deliveryTerms:    document.getElementById('po-delivery-terms')?.value,
      reference:        document.getElementById('po-reference')?.value,
      vendorAddress:    document.getElementById('po-vendor-address')?.value,
      deliveryAddress:  document.getElementById('po-delivery-address')?.value,
      terms:            document.getElementById('po-terms')?.value,
      notes:            document.getElementById('po-notes')?.value,
      items:            _state.items,
      subTotal, taxTotal, totalAmount: total,
      quotationId:      _state.qt?.id || _state.po?.quotationId,
    };
  }

  async function savePO(action) {
    const data = _collectForm();
    if (!data.vendorName) { Toast.error('Vendor name is required.'); return; }
    if (!data.items.some(i => i.name)) { Toast.error('Add at least one line item.'); return; }

    // ── Vendor validation against Zoho Books ──────────────────────────────
    Loading.show();
    try {
      const lookup = await API.Vendors.lookup(data.vendorName);
      if (!lookup.exists) {
        Loading.hide();
        _showVendorNotFoundAlert(data.vendorName);
        return;
      }
    } catch (e) {
      // If lookup fails (network), warn but allow to continue (don't block)
      Toast.warning('Could not verify vendor against Zoho Books. Proceeding anyway.');
    }

    try {
      let po;
      if (_state.editing) {
        po = await API.PO.update(_state.editing, data);
      } else {
        po = await API.PO.create(data);
      }

      if (action === 'issue') {
        await API.PO.submit(po.id);
        Toast.success('Purchase order issued.');
      } else {
        Toast.success('Purchase order saved as draft.');
      }
      await renderList();
    } catch (e) {
      Toast.error(e.message);
    } finally {
      Loading.hide();
    }
  }

  function _showVendorNotFoundAlert(vendorName) {
    // Render an inline alert inside the form instead of a bare browser alert
    // so the user has a direct link to the Vendors module and Zoho Books.
    const existing = document.getElementById('vendor-not-found-alert');
    if (existing) existing.remove();

    const vendorField = document.getElementById('po-vendor');
    if (!vendorField) return;

    const alertEl = document.createElement('div');
    alertEl.id    = 'vendor-not-found-alert';
    alertEl.className = 'alert alert-danger';
    alertEl.style.marginTop = '8px';
    alertEl.innerHTML = `
      <div>
        <strong>Vendor not found in Zoho Books</strong><br/>
        "<em>${vendorName}</em>" does not exist in your Zoho Books vendor list.
        Please create the vendor in Zoho Books first, then sync and create the PO.
        <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">
          <a href="https://books.zoho.in/app#/contacts/vendors/new" target="_blank"
            class="btn btn-danger btn-sm">
            ${UI.icons.plus} Create Vendor in Zoho Books
          </a>
          <button class="btn btn-outline btn-sm" onclick="App.navigate('vendors')">
            ${UI.icons.eye} View Vendor Directory
          </button>
          <button class="btn btn-ghost btn-sm" onclick="document.getElementById('vendor-not-found-alert').remove()">
            Dismiss
          </button>
        </div>
      </div>`;

    // Insert directly below the vendor input
    vendorField.closest('.form-group').appendChild(alertEl);
    alertEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  // ── ZOHO BOOKS SYNC ───────────────────────────────────────────────────────
  async function syncToBooks(id) {
    if (!confirm('Sync this PO to Zoho Books? This will create a Purchase Order in your Zoho Books account.')) return;
    Loading.show();
    try {
      const resp = await API.PO.syncBooks(id);
      Toast.success(`Synced to Zoho Books! PO ID: ${resp.zohoPOId}`);
      await loadList();
    } catch (e) {
      Toast.error('Zoho Books sync failed: ' + e.message);
    } finally {
      Loading.hide();
    }
  }

  // ── DETAIL VIEW ───────────────────────────────────────────────────────────
  async function viewDetail(id) {
    Loading.show();
    try {
      const [po, history] = await Promise.all([API.PO.get(id), API.PO.history(id)]);
      document.getElementById('modal-detail-title').textContent = `${po.poNumber} – ${po.vendorName}`;

      const tabs = `<div class="tab-bar">
        <div class="tab-item active" onclick="UI_switchTab(this,'pod-info')">Details</div>
        <div class="tab-item" onclick="UI_switchTab(this,'pod-items')">Line Items</div>
        <div class="tab-item" onclick="UI_switchTab(this,'pod-history')">History</div>
      </div>`;

      document.getElementById('modal-detail-body').innerHTML = tabs + `
        <div id="pod-info" class="tab-panel active">
          ${UI.detailRow('PO Number',       po.poNumber)}
          ${UI.detailRow('Status',          UI.badgeHtml(po.status))}
          ${UI.detailRow('Vendor',          po.vendorName)}
          ${UI.detailRow('PO Date',         UI.fmtDate(po.poDate))}
          ${UI.detailRow('Delivery Date',   UI.fmtDate(po.deliveryDate))}
          ${UI.detailRow('Payment Terms',   po.paymentTerms)}
          ${UI.detailRow('Delivery Terms',  po.deliveryTerms)}
          ${UI.detailRow('Reference',       po.reference)}
          ${UI.detailRow('Linked QT',       po.qtNumber)}
          ${UI.detailRow('Sub Total',       UI.fmtCurrency(po.subTotal))}
          ${UI.detailRow('Tax Total',       UI.fmtCurrency(po.taxTotal))}
          ${UI.detailRow('Grand Total',     UI.fmtCurrency(po.totalAmount))}
          ${po.zohoBooksId ? UI.detailRow('Zoho Books ID', `<a href="${po.zohoBooksUrl}" target="_blank">${po.zohoBooksId}</a>`) : ''}
          ${UI.detailRow('Vendor Address',  po.vendorAddress)}
          ${UI.detailRow('Delivery Address',po.deliveryAddress)}
          ${UI.detailRow('Terms',           po.terms)}
        </div>
        <div id="pod-items" class="tab-panel">
          <div class="table-wrap">
            <table class="subform-table">
              <thead><tr><th>#</th><th>Item</th><th>Description</th><th>Qty</th><th>Unit</th><th>Rate</th><th>Tax%</th><th>Tax Amt</th><th>Total</th></tr></thead>
              <tbody>${(po.items||[]).map((it,i)=>`<tr>
                <td>${i+1}</td><td><strong>${it.name}</strong></td><td>${it.description||'—'}</td>
                <td>${it.qty}</td><td>${it.unit}</td><td>${UI.fmtCurrency(it.rate)}</td>
                <td>${it.taxRate}%</td><td>${UI.fmtCurrency(it.taxAmount)}</td>
                <td><strong>${UI.fmtCurrency(it.total)}</strong></td>
              </tr>`).join('')}</tbody>
              <tfoot>
                <tr><td colspan="8" style="text-align:right;font-weight:600">Grand Total</td>
                  <td style="font-weight:700;font-size:15px">${UI.fmtCurrency(po.totalAmount)}</td></tr>
              </tfoot>
            </table>
          </div>
        </div>
        <div id="pod-history" class="tab-panel">
          <div class="timeline">
            ${(history||[]).map(h=>`<div class="timeline-item">
              <div class="timeline-icon ${h.action}">•</div>
              <div class="timeline-content">
                <div class="event">${h.action}</div>
                <div class="who">by ${h.userName}</div>
                <div class="when">${UI.fmtDateTime(h.createdAt)}</div>
              </div>
            </div>`).join('')}
          </div>
        </div>`;

      let footerExtra = '';
      if (po.status !== 'synced' && Auth.requireRole('finance', 'admin')) {
        footerExtra = `<button class="btn btn-outline" onclick="PurchaseOrder.syncToBooks('${po.id}');UI.closeModal('modal-detail')">${UI.icons.books} Sync to Zoho Books</button>`;
      }
      document.getElementById('modal-detail-footer').innerHTML =
        `<button class="btn btn-outline" onclick="UI.closeModal('modal-detail')">Close</button>
         <button class="btn btn-ghost" onclick="PurchaseOrder.download('${po.id}')">${UI.icons.download} Download PDF</button>
         ${footerExtra}`;

      UI.openModal('modal-detail');
    } catch (e) { Toast.error(e.message); }
    finally { Loading.hide(); }
  }

  // ── DOWNLOAD PDF ──────────────────────────────────────────────────────────
  async function download(id) {
    Loading.show();
    try {
      const po = await API.PO.get(id);
      _printPO(po);
    } catch (e) { Toast.error(e.message); }
    finally { Loading.hide(); }
  }

  function _printPO(po) {
    const win = window.open('', '_blank');
    win.document.write(`<!DOCTYPE html><html><head><title>PO – ${po.poNumber}</title>
      <style>
        body{font-family:Arial,sans-serif;margin:40px;color:#1e2a3a;font-size:13px}
        .header{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:24px}
        h1{color:#1a2e4a;font-size:22px;margin-bottom:4px}
        .meta{color:#6b7a90;font-size:12px}
        table{width:100%;border-collapse:collapse}
        th{background:#1a2e4a;color:#fff;padding:10px;text-align:left;font-size:12px}
        td{padding:9px 10px;border-bottom:1px solid #dde2ec}
        tfoot td{font-weight:700;background:#f4f6f9}
        .info-grid{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:24px}
        .info-box{background:#f4f6f9;padding:14px;border-radius:6px}
        .info-box h4{font-size:11px;text-transform:uppercase;color:#6b7a90;margin-bottom:6px}
        .total-box{text-align:right;margin-top:16px}
      </style></head><body>
      <div class="header">
        <div>
          <h1>Purchase Order</h1>
          <div class="meta">${po.poNumber} | ${UI.fmtDate(po.poDate)}</div>
          ${po.qtNumber ? `<div class="meta">Linked Quotation: ${po.qtNumber}</div>` : ''}
        </div>
        <div style="text-align:right">
          <div style="font-size:11px;color:#6b7a90">Status</div>
          <div style="font-weight:700;color:#1a2e4a;font-size:16px">${po.status.toUpperCase()}</div>
        </div>
      </div>
      <div class="info-grid">
        <div class="info-box"><h4>Vendor</h4><strong>${po.vendorName}</strong><br/>${po.vendorAddress || ''}</div>
        <div class="info-box"><h4>Delivery To</h4>${po.deliveryAddress || 'As per PO terms'}</div>
        <div class="info-box"><h4>Payment Terms</h4>${po.paymentTerms}</div>
        <div class="info-box"><h4>Expected Delivery</h4>${UI.fmtDate(po.deliveryDate)}</div>
      </div>
      <table>
        <thead><tr><th>#</th><th>Item</th><th>Description</th><th>Qty</th><th>Unit</th><th>Rate (₹)</th><th>Tax</th><th>Tax Amt (₹)</th><th>Total (₹)</th></tr></thead>
        <tbody>${(po.items||[]).map((it,i)=>`<tr>
          <td>${i+1}</td><td>${it.name}</td><td>${it.description||''}</td>
          <td>${it.qty}</td><td>${it.unit}</td><td>${UI.fmtCurrency(it.rate)}</td>
          <td>${it.taxRate}%</td><td>${UI.fmtCurrency(it.taxAmount)}</td>
          <td><strong>${UI.fmtCurrency(it.total)}</strong></td>
        </tr>`).join('')}</tbody>
        <tfoot>
          <tr><td colspan="8" style="text-align:right">Sub Total</td><td>${UI.fmtCurrency(po.subTotal)}</td></tr>
          <tr><td colspan="8" style="text-align:right">Tax Total</td><td>${UI.fmtCurrency(po.taxTotal)}</td></tr>
          <tr><td colspan="8" style="text-align:right;font-size:15px">Grand Total</td><td style="font-size:15px">${UI.fmtCurrency(po.totalAmount)}</td></tr>
        </tfoot>
      </table>
      ${po.terms ? `<div style="margin-top:24px"><strong>Terms &amp; Conditions:</strong><br/>${po.terms}</div>` : ''}
      <div style="margin-top:40px;font-size:11px;color:#6b7a90">Generated by ProcureFlow | ${new Date().toLocaleString()}</div>
      </body></html>`);
    win.document.close();
    win.print();
  }

  return {
    renderList, loadList, showForm,
    addItem, removeItem, updateItem,
    savePO, syncToBooks,
    viewDetail, download,
    onSearch, onFilterStatus,
    onVendorInput, selectVendor, showVendorDropdown, hideVendorDropdown,
  };
})();
