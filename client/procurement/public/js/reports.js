/**
 * reports.js – Analytics and status tracking for all modules.
 */

const Reports = (() => {

  async function renderList() {
    UI.setTopbar('Reports & Analytics', 'Track status and activity across all procurement modules');
    UI.setTopbarActions('');

    UI.setContent(`
      <div class="tab-bar">
        <div class="tab-item active" onclick="UI_switchTab(this,'rpt-overview')">Overview</div>
        <div class="tab-item" onclick="UI_switchTab(this,'rpt-pr');Reports.loadPRReport()">Purchase Requests</div>
        <div class="tab-item" onclick="UI_switchTab(this,'rpt-qt');Reports.loadQTReport()">Quotations</div>
        <div class="tab-item" onclick="UI_switchTab(this,'rpt-po');Reports.loadPOReport()">Purchase Orders</div>
      </div>

      <!-- OVERVIEW TAB -->
      <div id="rpt-overview" class="tab-panel active">
        <div id="rpt-summary-loading" style="text-align:center;padding:40px;color:var(--text-muted)">Loading summary…</div>
        <div id="rpt-summary" style="display:none">
          <div class="stats-grid" id="rpt-stats"></div>
          <div class="report-grid" id="rpt-charts"></div>
        </div>
      </div>

      <!-- PR TAB -->
      <div id="rpt-pr" class="tab-panel">
        <div class="filter-bar" style="margin-bottom:16px">
          <input class="form-control" type="date" id="rpt-pr-from" style="width:160px" />
          <input class="form-control" type="date" id="rpt-pr-to"   style="width:160px" />
          <select class="form-control" style="width:auto" id="rpt-pr-status">
            <option value="">All Status</option>
            <option>draft</option><option>pending</option><option>approved</option><option>rejected</option><option>converted</option>
          </select>
          <button class="btn btn-primary btn-sm" onclick="Reports.loadPRReport()">Apply</button>
          <button class="btn btn-outline btn-sm" onclick="Reports.exportReport('purchase-requests')">Export CSV</button>
        </div>
        <div id="rpt-pr-table"><div style="text-align:center;padding:40px;color:var(--text-muted)">Select filters and click Apply.</div></div>
      </div>

      <!-- QT TAB -->
      <div id="rpt-qt" class="tab-panel">
        <div class="filter-bar" style="margin-bottom:16px">
          <input class="form-control" type="date" id="rpt-qt-from" style="width:160px" />
          <input class="form-control" type="date" id="rpt-qt-to"   style="width:160px" />
          <select class="form-control" style="width:auto" id="rpt-qt-status">
            <option value="">All Status</option>
            <option>draft</option><option>it-submitted</option><option>finance-review</option>
            <option>pending</option><option>approved</option><option>rejected</option><option>po-created</option>
          </select>
          <button class="btn btn-primary btn-sm" onclick="Reports.loadQTReport()">Apply</button>
          <button class="btn btn-outline btn-sm" onclick="Reports.exportReport('quotations')">Export CSV</button>
        </div>
        <div id="rpt-qt-table"><div style="text-align:center;padding:40px;color:var(--text-muted)">Select filters and click Apply.</div></div>
      </div>

      <!-- PO TAB -->
      <div id="rpt-po" class="tab-panel">
        <div class="filter-bar" style="margin-bottom:16px">
          <input class="form-control" type="date" id="rpt-po-from" style="width:160px" />
          <input class="form-control" type="date" id="rpt-po-to"   style="width:160px" />
          <select class="form-control" style="width:auto" id="rpt-po-status">
            <option value="">All Status</option>
            <option>draft</option><option>issued</option><option>synced</option>
          </select>
          <button class="btn btn-primary btn-sm" onclick="Reports.loadPOReport()">Apply</button>
          <button class="btn btn-outline btn-sm" onclick="Reports.exportReport('purchase-orders')">Export CSV</button>
        </div>
        <div id="rpt-po-table"><div style="text-align:center;padding:40px;color:var(--text-muted)">Select filters and click Apply.</div></div>
      </div>`);

    await loadSummary();
  }

  async function loadSummary() {
    try {
      const s = await API.Reports.summary();
      document.getElementById('rpt-summary-loading').style.display = 'none';
      document.getElementById('rpt-summary').style.display = '';

      document.getElementById('rpt-stats').innerHTML = `
        <div class="stat-card">
          <div class="stat-icon blue">${UI.icons.pr}</div>
          <div class="stat-info"><div class="value">${s.totalPR || 0}</div><div class="label">Total Purchase Requests</div></div>
        </div>
        <div class="stat-card">
          <div class="stat-icon amber">${UI.icons.quotation}</div>
          <div class="stat-info"><div class="value">${s.totalQT || 0}</div><div class="label">Quotations</div></div>
        </div>
        <div class="stat-card">
          <div class="stat-icon green">${UI.icons.po}</div>
          <div class="stat-info"><div class="value">${s.totalPO || 0}</div><div class="label">Purchase Orders</div></div>
        </div>
        <div class="stat-card">
          <div class="stat-icon purple">${UI.icons.reports}</div>
          <div class="stat-info"><div class="value">${UI.fmtCurrency(s.totalPOValue || 0)}</div><div class="label">Total PO Value</div></div>
        </div>
        <div class="stat-card">
          <div class="stat-icon amber">${UI.icons.check}</div>
          <div class="stat-info"><div class="value">${s.pendingApprovals || 0}</div><div class="label">Pending Approvals</div></div>
        </div>
        <div class="stat-card">
          <div class="stat-icon green">${UI.icons.books}</div>
          <div class="stat-info"><div class="value">${s.syncedToBooks || 0}</div><div class="label">Synced to Zoho Books</div></div>
        </div>`;

      // Funnel chart for PR pipeline
      const prTotal   = s.totalPR || 1;
      document.getElementById('rpt-charts').innerHTML = `
        <div class="card">
          <div class="card-header"><h3>Purchase Request Pipeline</h3></div>
          <div class="card-body">
            ${_funnelBar('Draft',           s.prDraft    || 0, prTotal, '#6b7a90')}
            ${_funnelBar('Pending Approval',s.prPending  || 0, prTotal, '#f0a500')}
            ${_funnelBar('Approved',        s.prApproved || 0, prTotal, '#27ae60')}
            ${_funnelBar('Rejected',        s.prRejected || 0, prTotal, '#e74c3c')}
            ${_funnelBar('Converted to QT', s.prConverted|| 0, prTotal, '#8e44ad')}
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h3>Quotation Pipeline</h3></div>
          <div class="card-body">
            ${_funnelBar('Draft',             s.qtDraft     || 0, s.totalQT || 1, '#6b7a90')}
            ${_funnelBar('IT Submitted',      s.qtITSubmit  || 0, s.totalQT || 1, '#2980b9')}
            ${_funnelBar('Finance Review',    s.qtFinReview || 0, s.totalQT || 1, '#f39c12')}
            ${_funnelBar('Pending Approval',  s.qtPending   || 0, s.totalQT || 1, '#f0a500')}
            ${_funnelBar('Approved',          s.qtApproved  || 0, s.totalQT || 1, '#27ae60')}
            ${_funnelBar('PO Created',        s.qtPOCreated || 0, s.totalQT || 1, '#16a085')}
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h3>Purchase Orders by Status</h3></div>
          <div class="card-body">
            ${_funnelBar('Draft',            s.poDraft  || 0, s.totalPO || 1, '#6b7a90')}
            ${_funnelBar('Issued',           s.poIssued || 0, s.totalPO || 1, '#2980b9')}
            ${_funnelBar('Synced to Books',  s.poSynced || 0, s.totalPO || 1, '#27ae60')}
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h3>Monthly PO Value (Last 6 months)</h3></div>
          <div class="card-body">
            ${(s.monthlyPO || []).map(m =>
              _funnelBar(m.month, m.count, Math.max(...(s.monthlyPO||[{count:1}]).map(x=>x.count)), '#1a2e4a')
            ).join('')}
            ${!s.monthlyPO?.length ? '<p style="color:var(--text-muted);font-size:13px">No data yet.</p>' : ''}
          </div>
        </div>`;

    } catch (e) {
      document.getElementById('rpt-summary-loading').textContent = 'Failed to load summary: ' + e.message;
    }
  }

  function _funnelBar(label, count, total, color) {
    const pct = total > 0 ? Math.min(100, (count / total) * 100) : 0;
    return `<div class="funnel-bar">
      <span class="funnel-bar-label">${label}</span>
      <div class="funnel-bar-track">
        <div class="funnel-bar-fill" style="width:${pct}%;background:${color}">${count}</div>
      </div>
    </div>`;
  }

  async function loadPRReport() {
    const container = document.getElementById('rpt-pr-table');
    if (!container) return;
    container.innerHTML = '<div style="text-align:center;padding:20px;color:var(--text-muted)">Loading…</div>';
    try {
      const params = {
        from:   document.getElementById('rpt-pr-from')?.value,
        to:     document.getElementById('rpt-pr-to')?.value,
        status: document.getElementById('rpt-pr-status')?.value,
        limit:  50,
      };
      const data = await API.Reports.prStatus(params);
      container.innerHTML = _buildReportTable(data.records || [],
        ['PR Number','Title','Location','Asset Type','Total Amount','Submitted By','Date','Status'],
        r => [r.prNumber, r.title, r.location, r.assetType, UI.fmtCurrency(r.totalAmount), r.submittedByName, UI.fmtDate(r.createdAt), UI.badgeHtml(r.status)]
      );
    } catch (e) {
      container.innerHTML = `<div class="alert alert-danger">Error: ${e.message}</div>`;
    }
  }

  async function loadQTReport() {
    const container = document.getElementById('rpt-qt-table');
    if (!container) return;
    container.innerHTML = '<div style="text-align:center;padding:20px;color:var(--text-muted)">Loading…</div>';
    try {
      const params = {
        from:   document.getElementById('rpt-qt-from')?.value,
        to:     document.getElementById('rpt-qt-to')?.value,
        status: document.getElementById('rpt-qt-status')?.value,
        limit:  50,
      };
      const data = await API.Reports.qtStatus(params);
      container.innerHTML = _buildReportTable(data.records || [],
        ['QT Number','Linked PR','Title','Vendors','Lowest Total','IT Submitted','Status'],
        r => [r.qtNumber, r.prNumber, r.title, r.vendorCount + ' vendor(s)', UI.fmtCurrency(r.lowestTotal), UI.fmtDate(r.itSubmittedAt), UI.badgeHtml(r.status)]
      );
    } catch (e) {
      container.innerHTML = `<div class="alert alert-danger">Error: ${e.message}</div>`;
    }
  }

  async function loadPOReport() {
    const container = document.getElementById('rpt-po-table');
    if (!container) return;
    container.innerHTML = '<div style="text-align:center;padding:20px;color:var(--text-muted)">Loading…</div>';
    try {
      const params = {
        from:   document.getElementById('rpt-po-from')?.value,
        to:     document.getElementById('rpt-po-to')?.value,
        status: document.getElementById('rpt-po-status')?.value,
        limit:  50,
      };
      const data = await API.Reports.poStatus(params);
      container.innerHTML = _buildReportTable(data.records || [],
        ['PO Number','QT Number','Vendor','Delivery Date','Total Amount','Created By','Status','Zoho Books'],
        r => [r.poNumber, r.qtNumber, r.vendorName, UI.fmtDate(r.deliveryDate), UI.fmtCurrency(r.totalAmount),
              r.createdByName, UI.badgeHtml(r.status),
              r.zohoBooksId ? `<a href="${r.zohoBooksUrl}" target="_blank" style="color:var(--info)">${r.zohoBooksId}</a>` : '—']
      );
    } catch (e) {
      container.innerHTML = `<div class="alert alert-danger">Error: ${e.message}</div>`;
    }
  }

  function _buildReportTable(records, headers, rowMapper) {
    if (!records.length) {
      return `<div class="empty-state"><h4>No records found</h4><p>Adjust filters and try again.</p></div>`;
    }
    return `<div class="table-wrap"><table>
      <thead><tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr></thead>
      <tbody>${records.map(r => `<tr>${rowMapper(r).map(v => `<td>${v ?? '—'}</td>`).join('')}</tr>`).join('')}</tbody>
    </table></div>
    <div style="font-size:12px;color:var(--text-muted);padding:8px 0">${records.length} record(s)</div>`;
  }

  async function exportReport(type) {
    Toast.info('Preparing export…');
    try {
      const params = {};
      const resp   = await API.Reports.export(type, params);
      // Trigger CSV download
      const blob   = new Blob([resp.csv || ''], { type: 'text/csv' });
      const url    = URL.createObjectURL(blob);
      const a      = document.createElement('a');
      a.href       = url; a.download = `${type}-${Date.now()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) { Toast.error(e.message); }
  }

  return { renderList, loadSummary, loadPRReport, loadQTReport, loadPOReport, exportReport };
})();
