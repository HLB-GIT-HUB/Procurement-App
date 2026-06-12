/**
 * purchase-request.js
 * Handles: list view, create/edit form, submit to founder, approve/reject (founder)
 */

const PurchaseRequest = (() => {

  let _state = {
    list:        [],
    currentPage: 1,
    totalPages:  1,
    filter:      { status: '', search: '' },
    editing:     null,   // null = new, id = editing existing
    items:       [],     // subform rows
  };

  // ── LOCATIONS & ASSET TYPES ───────────────────────────────────────────────
  const LOCATIONS    = ['Head Office', 'Branch Office – Mumbai', 'Branch Office – Delhi', 'Data Centre', 'Remote Site'];
  const ASSET_TYPES  = ['Computer & Peripherals', 'Networking Equipment', 'Server & Storage', 'Office Furniture', 'Software Licenses', 'Telecom Equipment', 'Security Systems', 'AV Equipment', 'Other'];

  // ── LIST PAGE ─────────────────────────────────────────────────────────────
  async function renderList() {
    const user = Auth.getUser();
    const canCreate = Auth.requireRole('it', 'admin');

    UI.setTopbar('Purchase Requests', 'Manage and track all procurement requests');
    UI.setTopbarActions(canCreate
      ? `<button class="btn btn-accent" onclick="PurchaseRequest.showForm()">${UI.icons.plus} New Request</button>`
      : '');

    UI.setContent(`
      <div class="filter-bar">
        <div class="search-box">
          <svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <input id="pr-search" placeholder="Search by title, PR number…" oninput="PurchaseRequest.onSearch(this.value)" />
        </div>
        <select class="form-control" style="width:auto" onchange="PurchaseRequest.onFilterStatus(this.value)">
          <option value="">All Status</option>
          <option value="draft">Draft</option>
          <option value="pending">Pending Approval</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="converted">Converted to Quotation</option>
        </select>
        <button class="btn btn-outline btn-sm" onclick="PurchaseRequest.loadList()">Refresh</button>
      </div>
      <div class="card">
        <div class="card-body" style="padding:0">
          <div class="table-wrap">
            <table id="pr-table">
              <thead><tr>
                <th>PR No.</th><th>Title</th><th>Location</th><th>Asset Type</th>
                <th>Total Amount</th><th>Submitted By</th><th>Date</th><th>Status</th><th>Actions</th>
              </tr></thead>
              <tbody id="pr-tbody"><tr><td colspan="9" style="text-align:center;padding:40px;color:var(--text-muted)">Loading…</td></tr></tbody>
            </table>
          </div>
          <div id="pr-pagination" style="padding:16px 20px;"></div>
        </div>
      </div>`);

    await loadList();
  }

  async function loadList(page = 1) {
    try {
      const params = {
        page,
        status: _state.filter.status,
        search: _state.filter.search,
        limit:  15,
      };
      const data = await API.PR.list(params);
      _state.list        = data.records || [];
      _state.currentPage = data.page    || 1;
      _state.totalPages  = data.totalPages || 1;
      renderTable();
    } catch (e) {
      Toast.error(e.message);
    }
  }

  function renderTable() {
    const tbody = document.getElementById('pr-tbody');
    if (!tbody) return;
    const user = Auth.getUser();

    if (!_state.list.length) {
      tbody.innerHTML = `<tr><td colspan="9">
        <div class="empty-state">${UI.icons.pr}<h4>No purchase requests found</h4>
        <p>Create a new request using the button above.</p></div></td></tr>`;
      return;
    }

    tbody.innerHTML = _state.list.map(pr => {
      const actions = _buildActions(pr, user);
      return `<tr>
        <td><strong style="color:var(--primary)">${pr.prNumber || '—'}</strong></td>
        <td>${pr.title}</td>
        <td>${pr.location}</td>
        <td>${pr.assetType}</td>
        <td style="font-weight:600">${UI.fmtCurrency(pr.totalAmount)}</td>
        <td>${pr.submittedByName || '—'}</td>
        <td>${UI.fmtDate(pr.createdAt)}</td>
        <td>${UI.badgeHtml(pr.status)}</td>
        <td><div style="display:flex;gap:6px;flex-wrap:wrap">${actions}</div></td>
      </tr>`;
    }).join('');

    document.getElementById('pr-pagination').innerHTML =
      UI.paginationHtml(_state.currentPage, _state.totalPages, 'PurchaseRequest.loadList');
  }

  function _buildActions(pr, user) {
    let html = `<button class="btn btn-ghost btn-sm" title="View" onclick="PurchaseRequest.viewDetail('${pr.id}')">${UI.icons.eye}</button>`;

    // IT / Admin: edit draft
    if (['draft'].includes(pr.status) && Auth.requireRole('it', 'admin')) {
      html += `<button class="btn btn-outline btn-sm" onclick="PurchaseRequest.showForm('${pr.id}')">${UI.icons.edit} Edit</button>`;
    }
    // IT: submit pending
    if (pr.status === 'draft' && Auth.requireRole('it', 'admin')) {
      html += `<button class="btn btn-primary btn-sm" onclick="PurchaseRequest.submit('${pr.id}')">Submit</button>`;
    }
    // Founder: approve / reject
    if (pr.status === 'pending' && Auth.requireRole('founder', 'admin')) {
      html += `<button class="btn btn-success btn-sm" onclick="PurchaseRequest.openApproval('${pr.id}')">${UI.icons.check} Review</button>`;
    }
    // IT / Admin: convert approved PR to quotation
    if (pr.status === 'approved' && Auth.requireRole('it', 'admin')) {
      html += `<button class="btn btn-accent btn-sm" onclick="PurchaseRequest.convertToQuotation('${pr.id}')">${UI.icons.convert} Convert</button>`;
    }
    // Download PDF
    html += `<button class="btn btn-ghost btn-sm" title="Download" onclick="PurchaseRequest.download('${pr.id}')">${UI.icons.download}</button>`;
    return html;
  }

  function onSearch(val) {
    _state.filter.search = val;
    clearTimeout(_state._searchTimer);
    _state._searchTimer = setTimeout(() => loadList(1), 350);
  }

  function onFilterStatus(val) {
    _state.filter.status = val;
    loadList(1);
  }

  // ── FORM ──────────────────────────────────────────────────────────────────
  async function showForm(id = null) {
    _state.editing = id;
    _state.items   = id ? [] : [_blankItem()];
    UI.setActivePage('purchase-requests');

    let pr = null;
    if (id) {
      try {
        Loading.show();
        pr = await API.PR.get(id);
        _state.items = pr.items || [_blankItem()];
      } catch (e) { Toast.error(e.message); return; }
      finally { Loading.hide(); }
    }

    const title = id ? `Edit Purchase Request – ${pr.prNumber}` : 'New Purchase Request';
    UI.setTopbar(title, id ? 'Modify draft and resubmit' : 'Submit a new asset procurement request');
    UI.setTopbarActions(`<button class="btn btn-outline" onclick="PurchaseRequest.renderList()">← Back to List</button>`);

    UI.setContent(`
      <div class="card">
        <div class="card-header">
          <svg width="18" height="18" fill="none" stroke="var(--primary)" stroke-width="2" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
          <h3>${title}</h3>
        </div>
        <div class="card-body">
          <form id="pr-form" onsubmit="return false">

            <!-- Header info -->
            <div class="form-grid" style="margin-bottom:24px">
              <div class="form-group">
                <label class="form-label">Request Title *</label>
                <input class="form-control" id="pr-title" placeholder="e.g. Laptops for Sales Team Q4" value="${pr?.title || ''}" required />
              </div>
              <div class="form-group">
                <label class="form-label">Location *</label>
                <select class="form-control" id="pr-location">
                  ${LOCATIONS.map(l => `<option ${pr?.location === l ? 'selected' : ''}>${l}</option>`).join('')}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">Type of Asset *</label>
                <select class="form-control" id="pr-asset-type">
                  ${ASSET_TYPES.map(a => `<option ${pr?.assetType === a ? 'selected' : ''}>${a}</option>`).join('')}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">Required By Date</label>
                <input class="form-control" type="date" id="pr-required-date" value="${pr?.requiredDate || ''}" />
              </div>
              <div class="form-group full">
                <label class="form-label">Business Justification / Description *</label>
                <textarea class="form-control" id="pr-description" rows="3" placeholder="Explain why these assets are needed…">${pr?.description || ''}</textarea>
              </div>
            </div>

            <!-- Items sub-form -->
            <div style="margin-bottom:24px">
              <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px">
                <h4 style="font-size:14px;font-weight:600">Asset Line Items</h4>
                <span style="font-size:12px;color:var(--text-muted)">Add all assets to be procured</span>
              </div>
              <div class="table-wrap">
                <table class="subform-table" id="pr-items-table">
                  <thead><tr>
                    <th style="width:30px">#</th>
                    <th>Asset Name *</th>
                    <th>Specifications / Description</th>
                    <th style="width:90px">Qty *</th>
                    <th style="width:130px">Rate / Unit (₹) *</th>
                    <th style="width:130px">Sub Total (₹)</th>
                    <th style="width:40px"></th>
                  </tr></thead>
                  <tbody id="pr-items-body"></tbody>
                  <tfoot>
                    <tr>
                      <td colspan="5" style="text-align:right;font-weight:600;">Grand Total</td>
                      <td id="pr-grand-total" style="font-weight:700;font-size:15px;color:var(--primary)">₹ 0.00</td>
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              <button type="button" class="add-row-btn" onclick="PurchaseRequest.addItem()">
                ${UI.icons.plus} Add Item
              </button>
            </div>

            <div class="form-actions">
              <button type="button" class="btn btn-outline" onclick="PurchaseRequest.renderList()">Cancel</button>
              <button type="button" class="btn btn-ghost" onclick="PurchaseRequest.save('draft')">Save as Draft</button>
              <button type="button" class="btn btn-accent" onclick="PurchaseRequest.save('submit')">Submit for Approval</button>
            </div>
          </form>
        </div>
      </div>`);

    renderItems();
  }

  function _blankItem() {
    return { id: Date.now() + Math.random(), name: '', description: '', qty: 1, rate: 0, subTotal: 0 };
  }

  function addItem() {
    _state.items.push(_blankItem());
    renderItems();
  }

  function removeItem(idx) {
    _state.items.splice(idx, 1);
    if (!_state.items.length) _state.items.push(_blankItem());
    renderItems();
  }

  function renderItems() {
    const tbody = document.getElementById('pr-items-body');
    if (!tbody) return;

    tbody.innerHTML = _state.items.map((item, i) => `
      <tr>
        <td style="color:var(--text-muted);text-align:center">${i + 1}</td>
        <td><input placeholder="Asset name" value="${item.name || ''}" oninput="PurchaseRequest.updateItem(${i},'name',this.value)" /></td>
        <td><input placeholder="Specs / description" value="${item.description || ''}" oninput="PurchaseRequest.updateItem(${i},'description',this.value)" /></td>
        <td><input type="number" min="1" value="${item.qty || 1}" oninput="PurchaseRequest.updateItem(${i},'qty',this.value)" /></td>
        <td><input type="number" min="0" step="0.01" value="${item.rate || 0}" oninput="PurchaseRequest.updateItem(${i},'rate',this.value)" /></td>
        <td class="subtotal">${UI.fmtCurrency(item.subTotal)}</td>
        <td><button type="button" style="background:none;border:none;color:var(--danger);cursor:pointer;padding:4px" onclick="PurchaseRequest.removeItem(${i})">${UI.icons.trash}</button></td>
      </tr>`).join('');

    updateGrandTotal();
  }

  function updateItem(idx, field, value) {
    if (field === 'qty' || field === 'rate') {
      _state.items[idx][field] = parseFloat(value) || 0;
      _state.items[idx].subTotal = _state.items[idx].qty * _state.items[idx].rate;
    } else {
      _state.items[idx][field] = value;
    }
    // Update just the subtotal cell without full re-render (avoid focus loss)
    const tbody = document.getElementById('pr-items-body');
    if (tbody) {
      const rows  = tbody.querySelectorAll('tr');
      const stCell = rows[idx]?.querySelector('.subtotal');
      if (stCell) stCell.textContent = UI.fmtCurrency(_state.items[idx].subTotal);
    }
    updateGrandTotal();
  }

  function updateGrandTotal() {
    const total = _state.items.reduce((s, it) => s + (it.subTotal || 0), 0);
    const el = document.getElementById('pr-grand-total');
    if (el) el.textContent = UI.fmtCurrency(total);
  }

  function _collectForm() {
    return {
      title:        document.getElementById('pr-title')?.value.trim(),
      location:     document.getElementById('pr-location')?.value,
      assetType:    document.getElementById('pr-asset-type')?.value,
      requiredDate: document.getElementById('pr-required-date')?.value,
      description:  document.getElementById('pr-description')?.value.trim(),
      items:        _state.items,
      totalAmount:  _state.items.reduce((s, i) => s + (i.subTotal || 0), 0),
    };
  }

  async function save(action) {
    const data = _collectForm();
    if (!data.title) { Toast.error('Request title is required.'); return; }
    if (!data.description) { Toast.error('Business justification is required.'); return; }
    if (!_state.items.some(i => i.name)) { Toast.error('Add at least one asset line item.'); return; }

    Loading.show();
    try {
      let pr;
      if (_state.editing) {
        pr = await API.PR.update(_state.editing, data);
      } else {
        pr = await API.PR.create(data);
      }

      if (action === 'submit') {
        await API.PR.submit(pr.id);
        Toast.success('Purchase request submitted for founder approval.');
      } else {
        Toast.success('Purchase request saved as draft.');
      }
      await renderList();
    } catch (e) {
      Toast.error(e.message);
    } finally {
      Loading.hide();
    }
  }

  async function submit(id) {
    if (!confirm('Submit this purchase request to the Founder for approval?')) return;
    Loading.show();
    try {
      await API.PR.submit(id);
      Toast.success('Submitted for approval.');
      await loadList();
    } catch (e) {
      Toast.error(e.message);
    } finally {
      Loading.hide();
    }
  }

  // ── APPROVAL MODAL ────────────────────────────────────────────────────────
  let _approvalTarget = null;

  async function openApproval(id) {
    _approvalTarget = id;
    Loading.show();
    try {
      const pr = await API.PR.get(id);
      document.getElementById('modal-approval-title').textContent = `Review – ${pr.prNumber}`;
      document.getElementById('approval-remarks').value = '';

      document.getElementById('modal-approval-detail').innerHTML = `
        <div style="background:var(--bg);border-radius:8px;padding:16px;margin-bottom:8px">
          ${UI.detailRow('PR Number',   pr.prNumber)}
          ${UI.detailRow('Title',       pr.title)}
          ${UI.detailRow('Location',    pr.location)}
          ${UI.detailRow('Asset Type',  pr.assetType)}
          ${UI.detailRow('Description', pr.description)}
          ${UI.detailRow('Total Amount',UI.fmtCurrency(pr.totalAmount))}
          ${UI.detailRow('Submitted By',pr.submittedByName)}
          ${UI.detailRow('Required By', UI.fmtDate(pr.requiredDate))}
        </div>
        <div style="margin-top:12px">
          <strong style="font-size:13px">Items (${pr.items?.length || 0})</strong>
          <div class="table-wrap" style="margin-top:8px">
            <table class="subform-table">
              <thead><tr><th>#</th><th>Asset</th><th>Qty</th><th>Rate</th><th>Sub Total</th></tr></thead>
              <tbody>${(pr.items || []).map((it, i) => `<tr>
                <td>${i+1}</td><td>${it.name}</td><td>${it.qty}</td>
                <td>${UI.fmtCurrency(it.rate)}</td>
                <td>${UI.fmtCurrency(it.subTotal)}</td>
              </tr>`).join('')}</tbody>
              <tfoot><tr><td colspan="4" style="text-align:right;font-weight:600">Total</td>
                <td style="font-weight:700">${UI.fmtCurrency(pr.totalAmount)}</td></tr></tfoot>
            </table>
          </div>
        </div>`;

      document.getElementById('btn-approve-action').onclick = () => approveAction('approve');
      document.getElementById('btn-reject-action').onclick  = () => approveAction('reject');
      UI.openModal('modal-approval');
    } catch (e) {
      Toast.error(e.message);
    } finally {
      Loading.hide();
    }
  }

  async function approveAction(action) {
    const remarks = document.getElementById('approval-remarks').value.trim();
    if (action === 'reject' && !remarks) {
      Toast.error('Please provide remarks when rejecting a request.');
      return;
    }
    Loading.show();
    try {
      if (action === 'approve') {
        await API.PR.approve(_approvalTarget, remarks);
        Toast.success('Purchase request approved.');
      } else {
        await API.PR.reject(_approvalTarget, remarks);
        Toast.warning('Purchase request rejected.');
      }
      UI.closeModal('modal-approval');
      await loadList();
    } catch (e) {
      Toast.error(e.message);
    } finally {
      Loading.hide();
    }
  }

  // ── DETAIL VIEW ───────────────────────────────────────────────────────────
  async function viewDetail(id) {
    Loading.show();
    try {
      const [pr, history] = await Promise.all([API.PR.get(id), API.PR.history(id)]);

      document.getElementById('modal-detail-title').textContent = `${pr.prNumber} – ${pr.title}`;

      const tabs = `
        <div class="tab-bar">
          <div class="tab-item active" onclick="UI_switchTab(this,'tab-pr-info')">Details</div>
          <div class="tab-item" onclick="UI_switchTab(this,'tab-pr-items')">Items</div>
          <div class="tab-item" onclick="UI_switchTab(this,'tab-pr-history')">History</div>
        </div>`;

      document.getElementById('modal-detail-body').innerHTML = tabs + `
        <div id="tab-pr-info" class="tab-panel active">
          ${UI.detailRow('PR Number',   pr.prNumber)}
          ${UI.detailRow('Status',      UI.badgeHtml(pr.status))}
          ${UI.detailRow('Title',       pr.title)}
          ${UI.detailRow('Location',    pr.location)}
          ${UI.detailRow('Asset Type',  pr.assetType)}
          ${UI.detailRow('Description', pr.description)}
          ${UI.detailRow('Total Amount',UI.fmtCurrency(pr.totalAmount))}
          ${UI.detailRow('Required By', UI.fmtDate(pr.requiredDate))}
          ${UI.detailRow('Submitted By',pr.submittedByName)}
          ${UI.detailRow('Created',     UI.fmtDateTime(pr.createdAt))}
          ${pr.remarks ? UI.detailRow('Founder Remarks', `<em>${pr.remarks}</em>`) : ''}
        </div>

        <div id="tab-pr-items" class="tab-panel">
          <div class="table-wrap">
            <table class="subform-table">
              <thead><tr><th>#</th><th>Asset Name</th><th>Description</th><th>Qty</th><th>Rate/Unit</th><th>Sub Total</th></tr></thead>
              <tbody>${(pr.items || []).map((it, i) => `<tr>
                <td>${i+1}</td><td><strong>${it.name}</strong></td><td>${it.description || '—'}</td>
                <td>${it.qty}</td><td>${UI.fmtCurrency(it.rate)}</td><td>${UI.fmtCurrency(it.subTotal)}</td>
              </tr>`).join('')}</tbody>
              <tfoot><tr><td colspan="5" style="text-align:right;font-weight:700">Grand Total</td>
                <td style="font-weight:700;font-size:15px">${UI.fmtCurrency(pr.totalAmount)}</td></tr></tfoot>
            </table>
          </div>
        </div>

        <div id="tab-pr-history" class="tab-panel">
          <div class="timeline">
            ${(history || []).map(h => `
              <div class="timeline-item">
                <div class="timeline-icon ${h.action}">${_historyIcon(h.action)}</div>
                <div class="timeline-content">
                  <div class="event">${_historyLabel(h.action)}</div>
                  <div class="who">by ${h.userName} (${UI.roleLabel(h.userRole)})</div>
                  <div class="when">${UI.fmtDateTime(h.createdAt)}</div>
                  ${h.remarks ? `<div class="remark">"${h.remarks}"</div>` : ''}
                </div>
              </div>`).join('')}
          </div>
        </div>`;

      // Dynamic footer actions
      let footerExtra = '';
      if (pr.status === 'approved' && Auth.requireRole('it', 'admin')) {
        footerExtra = `<button class="btn btn-accent" onclick="PurchaseRequest.convertToQuotation('${pr.id}');UI.closeModal('modal-detail')">${UI.icons.convert} Convert to Quotation</button>`;
      }
      document.getElementById('modal-detail-footer').innerHTML =
        `<button class="btn btn-outline" onclick="UI.closeModal('modal-detail')">Close</button>
         <button class="btn btn-ghost" onclick="PurchaseRequest.download('${pr.id}')">${UI.icons.download} Download PDF</button>
         ${footerExtra}`;

      UI.openModal('modal-detail');
    } catch (e) {
      Toast.error(e.message);
    } finally {
      Loading.hide();
    }
  }

  function _historyIcon(action) {
    const map = { created:'📝', submitted:'📤', approved:'✓', rejected:'✕', draft:'💾', converted:'🔄' };
    return map[action] || '•';
  }

  function _historyLabel(action) {
    const map = { created:'Created', submitted:'Submitted for Approval', approved:'Approved', rejected:'Rejected', draft:'Saved as Draft', converted:'Converted to Quotation' };
    return map[action] || action;
  }

  // ── CONVERT TO QUOTATION ──────────────────────────────────────────────────
  async function convertToQuotation(prId) {
    if (!confirm('Convert this approved purchase request into a Quotation?')) return;
    Loading.show();
    try {
      const qt = await API.QT.create({ purchaseRequestId: prId });
      Toast.success('Quotation created successfully!');
      App.navigate('quotations');
    } catch (e) {
      Toast.error(e.message);
    } finally {
      Loading.hide();
    }
  }

  // ── DOWNLOAD ──────────────────────────────────────────────────────────────
  async function download(id) {
    Toast.info('Generating PDF…');
    try {
      const pr = await API.PR.get(id);
      _printPR(pr);
    } catch (e) {
      Toast.error(e.message);
    }
  }

  function _printPR(pr) {
    const win = window.open('', '_blank');
    win.document.write(`<!DOCTYPE html><html><head><title>${pr.prNumber}</title>
      <style>
        body{font-family:Arial,sans-serif;margin:40px;color:#1e2a3a}
        h1{color:#1a2e4a;margin-bottom:4px}
        .meta{color:#6b7a90;font-size:13px;margin-bottom:24px}
        table{width:100%;border-collapse:collapse;font-size:13px}
        th{background:#1a2e4a;color:#fff;padding:10px;text-align:left}
        td{padding:9px 10px;border-bottom:1px solid #dde2ec}
        tfoot td{font-weight:700;font-size:15px;background:#f4f6f9}
        .badge{padding:3px 10px;border-radius:12px;font-size:11px;font-weight:600;background:#e8f5e9;color:#2e7d32}
      </style></head><body>
      <h1>Purchase Request – ${pr.prNumber}</h1>
      <div class="meta">Status: ${pr.status} | Created: ${UI.fmtDate(pr.createdAt)} | By: ${pr.submittedByName}</div>
      <table><tr><td><strong>Title</strong></td><td>${pr.title}</td><td><strong>Location</strong></td><td>${pr.location}</td></tr>
      <tr><td><strong>Asset Type</strong></td><td>${pr.assetType}</td><td><strong>Required By</strong></td><td>${UI.fmtDate(pr.requiredDate)}</td></tr>
      <tr><td colspan="4"><strong>Description:</strong> ${pr.description}</td></tr></table>
      <br/><h3>Line Items</h3>
      <table><thead><tr><th>#</th><th>Asset</th><th>Description</th><th>Qty</th><th>Rate</th><th>Sub Total</th></tr></thead>
      <tbody>${(pr.items||[]).map((it,i)=>`<tr><td>${i+1}</td><td>${it.name}</td><td>${it.description||''}</td><td>${it.qty}</td><td>${UI.fmtCurrency(it.rate)}</td><td>${UI.fmtCurrency(it.subTotal)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td colspan="5" style="text-align:right">Grand Total</td><td>${UI.fmtCurrency(pr.totalAmount)}</td></tr></tfoot>
      </table>
      ${pr.remarks ? `<p style="margin-top:20px"><strong>Remarks:</strong> ${pr.remarks}</p>` : ''}
      </body></html>`);
    win.document.close();
    win.print();
  }

  // Tab switching helper (global)
  window.UI_switchTab = function(el, panelId) {
    const tabBar = el.closest('.tab-bar');
    tabBar.querySelectorAll('.tab-item').forEach(t => t.classList.remove('active'));
    el.classList.add('active');
    const parent = tabBar.nextElementSibling?.parentElement || tabBar.parentElement;
    parent.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
    const target = document.getElementById(panelId);
    if (target) target.classList.add('active');
  };

  return {
    renderList,
    loadList,
    showForm,
    addItem,
    removeItem,
    updateItem,
    save,
    submit,
    openApproval,
    viewDetail,
    convertToQuotation,
    download,
    onSearch,
    onFilterStatus,
  };
})();
