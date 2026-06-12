/**
 * app.js – Application entry point.
 * Initialises auth, renders the shell, routes pages.
 */

const App = (() => {

  const PAGES = {
    dashboard:           renderDashboard,
    'purchase-requests': () => PurchaseRequest.renderList(),
    quotations:          () => Quotation.renderList(),
    'purchase-orders':   () => PurchaseOrder.renderList(),
    vendors:             () => Vendors.renderList(),
    reports:             () => Reports.renderList(),
    users:               () => renderUsers(),
  };

  // ── BOOTSTRAP ─────────────────────────────────────────────────────────────
  async function boot() {
    Loading.show();
    try {
      const authenticated = await Auth.init();
      if (!authenticated) {
        // Show login screen (MSAL will redirect if needed)
        document.getElementById('auth-screen').style.display = 'flex';
        return;
      }

      const user = Auth.getUser();

      // Hide login, show app
      document.getElementById('auth-screen').style.display  = 'none';
      document.getElementById('app').classList.add('visible');

      // Populate sidebar user info
      document.getElementById('user-avatar-text').textContent = user.initials;
      document.getElementById('sidebar-user-name').textContent = user.name;
      document.getElementById('sidebar-user-role').textContent = user.roleLabel;

      // Build navigation
      UI.buildNav(user.role);

      // Load pending badges
      await refreshBadges();

      // Navigate to default page
      navigate('dashboard');
    } catch (e) {
      console.error('Boot error:', e);
      Toast.error('Application failed to start: ' + e.message);
    } finally {
      Loading.hide();
    }
  }

  async function refreshBadges() {
    try {
      const s = await API.Reports.summary();
      UI.updateBadge('purchase-requests', s.pendingPR || 0);
      UI.updateBadge('quotations',        s.pendingQT || 0);
    } catch { /* ignore */ }
  }

  // ── ROUTER ─────────────────────────────────────────────────────────────────
  function navigate(page) {
    if (!PAGES[page]) return;
    UI.setActivePage(page);
    PAGES[page]();
  }

  // ── DASHBOARD ──────────────────────────────────────────────────────────────
  async function renderDashboard() {
    const user = Auth.getUser();
    UI.setTopbar(`Welcome, ${user.name.split(' ')[0]}!`, `${user.roleLabel} Dashboard – ${new Date().toLocaleDateString('en-IN', { weekday:'long', year:'numeric', month:'long', day:'numeric' })}`);
    UI.setTopbarActions('');

    UI.setContent(`
      <div id="dash-stats" class="stats-grid">
        <div class="stat-card"><div class="stat-icon blue" style="animation:pulse 1.5s infinite"></div></div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:24px" id="dash-panels">
        <div class="card"><div class="card-body" style="padding:40px;text-align:center;color:var(--text-muted)">Loading…</div></div>
      </div>`);

    try {
      const s = await API.Reports.summary();

      document.getElementById('dash-stats').innerHTML = `
        <div class="stat-card">
          <div class="stat-icon blue">${UI.icons.pr}</div>
          <div class="stat-info"><div class="value">${s.totalPR || 0}</div><div class="label">Purchase Requests</div></div>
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
          <div class="stat-icon red">${UI.icons.check}</div>
          <div class="stat-info"><div class="value">${s.pendingApprovals || 0}</div><div class="label">Pending My Approval</div></div>
        </div>
        <div class="stat-card">
          <div class="stat-icon purple">${UI.icons.reports}</div>
          <div class="stat-info"><div class="value">${UI.fmtCurrency(s.totalPOValue || 0)}</div><div class="label">Total PO Value (FY)</div></div>
        </div>
        <div class="stat-card">
          <div class="stat-icon green">${UI.icons.books}</div>
          <div class="stat-info"><div class="value">${s.syncedToBooks || 0}</div><div class="label">Synced to Zoho Books</div></div>
        </div>`;

      document.getElementById('dash-panels').innerHTML = `
        <!-- Recent Activity -->
        <div class="card">
          <div class="card-header">${UI.icons.pr}<h3>Recent Purchase Requests</h3>
            <button class="btn btn-ghost btn-sm" onclick="App.navigate('purchase-requests')">View All →</button>
          </div>
          <div class="card-body" style="padding:0">
            ${(s.recentPR || []).length ? `<div class="table-wrap"><table>
              <thead><tr><th>PR No.</th><th>Title</th><th>Amount</th><th>Status</th></tr></thead>
              <tbody>${(s.recentPR||[]).map(pr=>`<tr>
                <td><strong style="color:var(--primary)">${pr.prNumber}</strong></td>
                <td>${pr.title}</td>
                <td>${UI.fmtCurrency(pr.totalAmount)}</td>
                <td>${UI.badgeHtml(pr.status)}</td>
              </tr>`).join('')}</tbody>
            </table></div>`
            : `<div style="padding:24px;text-align:center;color:var(--text-muted);font-size:13px">No recent activity.</div>`}
          </div>
        </div>

        <!-- Pending Actions -->
        <div class="card">
          <div class="card-header">${UI.icons.check}<h3>Pending Actions</h3></div>
          <div class="card-body">
            ${_pendingActions(s, user.role)}
          </div>
        </div>

        <!-- Recent Quotations -->
        <div class="card">
          <div class="card-header">${UI.icons.quotation}<h3>Recent Quotations</h3>
            <button class="btn btn-ghost btn-sm" onclick="App.navigate('quotations')">View All →</button>
          </div>
          <div class="card-body" style="padding:0">
            ${(s.recentQT || []).length ? `<div class="table-wrap"><table>
              <thead><tr><th>QT No.</th><th>Linked PR</th><th>Vendors</th><th>Status</th></tr></thead>
              <tbody>${(s.recentQT||[]).map(qt=>`<tr>
                <td><strong style="color:var(--primary)">${qt.qtNumber}</strong></td>
                <td><span style="font-size:12px;color:var(--info)">${qt.prNumber}</span></td>
                <td>${qt.vendorCount} vendor(s)</td>
                <td>${UI.badgeHtml(qt.status)}</td>
              </tr>`).join('')}</tbody>
            </table></div>`
            : `<div style="padding:24px;text-align:center;color:var(--text-muted);font-size:13px">No recent quotations.</div>`}
          </div>
        </div>

        <!-- Quick Links -->
        <div class="card">
          <div class="card-header"><h3>Quick Actions</h3></div>
          <div class="card-body" style="display:flex;flex-direction:column;gap:10px">
            ${Auth.requireRole('it','admin') ? `<button class="btn btn-primary" onclick="PurchaseRequest.showForm()">
              ${UI.icons.plus} New Purchase Request</button>` : ''}
            ${Auth.requireRole('founder','admin') && (s.pendingPR||0) > 0 ? `<button class="btn btn-success" onclick="App.navigate('purchase-requests')">
              ${UI.icons.check} Review ${s.pendingPR} Pending PR(s)</button>` : ''}
            ${Auth.requireRole('founder','admin') && (s.pendingQT||0) > 0 ? `<button class="btn btn-success" onclick="App.navigate('quotations')">
              ${UI.icons.check} Compare ${s.pendingQT} Pending Quotation(s)</button>` : ''}
            ${Auth.requireRole('finance','admin') ? `<button class="btn btn-outline" onclick="App.navigate('quotations')">
              ${UI.icons.quotation} Add Vendor Quotes</button>` : ''}
            <button class="btn btn-outline" onclick="App.navigate('reports')">
              ${UI.icons.reports} View Reports</button>
          </div>
        </div>`;

    } catch (e) {
      Toast.error('Failed to load dashboard: ' + e.message);
    }
  }

  function _pendingActions(s, role) {
    const actions = [];

    if ((role === 'founder' || role === 'admin') && s.pendingPR > 0) {
      actions.push({ label: `${s.pendingPR} purchase request(s) await your approval`, type: 'warning', page: 'purchase-requests' });
    }
    if ((role === 'founder' || role === 'admin') && s.pendingQT > 0) {
      actions.push({ label: `${s.pendingQT} quotation(s) await comparison & approval`, type: 'warning', page: 'quotations' });
    }
    if ((role === 'finance' || role === 'admin') && s.qtITSubmit > 0) {
      actions.push({ label: `${s.qtITSubmit} quotation(s) received from IT – add your vendor quotes`, type: 'info', page: 'quotations' });
    }
    if ((role === 'finance' || role === 'admin') && s.qtApproved > 0) {
      actions.push({ label: `${s.qtApproved} approved quotation(s) ready for PO creation`, type: 'success', page: 'purchase-orders' });
    }
    if ((role === 'it' || role === 'admin') && s.prApproved > 0) {
      actions.push({ label: `${s.prApproved} approved PR(s) – convert to quotation`, type: 'success', page: 'purchase-requests' });
    }

    if (!actions.length) return `<div style="text-align:center;color:var(--text-muted);font-size:13px;padding:20px">✓ No pending actions.</div>`;

    return actions.map(a => `
      <div class="alert alert-${a.type}" style="cursor:pointer" onclick="App.navigate('${a.page}')">
        ${a.label} <span style="float:right;font-weight:600">→</span>
      </div>`).join('');
  }

  // ── USER MANAGEMENT (Admin) ───────────────────────────────────────────────
  async function renderUsers() {
    if (!Auth.requireRole('admin')) { Toast.error('Access denied.'); return; }
    UI.setTopbar('User Management', 'Manage user accounts and role assignments');
    UI.setTopbarActions(`<button class="btn btn-accent" onclick="App.showUserForm()">${UI.icons.plus} Add User</button>`);

    UI.setContent(`<div class="card"><div class="card-body" style="padding:0">
      <div class="table-wrap">
        <table id="users-table">
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody id="users-tbody"><tr><td colspan="5" style="text-align:center;padding:40px;color:var(--text-muted)">Loading…</td></tr></tbody>
        </table>
      </div>
    </div></div>`);

    try {
      const data  = await API.Users.list();
      const users = data.users || [];
      document.getElementById('users-tbody').innerHTML = users.map(u => `<tr>
        <td><strong>${u.name}</strong></td>
        <td>${u.email}</td>
        <td><span class="badge badge-submitted">${UI.roleLabel(u.role)}</span></td>
        <td>${u.active ? '<span class="badge badge-approved">Active</span>' : '<span class="badge badge-rejected">Inactive</span>'}</td>
        <td>
          <button class="btn btn-outline btn-sm" onclick="App.editUser('${u.id}')">${UI.icons.edit}</button>
          <button class="btn btn-danger btn-sm" onclick="App.deleteUser('${u.id}')">${UI.icons.trash}</button>
        </td>
      </tr>`).join('') || '<tr><td colspan="5" style="text-align:center;padding:20px;color:var(--text-muted)">No users yet.</td></tr>';
    } catch (e) { Toast.error(e.message); }
  }

  async function showUserForm(id = null) {
    let user = null;
    if (id) {
      try { const d = await API.Users.list(); user = (d.users||[]).find(u => u.id === id); } catch {}
    }
    const html = `
      <div class="form-group"><label class="form-label">Full Name *</label>
        <input class="form-control" id="uf-name" value="${user?.name||''}" /></div>
      <div class="form-group"><label class="form-label">Email *</label>
        <input class="form-control" id="uf-email" type="email" value="${user?.email||''}" /></div>
      <div class="form-group"><label class="form-label">Role *</label>
        <select class="form-control" id="uf-role">
          ${['admin','founder','finance','it'].map(r => `<option value="${r}" ${user?.role===r?'selected':''}>${UI.roleLabel(r)}</option>`).join('')}
        </select>
      </div>
      <div class="form-group"><label class="form-label">Status</label>
        <select class="form-control" id="uf-active">
          <option value="1" ${user?.active!==false?'selected':''}>Active</option>
          <option value="0" ${user?.active===false?'selected':''}>Inactive</option>
        </select>
      </div>`;

    document.getElementById('modal-detail-title').textContent = id ? 'Edit User' : 'Add User';
    document.getElementById('modal-detail-body').innerHTML = `<div class="form-grid">${html}</div>`;
    document.getElementById('modal-detail-footer').innerHTML = `
      <button class="btn btn-outline" onclick="UI.closeModal('modal-detail')">Cancel</button>
      <button class="btn btn-primary" onclick="App.saveUser('${id||''}')">Save</button>`;
    UI.openModal('modal-detail');
  }

  async function saveUser(id) {
    const data = {
      name:   document.getElementById('uf-name')?.value.trim(),
      email:  document.getElementById('uf-email')?.value.trim(),
      role:   document.getElementById('uf-role')?.value,
      active: document.getElementById('uf-active')?.value === '1',
    };
    if (!data.name || !data.email) { Toast.error('Name and email are required.'); return; }
    Loading.show();
    try {
      if (id) { await API.Users.update(id, data); Toast.success('User updated.'); }
      else     { await API.Users.create(data);     Toast.success('User created.'); }
      UI.closeModal('modal-detail');
      renderUsers();
    } catch (e) { Toast.error(e.message); }
    finally { Loading.hide(); }
  }

  async function deleteUser(id) {
    if (!confirm('Delete this user? This cannot be undone.')) return;
    try {
      await API.Users.del(id);
      Toast.success('User deleted.');
      renderUsers();
    } catch (e) { Toast.error(e.message); }
  }

  // Expose to global scope so onclick handlers work
  window.App = { navigate, boot, showUserForm, editUser: id => showUserForm(id), saveUser, deleteUser };

  return { navigate, boot };
})();

// ── Start ──────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', App.boot);
