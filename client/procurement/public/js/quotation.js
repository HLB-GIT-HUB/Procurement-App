/**
 * quotation.js
 * Handles: quotation list, create/edit form, file uploads per vendor per item,
 * Finance dept additions, quotation comparison for Founder, approval flow.
 */

const Quotation = (() => {

  let _state = {
    list:        [],
    currentPage: 1,
    totalPages:  1,
    filter:      { status: '', search: '' },
    editing:     null,
    qt:          null,     // current quotation being edited
    items:       [],       // [{...prItem, vendors:[{vendorName,qty,rate,subTotal,files:[]}]}]
    vendorNames: [],       // unique vendor names entered
    comparisonData: null,
    approvalSelections: {}, // itemId -> vendorName (or 'all' -> vendorName)
  };

  // ── LIST ─────────────────────────────────────────────────────────────────
  async function renderList() {
    const canAddIT  = Auth.requireRole('it', 'admin');
    const canAddFin = Auth.requireRole('finance', 'admin');

    UI.setTopbar('Quotations', 'Manage vendor quotations linked to approved purchase requests');
    UI.setTopbarActions('');

    UI.setContent(`
      <div class="filter-bar">
        <div class="search-box">
          <svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <input id="qt-search" placeholder="Search by QT number, title…" oninput="Quotation.onSearch(this.value)" />
        </div>
        <select class="form-control" style="width:auto" onchange="Quotation.onFilterStatus(this.value)">
          <option value="">All Status</option>
          <option value="draft">Draft</option>
          <option value="it-submitted">Submitted by IT</option>
          <option value="finance-review">Finance Review</option>
          <option value="pending">Pending Approval</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="po-created">PO Created</option>
        </select>
        <button class="btn btn-outline btn-sm" onclick="Quotation.loadList()">Refresh</button>
      </div>
      <div class="card">
        <div class="card-body" style="padding:0">
          <div class="table-wrap">
            <table>
              <thead><tr>
                <th>QT No.</th><th>Linked PR</th><th>Title</th><th>Vendors</th>
                <th>Total (Lowest)</th><th>IT Submitted</th><th>Status</th><th>Actions</th>
              </tr></thead>
              <tbody id="qt-tbody"><tr><td colspan="8" style="text-align:center;padding:40px;color:var(--text-muted)">Loading…</td></tr></tbody>
            </table>
          </div>
          <div id="qt-pagination" style="padding:16px 20px;"></div>
        </div>
      </div>`);

    await loadList();
  }

  async function loadList(page = 1) {
    try {
      const data = await API.QT.list({ page, limit: 15, status: _state.filter.status, search: _state.filter.search });
      _state.list        = data.records    || [];
      _state.currentPage = data.page       || 1;
      _state.totalPages  = data.totalPages || 1;
      renderTable();
    } catch (e) {
      Toast.error(e.message);
    }
  }

  function renderTable() {
    const tbody = document.getElementById('qt-tbody');
    if (!tbody) return;

    if (!_state.list.length) {
      tbody.innerHTML = `<tr><td colspan="8"><div class="empty-state">${UI.icons.quotation}
        <h4>No quotations yet</h4><p>Quotations are created from approved purchase requests.</p></div></td></tr>`;
      return;
    }

    tbody.innerHTML = _state.list.map(qt => {
      const actions = _buildActions(qt);
      return `<tr>
        <td><strong style="color:var(--primary)">${qt.qtNumber}</strong></td>
        <td><span style="font-size:12px;color:var(--info)">${qt.prNumber || '—'}</span></td>
        <td>${qt.title}</td>
        <td>${qt.vendorCount || 0} vendor(s)</td>
        <td style="font-weight:600">${qt.lowestTotal ? UI.fmtCurrency(qt.lowestTotal) : '—'}</td>
        <td>${UI.fmtDate(qt.itSubmittedAt)}</td>
        <td>${UI.badgeHtml(qt.status)}</td>
        <td><div style="display:flex;gap:6px;flex-wrap:wrap">${actions}</div></td>
      </tr>`;
    }).join('');

    document.getElementById('qt-pagination').innerHTML =
      UI.paginationHtml(_state.currentPage, _state.totalPages, 'Quotation.loadList');
  }

  function _buildActions(qt) {
    let html = `<button class="btn btn-ghost btn-sm" onclick="Quotation.viewDetail('${qt.id}')">${UI.icons.eye}</button>`;

    // IT: edit draft / add their quotes
    if (['draft', 'it-submitted'].includes(qt.status) && Auth.requireRole('it', 'admin')) {
      html += `<button class="btn btn-outline btn-sm" onclick="Quotation.showForm('${qt.id}')">${UI.icons.edit} Add Quotes</button>`;
    }
    // IT: submit to Finance
    if (qt.status === 'draft' && Auth.requireRole('it', 'admin')) {
      html += `<button class="btn btn-primary btn-sm" onclick="Quotation.submitIT('${qt.id}')">Submit</button>`;
    }
    // Finance: add their quotes
    if (['it-submitted', 'finance-review'].includes(qt.status) && Auth.requireRole('finance', 'admin')) {
      html += `<button class="btn btn-outline btn-sm" onclick="Quotation.showForm('${qt.id}')">${UI.icons.edit} Add Quotes</button>`;
    }
    // Finance: submit to Founder
    if (qt.status === 'finance-review' && Auth.requireRole('finance', 'admin')) {
      html += `<button class="btn btn-primary btn-sm" onclick="Quotation.submitFinance('${qt.id}')">Submit to Founder</button>`;
    }
    // Founder: compare & approve
    if (qt.status === 'pending' && Auth.requireRole('founder', 'admin')) {
      html += `<button class="btn btn-success btn-sm" onclick="Quotation.openComparison('${qt.id}')">${UI.icons.check} Compare</button>`;
    }
    // Finance: create PO
    if (qt.status === 'approved' && Auth.requireRole('finance', 'admin')) {
      html += `<button class="btn btn-accent btn-sm" onclick="PurchaseOrder.showForm(null,'${qt.id}')">${UI.icons.convert} Create PO</button>`;
    }
    return html;
  }

  function onSearch(val)        { _state.filter.search = val; clearTimeout(_state._t); _state._t = setTimeout(() => loadList(1), 350); }
  function onFilterStatus(val)  { _state.filter.status = val; loadList(1); }

  // ── FORM (Add/Edit Vendor Quotes) ─────────────────────────────────────────
  async function showForm(id) {
    _state.editing = id;
    Loading.show();
    try {
      _state.qt    = await API.QT.get(id);
      _state.items = _state.qt.items || [];
      // Collect all unique vendor names already entered
      const vendorSet = new Set();
      _state.items.forEach(item =>
        (item.vendors || []).forEach(v => vendorSet.add(v.vendorName))
      );
      _state.vendorNames = [...vendorSet];
    } catch (e) { Toast.error(e.message); Loading.hide(); return; }
    finally { Loading.hide(); }

    const qt   = _state.qt;
    const user = Auth.getUser();
    const isIT   = Auth.requireRole('it') && !Auth.requireRole('finance', 'founder');
    const isFin  = Auth.requireRole('finance', 'admin');

    UI.setTopbar(`Quotation – ${qt.qtNumber}`, `Linked to PR: ${qt.prNumber} | ${qt.title}`);
    UI.setTopbarActions(`<button class="btn btn-outline" onclick="Quotation.renderList()">← Back to List</button>`);

    UI.setContent(`
      <div class="card" style="margin-bottom:20px">
        <div class="card-header">
          <h3>Quotation Details – ${qt.qtNumber}</h3>
          <span class="badge badge-${qt.status === 'draft' ? 'draft' : 'submitted'}">${qt.status}</span>
        </div>
        <div class="card-body">
          <div class="form-grid" style="margin-bottom:20px">
            ${UI.detailRow('PR Number',   qt.prNumber)}
            ${UI.detailRow('Title',       qt.title)}
            ${UI.detailRow('Location',    qt.location)}
            ${UI.detailRow('Asset Type',  qt.assetType)}
          </div>

          <!-- Vendor management -->
          <div style="margin-bottom:20px">
            <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px;flex-wrap:wrap">
              <h4 style="font-size:14px;font-weight:600;flex:1">Vendors</h4>
            </div>

            <!-- Add Vendor Panel -->
            <div style="background:var(--bg);border:1.5px solid var(--border);border-radius:var(--radius);padding:16px;margin-bottom:14px">
              <p style="font-size:12px;font-weight:600;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.4px;margin-bottom:12px">
                Add Vendor
              </p>

              <!-- Vendor type toggle -->
              <div style="display:flex;gap:0;margin-bottom:14px;border:1.5px solid var(--border);border-radius:var(--radius);overflow:hidden;width:fit-content">
                <label id="toggle-existing-label"
                  style="display:flex;align-items:center;gap:7px;padding:9px 18px;cursor:pointer;
                    background:var(--primary);color:#fff;font-size:13px;font-weight:500;transition:all 0.15s">
                  <input type="radio" name="vendor-type" value="existing" id="vtype-existing"
                    onchange="Quotation.onVendorTypeChange('existing')" checked
                    style="accent-color:#fff;width:14px;height:14px" />
                  Existing Vendor
                </label>
                <label id="toggle-new-label"
                  style="display:flex;align-items:center;gap:7px;padding:9px 18px;cursor:pointer;
                    background:var(--surface);color:var(--text-muted);font-size:13px;font-weight:500;transition:all 0.15s">
                  <input type="radio" name="vendor-type" value="new" id="vtype-new"
                    onchange="Quotation.onVendorTypeChange('new')"
                    style="accent-color:var(--primary);width:14px;height:14px" />
                  New Vendor
                </label>
              </div>

              <!-- Existing vendor: searchable dropdown from vendor master -->
              <div id="vendor-existing-section" style="display:flex;gap:8px;align-items:flex-start;flex-wrap:wrap">
                <div style="position:relative;flex:1;min-width:220px;max-width:360px">
                  <select class="form-control" id="vendor-select" style="width:100%">
                    <option value="">— Loading vendors… —</option>
                  </select>
                  <div style="font-size:11px;color:var(--text-muted);margin-top:4px">
                    Vendors sourced from Zoho Books vendor master
                  </div>
                </div>
                <button class="btn btn-primary btn-sm" style="margin-top:2px"
                  onclick="Quotation.addVendor()">
                  ${UI.icons.plus} Add
                </button>
              </div>

              <!-- New vendor: plain text input -->
              <div id="vendor-new-section" style="display:none;flex-direction:column;gap:6px">
                <div style="display:flex;gap:8px;align-items:flex-start;flex-wrap:wrap">
                  <div style="flex:1;min-width:220px;max-width:360px">
                    <input class="form-control" id="new-vendor-name"
                      placeholder="Enter vendor company name…"
                      onkeydown="if(event.key==='Enter')Quotation.addVendor()" />
                    <div style="font-size:11px;color:var(--text-muted);margin-top:4px">
                      This vendor will be added as a new entry
                    </div>
                  </div>
                  <button class="btn btn-primary btn-sm" style="margin-top:2px"
                    onclick="Quotation.addVendor()">
                    ${UI.icons.plus} Add
                  </button>
                </div>
              </div>
            </div>

            <!-- Added vendor chips -->
            <div id="vendor-chips" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px"></div>
          </div>

          <!-- Items + vendor quotes table -->
          <h4 style="font-size:14px;font-weight:600;margin-bottom:12px">Quotation Line Items</h4>
          <div id="qt-items-container"></div>

          <div class="form-actions">
            <button class="btn btn-outline" onclick="Quotation.renderList()">Cancel</button>
            <button class="btn btn-ghost" onclick="Quotation.saveQuotation()">Save Draft</button>
            ${Auth.requireRole('it', 'admin') && ['draft'].includes(qt.status)
              ? `<button class="btn btn-primary" onclick="Quotation.submitIT('${qt.id}')">Submit to Finance</button>` : ''}
            ${Auth.requireRole('finance', 'admin') && ['it-submitted','finance-review'].includes(qt.status)
              ? `<button class="btn btn-primary" onclick="Quotation.submitFinance('${qt.id}')">Submit to Founder</button>` : ''}
          </div>
        </div>
      </div>`);

    _vendorType = 'existing';           // reset mode on each form open
    renderVendorChips();
    renderItemsTable();
    loadVendorDropdown();               // async – populates dropdown from vendor master
  }

  // ── Vendor type toggle ────────────────────────────────────────────────────
  let _vendorType = 'existing'; // 'existing' | 'new'

  function onVendorTypeChange(type) {
    _vendorType = type;
    const existingSection = document.getElementById('vendor-existing-section');
    const newSection      = document.getElementById('vendor-new-section');
    const existingLabel   = document.getElementById('toggle-existing-label');
    const newLabel        = document.getElementById('toggle-new-label');

    if (type === 'existing') {
      existingSection.style.display = 'flex';
      newSection.style.display      = 'none';
      existingLabel.style.background = 'var(--primary)';
      existingLabel.style.color      = '#fff';
      newLabel.style.background      = 'var(--surface)';
      newLabel.style.color           = 'var(--text-muted)';
    } else {
      existingSection.style.display = 'none';
      newSection.style.display      = 'flex';
      newLabel.style.background      = 'var(--primary)';
      newLabel.style.color           = '#fff';
      existingLabel.style.background = 'var(--surface)';
      existingLabel.style.color      = 'var(--text-muted)';
      document.getElementById('new-vendor-name')?.focus();
    }
  }

  // Populate the existing-vendor dropdown from vendor master
  async function loadVendorDropdown() {
    const sel = document.getElementById('vendor-select');
    if (!sel) return;
    try {
      const data    = await API.Vendors.list({ status: 'active' });
      const vendors = data.vendors || [];
      sel.innerHTML = `<option value="">— Select a vendor —</option>` +
        vendors.map(v => `<option value="${v.name.replace(/"/g,'&quot;')}">${v.name}</option>`).join('');
    } catch {
      sel.innerHTML = `<option value="">— Could not load vendors —</option>`;
    }
  }

  function addVendor() {
    let name = '';

    if (_vendorType === 'existing') {
      const sel = document.getElementById('vendor-select');
      name = sel?.value?.trim() || '';
      if (!name) { Toast.error('Please select a vendor from the dropdown.'); return; }
    } else {
      const input = document.getElementById('new-vendor-name');
      name = input?.value?.trim() || '';
      if (!name) { Toast.error('Please enter the vendor name.'); return; }
    }

    if (_state.vendorNames.includes(name)) {
      Toast.error(`"${name}" has already been added.`);
      return;
    }

    const user = Auth.getUser();
    _state.vendorNames.push(name);

    // Add empty vendor row to each item, stamping who added this quote
    _state.items.forEach(item => {
      if (!item.vendors) item.vendors = [];
      if (!item.vendors.find(v => v.vendorName === name)) {
        item.vendors.push({
          vendorName:  name,
          qty:         item.qty || 1,
          rate:        0,
          subTotal:    0,
          files:       [],
          addedByName: user.name,
          addedByRole: user.role,
          addedAt:     new Date().toISOString(),
        });
      }
    });

    // Reset the input controls
    const sel   = document.getElementById('vendor-select');
    const input = document.getElementById('new-vendor-name');
    if (sel)   sel.value   = '';
    if (input) input.value = '';

    renderVendorChips();
    renderItemsTable();
    Toast.success(`"${name}" added.`);
  }

  function removeVendor(name) {
    _state.vendorNames = _state.vendorNames.filter(v => v !== name);
    _state.items.forEach(item => {
      item.vendors = (item.vendors || []).filter(v => v.vendorName !== name);
    });
    renderVendorChips();
    renderItemsTable();
  }

  function renderVendorChips() {
    const el = document.getElementById('vendor-chips');
    if (!el) return;
    if (!_state.vendorNames.length) {
      el.innerHTML = `<span style="color:var(--text-muted);font-size:12px">No vendors added yet. Add a vendor above to start entering quotes.</span>`;
      return;
    }
    el.innerHTML = _state.vendorNames.map(v => `
      <div style="display:inline-flex;align-items:center;gap:6px;background:var(--primary);color:#fff;border-radius:20px;padding:5px 12px;font-size:12px;font-weight:500">
        ${v}
        <button onclick="Quotation.removeVendor('${v}')" style="background:none;border:none;color:rgba(255,255,255,0.7);cursor:pointer;font-size:14px;line-height:1;padding:0 2px">✕</button>
      </div>`).join('');
  }

  function renderItemsTable() {
    const container = document.getElementById('qt-items-container');
    if (!container) return;

    if (!_state.vendorNames.length) {
      container.innerHTML = `<div class="alert alert-info">Add at least one vendor above to enter quotation details.</div>`;
      return;
    }

    container.innerHTML = _state.items.map((item, itemIdx) => `
      <div class="card" style="margin-bottom:16px;border-left:3px solid var(--primary)">
        <div class="card-header" style="background:var(--bg)">
          <h4 style="font-size:13px;font-weight:600">${itemIdx + 1}. ${item.name}</h4>
          <span style="font-size:12px;color:var(--text-muted)">${item.description || ''} | Required Qty: ${item.qty}</span>
        </div>
        <div class="card-body" style="padding:16px">
          <div class="table-wrap">
            <table class="subform-table">
              <thead><tr>
                <th>Vendor</th>
                <th style="width:100px">Qty</th>
                <th style="width:140px">Rate / Unit (₹)</th>
                <th style="width:140px">Sub Total (₹)</th>
                <th style="width:100px">Attachments</th>
              </tr></thead>
              <tbody>
                ${_state.vendorNames.map(vName => {
                  const vendor = (item.vendors || []).find(v => v.vendorName === vName) || { vendorName: vName, qty: item.qty, rate: 0, subTotal: 0, files: [] };
                  const fileCount = (vendor.files || []).length;
                  return `<tr>
                    <td style="font-weight:500">${vName}</td>
                    <td><input type="number" min="1" value="${vendor.qty || item.qty}"
                      oninput="Quotation.updateVendorItem(${itemIdx},'${vName}','qty',this.value)" /></td>
                    <td><input type="number" min="0" step="0.01" value="${vendor.rate || 0}"
                      oninput="Quotation.updateVendorItem(${itemIdx},'${vName}','rate',this.value)" /></td>
                    <td id="qt-sub-${itemIdx}-${_sanitize(vName)}" class="subtotal">${UI.fmtCurrency(vendor.subTotal)}</td>
                    <td>
                      <button class="btn btn-outline btn-sm" onclick="Quotation.openFileUpload('${_state.qt.id}','${item.id}','${vName}')">
                        ${UI.icons.upload} ${fileCount ? fileCount + ' file(s)' : 'Upload'}
                      </button>
                    </td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>`).join('');
  }

  function _sanitize(s) { return s.replace(/[^a-zA-Z0-9]/g, '_'); }

  function updateVendorItem(itemIdx, vendorName, field, value) {
    const item = _state.items[itemIdx];
    if (!item.vendors) item.vendors = [];
    let vendor = item.vendors.find(v => v.vendorName === vendorName);
    if (!vendor) {
      vendor = { vendorName, qty: item.qty, rate: 0, subTotal: 0, files: [] };
      item.vendors.push(vendor);
    }
    vendor[field] = parseFloat(value) || 0;
    vendor.subTotal = vendor.qty * vendor.rate;

    const cellId = `qt-sub-${itemIdx}-${_sanitize(vendorName)}`;
    const cell   = document.getElementById(cellId);
    if (cell) cell.textContent = UI.fmtCurrency(vendor.subTotal);
  }

  // File upload modal for vendor quotes
  function openFileUpload(qtId, itemId, vendorName) {
    const item   = _state.items.find(i => i.id === itemId || String(i.id) === String(itemId));
    const vendor = item?.vendors?.find(v => v.vendorName === vendorName) || { files: [] };

    document.getElementById('modal-upload-body').innerHTML = `
      <div class="alert alert-info">Upload vendor quotation files (PDF, images, etc.)</div>
      <div style="margin-bottom:12px">
        <strong>${item?.name}</strong> – <span style="color:var(--text-muted)">${vendorName}</span>
      </div>
      <div class="file-drop-zone" id="file-drop" onclick="document.getElementById('file-input').click()"
        ondragover="event.preventDefault();this.classList.add('drag-over')"
        ondragleave="this.classList.remove('drag-over')"
        ondrop="event.preventDefault();this.classList.remove('drag-over');Quotation.handleDrop(event,'${qtId}','${itemId}','${vendorName}')">
        ${UI.icons.file}
        <p>Click or drag-and-drop files here</p>
        <p style="font-size:11px">Supported: PDF, JPG, PNG, XLSX (max 10 MB each)</p>
      </div>
      <input type="file" id="file-input" multiple accept=".pdf,.jpg,.png,.jpeg,.xlsx,.xls"
        style="display:none" onchange="Quotation.handleFileSelect(this,'${qtId}','${itemId}','${vendorName}')" />

      <ul class="file-list" id="file-list-${_sanitize(vendorName)}">
        ${(vendor.files || []).map(f => `
          <li class="file-item">
            ${UI.icons.file}
            <span>${f.name}</span>
            <a href="${f.url}" target="_blank" class="btn btn-ghost btn-sm">${UI.icons.download}</a>
          </li>`).join('')}
      </ul>`;

    document.getElementById('btn-save-upload').onclick = () => UI.closeModal('modal-upload');
    UI.openModal('modal-upload');
  }

  async function handleFileSelect(input, qtId, itemId, vendorName) {
    await _uploadFiles([...input.files], qtId, itemId, vendorName);
  }

  async function handleDrop(event, qtId, itemId, vendorName) {
    await _uploadFiles([...event.dataTransfer.files], qtId, itemId, vendorName);
  }

  async function _uploadFiles(files, qtId, itemId, vendorName) {
    if (!files.length) return;
    Loading.show();
    try {
      for (const file of files) {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('vendorName', vendorName);
        const resp = await API.QT.uploadFile(qtId, itemId, fd);
        // Update local state
        const item = _state.items.find(i => String(i.id) === String(itemId));
        if (item) {
          let vendor = item.vendors?.find(v => v.vendorName === vendorName);
          if (vendor) vendor.files = [...(vendor.files || []), resp.file];
        }
      }
      Toast.success('File(s) uploaded.');
    } catch (e) {
      Toast.error(e.message);
    } finally {
      Loading.hide();
    }
  }

  // ── SAVE ──────────────────────────────────────────────────────────────────
  async function saveQuotation() {
    Loading.show();
    try {
      await API.QT.update(_state.editing, { items: _state.items, vendorNames: _state.vendorNames });
      Toast.success('Quotation saved.');
    } catch (e) {
      Toast.error(e.message);
    } finally {
      Loading.hide();
    }
  }

  async function submitIT(id) {
    if (!confirm('Submit this quotation to Finance Department?')) return;
    Loading.show();
    try {
      await saveQuotation();
      await API.QT.submitIT(id);
      Toast.success('Quotation submitted to Finance.');
      renderList();
    } catch (e) {
      Toast.error(e.message);
    } finally {
      Loading.hide();
    }
  }

  async function submitFinance(id) {
    if (!confirm('Submit all quotations to the Founder for comparison and approval?')) return;
    Loading.show();
    try {
      if (_state.editing === id) await saveQuotation();
      await API.QT.submitFin(id);
      Toast.success('Submitted to Founder for approval.');
      renderList();
    } catch (e) {
      Toast.error(e.message);
    } finally {
      Loading.hide();
    }
  }

  // ── COMPARISON MODAL (Founder) ─────────────────────────────────────────────
  async function openComparison(id) {
    Loading.show();
    try {
      _state.comparisonData    = await API.QT.comparison(id);
      _state.approvalSelections = {};
      renderComparisonModal(id);
      UI.openModal('modal-comparison');
    } catch (e) {
      Toast.error(e.message);
    } finally {
      Loading.hide();
    }
  }

  function renderComparisonModal(qtId) {
    const data       = _state.comparisonData;
    const vendors    = data.vendors || [];
    const items      = data.items   || [];
    const isFounder  = Auth.requireRole('founder');   // only founder/admin sees attribution

    // Per vendor: total = sum of all quoted items
    const vendorTotals = {};
    vendors.forEach(v => {
      vendorTotals[v] = items.reduce((sum, item) => {
        const vq = (item.vendorQuotes || []).find(q => q.vendorName === v);
        return sum + (vq?.subTotal || 0);
      }, 0);
    });

    const lowestTotal       = Math.min(...Object.values(vendorTotals).filter(x => x > 0));
    const lowestTotalVendor = Object.keys(vendorTotals).find(v => vendorTotals[v] === lowestTotal);

    // Build a map of vendor → addedBy info (from first item that has it)
    const vendorAttribution = {};
    if (isFounder) {
      vendors.forEach(vName => {
        for (const item of items) {
          const vq = (item.vendorQuotes || []).find(q => q.vendorName === vName);
          if (vq?.addedByName) {
            vendorAttribution[vName] = { name: vq.addedByName, role: vq.addedByRole, at: vq.addedAt };
            break;
          }
        }
      });
    }

    let html = `
      <div class="alert alert-info">
        Cells highlighted in <strong style="color:#1e8449">green</strong> are the lowest quote per item.
        The vendor with the lowest total is highlighted in <strong style="color:#a06c00">amber</strong>.
        Select a vendor per item or use quick-select to approve all from one vendor.
      </div>

      <div style="margin-bottom:16px;display:flex;align-items:center;gap:12px;flex-wrap:wrap">
        <strong style="font-size:13px">Quick select:</strong>
        ${vendors.map(v => `
          <button class="btn btn-outline btn-sm" onclick="Quotation.selectAllVendor('${v.replace(/'/g, "\\'")}')">
            All from ${v}
          </button>`).join('')}
      </div>

      <div class="table-wrap">
        <table class="comparison-table">
          <thead>
            <tr>
              <th>Item / Asset</th>
              <th>Req. Qty</th>
              ${vendors.map(v => {
                const attr = isFounder && vendorAttribution[v];
                return `<th class="${v === lowestTotalVendor ? 'cell-lowest-total' : ''}" style="text-align:center">
                  <div>${v}</div>
                  ${attr
                    ? `<div style="font-size:10px;font-weight:400;opacity:0.85;margin-top:3px;
                        padding:2px 6px;background:rgba(255,255,255,0.15);border-radius:4px;white-space:nowrap">
                        Added by ${attr.name}<br/>
                        <span style="opacity:0.75">${UI.roleLabel(attr.role)}</span>
                      </div>`
                    : ''}
                </th>`;
              }).join('')}
              <th>Select Vendor</th>
            </tr>
          </thead>
          <tbody>
            ${items.map(item => {
              const quotes    = item.vendorQuotes || [];
              const validAmts = quotes.map(q => q.subTotal).filter(x => x > 0);
              const lowestAmt = validAmts.length ? Math.min(...validAmts) : null;

              return `<tr class="${quotes.find(q => q.vendorName === lowestTotalVendor && q.subTotal === lowestAmt) ? 'row-lowest' : ''}">
                <td>
                  <strong>${item.name}</strong><br/>
                  <span style="font-size:11px;color:var(--text-muted)">${item.description || ''}</span>
                </td>
                <td style="text-align:center">${item.qty}</td>
                ${vendors.map(v => {
                  const q     = quotes.find(q => q.vendorName === v) || {};
                  const isLow = q.subTotal && q.subTotal === lowestAmt;
                  const cell  = q.subTotal ? UI.fmtCurrency(q.subTotal) : '—';
                  const rate  = q.rate ? `<br/><span style="font-size:11px;color:var(--text-muted)">${UI.fmtCurrency(q.rate)}/unit</span>` : '';
                  return `<td class="${isLow ? 'cell-lowest-vendor' : ''}">${cell}${rate}</td>`;
                }).join('')}
                <td style="text-align:center">
                  <select class="form-control" style="width:150px;font-size:12px"
                    onchange="Quotation.setItemSelection('${item.id}',this.value)"
                    id="sel-item-${item.id}">
                    <option value="">— Select —</option>
                    ${vendors.map(v => `<option value="${v}">${v}</option>`).join('')}
                  </select>
                </td>
              </tr>`;
            }).join('')}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="2" style="text-align:right;font-weight:700">Vendor Total</td>
              ${vendors.map(v => `
                <td class="${v === lowestTotalVendor ? 'cell-lowest-total' : ''}" style="font-weight:700;text-align:right">
                  ${UI.fmtCurrency(vendorTotals[v])}
                </td>`).join('')}
              <td></td>
            </tr>
          </tfoot>
        </table>
      </div>`;

    document.getElementById('modal-comparison-body').innerHTML = html;
    document.getElementById('btn-approve-quotation').onclick = () => approveQuotation(qtId);
  }

  function setItemSelection(itemId, vendorName) {
    _state.approvalSelections[itemId] = vendorName;
  }

  function selectAllVendor(vendorName) {
    const data  = _state.comparisonData;
    (data.items || []).forEach(item => {
      _state.approvalSelections[item.id] = vendorName;
      const sel = document.getElementById(`sel-item-${item.id}`);
      if (sel) sel.value = vendorName;
    });
  }

  async function approveQuotation(qtId) {
    const data  = _state.comparisonData;
    const items = data.items || [];
    const unsel = items.filter(i => !_state.approvalSelections[i.id]);
    if (unsel.length) {
      Toast.error(`Please select a vendor for: ${unsel.map(i => i.name).join(', ')}`);
      return;
    }
    if (!confirm('Approve this quotation with the selected vendors?')) return;

    Loading.show();
    try {
      await API.QT.approve(qtId, _state.approvalSelections);
      Toast.success('Quotation approved! Finance dept can now create a Purchase Order.');
      UI.closeModal('modal-comparison');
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
      const [qt, history] = await Promise.all([API.QT.get(id), API.QT.history(id)]);
      document.getElementById('modal-detail-title').textContent = `${qt.qtNumber} – ${qt.title}`;

      const tabs = `<div class="tab-bar">
        <div class="tab-item active" onclick="UI_switchTab(this,'qtd-info')">Overview</div>
        <div class="tab-item" onclick="UI_switchTab(this,'qtd-quotes')">Vendor Quotes</div>
        <div class="tab-item" onclick="UI_switchTab(this,'qtd-history')">History</div>
      </div>`;

      document.getElementById('modal-detail-body').innerHTML = tabs + `
        <div id="qtd-info" class="tab-panel active">
          ${UI.detailRow('QT Number',   qt.qtNumber)}
          ${UI.detailRow('Status',      UI.badgeHtml(qt.status))}
          ${UI.detailRow('Linked PR',   qt.prNumber)}
          ${UI.detailRow('Title',       qt.title)}
          ${UI.detailRow('Location',    qt.location)}
          ${UI.detailRow('Asset Type',  qt.assetType)}
          ${UI.detailRow('Vendors',     (qt.vendorNames || []).join(', ') || '—')}
        </div>
        <div id="qtd-quotes" class="tab-panel">
          ${(qt.items || []).map((item, i) => `
            <div style="margin-bottom:20px">
              <h5 style="font-size:13px;font-weight:600;margin-bottom:8px">${i+1}. ${item.name}</h5>
              <div class="table-wrap">
                <table class="subform-table">
                  <thead><tr><th>Vendor</th><th>Qty</th><th>Rate/Unit</th><th>Sub Total</th><th>Files</th></tr></thead>
                  <tbody>${(item.vendors || []).map(v => `<tr>
                    <td>${v.vendorName}</td><td>${v.qty}</td>
                    <td>${UI.fmtCurrency(v.rate)}</td>
                    <td>${UI.fmtCurrency(v.subTotal)}</td>
                    <td>${(v.files||[]).length ? v.files.map(f => `<a href="${f.url}" target="_blank">${f.name}</a>`).join(', ') : '—'}</td>
                  </tr>`).join('')}</tbody>
                </table>
              </div>
            </div>`).join('')}
        </div>
        <div id="qtd-history" class="tab-panel">
          <div class="timeline">
            ${(history || []).map(h => `
              <div class="timeline-item">
                <div class="timeline-icon ${h.action}">${h.action === 'approved' ? '✓' : h.action === 'rejected' ? '✕' : '•'}</div>
                <div class="timeline-content">
                  <div class="event">${h.action}</div>
                  <div class="who">by ${h.userName} (${UI.roleLabel(h.userRole)})</div>
                  <div class="when">${UI.fmtDateTime(h.createdAt)}</div>
                  ${h.remarks ? `<div class="remark">"${h.remarks}"</div>` : ''}
                </div>
              </div>`).join('')}
          </div>
        </div>`;

      let footerExtra = '';
      if (qt.status === 'pending' && Auth.requireRole('founder', 'admin')) {
        footerExtra = `<button class="btn btn-success" onclick="Quotation.openComparison('${qt.id}');UI.closeModal('modal-detail')">${UI.icons.check} Compare & Approve</button>`;
      }
      if (qt.status === 'approved' && Auth.requireRole('finance', 'admin')) {
        footerExtra = `<button class="btn btn-accent" onclick="PurchaseOrder.showForm(null,'${qt.id}');UI.closeModal('modal-detail')">${UI.icons.convert} Create PO</button>`;
      }
      document.getElementById('modal-detail-footer').innerHTML =
        `<button class="btn btn-outline" onclick="UI.closeModal('modal-detail')">Close</button>${footerExtra}`;

      UI.openModal('modal-detail');
    } catch (e) {
      Toast.error(e.message);
    } finally {
      Loading.hide();
    }
  }

  return {
    renderList, loadList, showForm,
    onVendorTypeChange, addVendor, removeVendor,
    updateVendorItem,
    handleFileSelect, handleDrop,
    openFileUpload,
    saveQuotation, submitIT, submitFinance,
    openComparison, setItemSelection, selectAllVendor, approveQuotation,
    viewDetail,
    onSearch, onFilterStatus,
  };
})();
