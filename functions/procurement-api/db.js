/**
 * db.js – Catalyst Datastore abstraction layer.
 *
 * Tables required in Catalyst Datastore:
 *   Users         – id(ROWID), name, email, role, active, createdAt
 *   PurchaseRequests – id(ROWID), prNumber, title, location, assetType,
 *                      requiredDate, description, items(JSON), totalAmount,
 *                      status, createdBy, submittedByName, remarks,
 *                      approvedBy, approvedAt, rejectedBy, rejectedAt,
 *                      submittedAt, createdAt, updatedAt
 *   Quotations    – id(ROWID), qtNumber, purchaseRequestId, prNumber,
 *                   title, location, assetType, description,
 *                   items(JSON), vendorNames(JSON), vendorCount, lowestTotal,
 *                   status, itSubmittedAt, itSubmittedBy, finSubmittedAt,
 *                   finSubmittedBy, approvedSelections(JSON), approvedBy,
 *                   approvedAt, remarks, createdBy, createdAt, updatedAt
 *   PurchaseOrders – id(ROWID), poNumber, qtNumber, quotationId,
 *                    vendorName, poDate, deliveryDate, paymentTerms,
 *                    deliveryTerms, reference, vendorAddress, deliveryAddress,
 *                    terms, notes, items(JSON), subTotal, taxTotal, totalAmount,
 *                    status, zohoBooksId, zohoPONumber, zohoBooksUrl, syncedAt,
 *                    createdBy, createdByName, issuedAt, createdAt, updatedAt
 *   History       – id(ROWID), entityType, entityId, action, userId, userName,
 *                   userRole, remarks, createdAt
 *   Counters      – id(ROWID), type, lastNumber
 */

let _catalyst = null;

function getCatalyst() {
  if (!_catalyst) {
    try {
      _catalyst = require('zcatalyst-sdk-node');
      _catalyst = _catalyst.initialize();
    } catch {
      // Dev fallback: use in-memory store
      _catalyst = null;
    }
  }
  return _catalyst;
}

// ── In-memory fallback (for local dev / testing) ───────────────────────────
// In production on Catalyst this is replaced by real Datastore calls
const _mem = {
  Users: [], PurchaseRequests: [], Quotations: [], PurchaseOrders: [], History: [], Counters: [],
};
let _memId = 1;
function _memCreate(table, data) {
  const rec = { ...data, id: String(_memId++), ROWID: String(_memId) };
  _mem[table].push(rec);
  return rec;
}
function _memGet(table, id)       { return _mem[table].find(r => r.id === id || r.ROWID === id) || null; }
function _memUpdate(table, id, d) { const i = _mem[table].findIndex(r => r.id === id || r.ROWID === id); if (i > -1) Object.assign(_mem[table][i], d); return _mem[table][i]; }
function _memDel(table, id)       { const i = _mem[table].findIndex(r => r.id === id || r.ROWID === id); if (i > -1) _mem[table].splice(i, 1); }
function _memList(table, filters) {
  let rows = [..._mem[table]];
  if (filters.status) rows = rows.filter(r => r.status === filters.status);
  if (filters.search) {
    const s = filters.search.toLowerCase();
    rows = rows.filter(r => JSON.stringify(r).toLowerCase().includes(s));
  }
  if (filters.from)   rows = rows.filter(r => r.createdAt >= filters.from);
  if (filters.to)     rows = rows.filter(r => r.createdAt <= filters.to + 'T23:59:59');
  const total = rows.length;
  const limit = filters.limit || 15;
  const page  = filters.page  || 1;
  const start = (page - 1) * limit;
  return { records: rows.slice(start, start + limit), total, page, totalPages: Math.ceil(total / limit) };
}

// ── Generic Catalyst Datastore wrapper ─────────────────────────────────────
async function catalystCreate(tableName, data) {
  const app = getCatalyst();
  if (!app) return _memCreate(tableName, data);

  const datastore = app.datastore();
  const table     = datastore.table(tableName);
  const res       = await table.insertRow(data);
  return _normalise(res);
}

async function catalystGet(tableName, id) {
  const app = getCatalyst();
  if (!app) return _memGet(tableName, id);

  const datastore = app.datastore();
  const table     = datastore.table(tableName);
  const res       = await table.getRow(id);
  return _normalise(res);
}

async function catalystUpdate(tableName, id, data) {
  const app = getCatalyst();
  if (!app) return _memUpdate(tableName, id, data);

  const datastore = app.datastore();
  const table     = datastore.table(tableName);
  const res       = await table.updateRow({ ROWID: id, ...data });
  return _normalise(res);
}

async function catalystDelete(tableName, id) {
  const app = getCatalyst();
  if (!app) { _memDel(tableName, id); return; }

  const datastore = app.datastore();
  const table     = datastore.table(tableName);
  await table.deleteRow(id);
}

async function catalystList(tableName, filters = {}) {
  const app = getCatalyst();
  if (!app) return _memList(tableName, filters);

  const datastore  = app.datastore();
  const table      = datastore.table(tableName);
  const limit      = filters.limit || 15;
  const page       = filters.page  || 1;

  // Build ZCQL
  let conditions = [];
  if (filters.status) conditions.push(`status='${filters.status}'`);
  if (filters.createdBy) conditions.push(`createdBy='${filters.createdBy}'`);
  if (filters.from)   conditions.push(`createdAt>='${filters.from}'`);
  if (filters.to)     conditions.push(`createdAt<='${filters.to}T23:59:59'`);
  if (filters.search) {
    conditions.push(`(title LIKE '%${filters.search}%' OR prNumber LIKE '%${filters.search}%' OR qtNumber LIKE '%${filters.search}%' OR poNumber LIKE '%${filters.search}%')`);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const offset      = (page - 1) * limit;

  const [countRes, dataRes] = await Promise.all([
    datastore.executeQuery(`SELECT COUNT(ROWID) as total FROM ${tableName} ${whereClause}`),
    datastore.executeQuery(`SELECT * FROM ${tableName} ${whereClause} ORDER BY createdAt DESC LIMIT ${limit} OFFSET ${offset}`),
  ]);

  const total      = parseInt(countRes?.[0]?.total || 0);
  const records    = (dataRes || []).map(_normalise);
  return { records, total, page, totalPages: Math.ceil(total / limit) };
}

function _normalise(row) {
  if (!row) return null;
  const out = { ...row };
  out.id = String(row.ROWID || row.id || '');
  // Parse JSON columns
  ['items','vendorNames','approvedSelections'].forEach(col => {
    if (typeof out[col] === 'string') {
      try { out[col] = JSON.parse(out[col]); } catch {}
    }
  });
  return out;
}

// ── Number sequences ───────────────────────────────────────────────────────
async function generateNumber(prefix) {
  const app = getCatalyst();
  if (!app) {
    const last = _mem.Counters.find(c => c.type === prefix);
    if (!last) { _memCreate('Counters', { type: prefix, lastNumber: 1 }); return `${prefix}-0001`; }
    last.lastNumber++;
    return `${prefix}-${String(last.lastNumber).padStart(4, '0')}`;
  }

  const datastore = app.datastore();
  const table     = datastore.table('Counters');
  const rows      = await datastore.executeQuery(`SELECT * FROM Counters WHERE type='${prefix}'`);
  let num = 1;
  if (rows?.length) {
    num = parseInt(rows[0].lastNumber || 0) + 1;
    await table.updateRow({ ROWID: rows[0].ROWID, lastNumber: num });
  } else {
    await table.insertRow({ type: prefix, lastNumber: 1 });
  }
  return `${prefix}-${String(num).padStart(4, '0')}`;
}

// ── File upload to Catalyst File Store ─────────────────────────────────────
async function uploadFile(file, prefix) {
  const app = getCatalyst();
  if (!app) return `https://placeholder.file.url/${file.originalname}`;

  const fileStore = app.filestore();
  const folder    = fileStore.folder('quotation-attachments');
  const uploaded  = await folder.uploadFile({
    name:    `${prefix}_${Date.now()}_${file.originalname}`,
    content: file.buffer,
    mimeType: file.mimetype,
  });
  return uploaded.download_url || uploaded.file_url || '';
}

// ── PR stats ───────────────────────────────────────────────────────────────
async function prStats(user) {
  const app = getCatalyst();
  if (!app) {
    const rows = _mem.PurchaseRequests;
    return {
      total:     rows.length,
      draft:     rows.filter(r => r.status === 'draft').length,
      pending:   rows.filter(r => r.status === 'pending').length,
      approved:  rows.filter(r => r.status === 'approved').length,
      rejected:  rows.filter(r => r.status === 'rejected').length,
      converted: rows.filter(r => r.status === 'converted').length,
    };
  }
  const ds   = app.datastore();
  const rows = await ds.executeQuery(`SELECT status, COUNT(ROWID) as count FROM PurchaseRequests GROUP BY status`);
  const map  = {};
  (rows || []).forEach(r => { map[r.status] = parseInt(r.count); });
  return {
    total: Object.values(map).reduce((s, v) => s + v, 0),
    ...map,
    draft: map.draft || 0, pending: map.pending || 0, approved: map.approved || 0,
    rejected: map.rejected || 0, converted: map.converted || 0,
  };
}

async function qtStats(user) {
  const app = getCatalyst();
  if (!app) {
    const rows = _mem.Quotations;
    return {
      total:       rows.length,
      draft:       rows.filter(r => r.status === 'draft').length,
      itSubmitted: rows.filter(r => r.status === 'it-submitted').length,
      finReview:   rows.filter(r => r.status === 'finance-review').length,
      pending:     rows.filter(r => r.status === 'pending').length,
      approved:    rows.filter(r => r.status === 'approved').length,
      rejected:    rows.filter(r => r.status === 'rejected').length,
      poCreated:   rows.filter(r => r.status === 'po-created').length,
    };
  }
  const ds   = app.datastore();
  const rows = await ds.executeQuery(`SELECT status, COUNT(ROWID) as count FROM Quotations GROUP BY status`);
  const map  = {};
  (rows || []).forEach(r => { map[r.status] = parseInt(r.count); });
  return {
    total: Object.values(map).reduce((s, v) => s + v, 0),
    itSubmitted: map['it-submitted'] || 0, finReview: map['finance-review'] || 0,
    ...map,
  };
}

async function poStats(user) {
  const app = getCatalyst();
  if (!app) {
    const rows = _mem.PurchaseOrders;
    return {
      total:      rows.length,
      totalValue: rows.reduce((s, r) => s + (parseFloat(r.totalAmount) || 0), 0),
      draft:      rows.filter(r => r.status === 'draft').length,
      issued:     rows.filter(r => r.status === 'issued').length,
      synced:     rows.filter(r => r.status === 'synced').length,
      monthly:    [],
    };
  }
  const ds    = app.datastore();
  const stats = await ds.executeQuery(`SELECT status, COUNT(ROWID) as count, SUM(totalAmount) as total FROM PurchaseOrders GROUP BY status`);
  const map   = {}; let totalValue = 0;
  (stats || []).forEach(r => { map[r.status] = parseInt(r.count); totalValue += parseFloat(r.total || 0); });
  return {
    total: Object.values(map).reduce((s, v) => s + v, 0),
    totalValue, ...map,
    draft: map.draft || 0, issued: map.issued || 0, synced: map.synced || 0,
    monthly: [],
  };
}

// ── Public DB API ──────────────────────────────────────────────────────────
module.exports = {
  generateNumber,
  uploadFile,

  PR: {
    list:   f => catalystList('PurchaseRequests', f),
    get:    id => catalystGet('PurchaseRequests', id),
    create: d  => catalystCreate('PurchaseRequests', d),
    update: (id, d) => catalystUpdate('PurchaseRequests', id, d),
    stats:  user => prStats(user),
    recent: async n => {
      const r = await catalystList('PurchaseRequests', { limit: n, page: 1 });
      return r.records;
    },
  },

  QT: {
    list:   f => catalystList('Quotations', f),
    get:    id => catalystGet('Quotations', id),
    create: d  => catalystCreate('Quotations', d),
    update: (id, d) => catalystUpdate('Quotations', id, d),
    stats:  user => qtStats(user),
    recent: async n => {
      const r = await catalystList('Quotations', { limit: n, page: 1 });
      return r.records;
    },
  },

  PO: {
    list:   f => catalystList('PurchaseOrders', f),
    get:    id => catalystGet('PurchaseOrders', id),
    create: d  => catalystCreate('PurchaseOrders', d),
    update: (id, d) => catalystUpdate('PurchaseOrders', id, d),
    stats:  user => poStats(user),
  },

  Users: {
    list:   async () => {
      const r = await catalystList('Users', { limit: 200, page: 1 });
      return r.records;
    },
    get:    id => catalystGet('Users', id),
    create: d  => catalystCreate('Users', d),
    update: (id, d) => catalystUpdate('Users', id, d),
    del:    id => catalystDelete('Users', id),
  },

  History: {
    log: async ({ entityType, entityId, action, userId, userName, userRole, remarks }) => {
      return catalystCreate('History', {
        entityType, entityId, action,
        userId: userId || '', userName: userName || '', userRole: userRole || '',
        remarks: remarks || '',
        createdAt: new Date().toISOString(),
      });
    },
    list: async (entityType, entityId) => {
      const app = getCatalyst();
      if (!app) {
        return _mem.History.filter(h => h.entityType === entityType && h.entityId === entityId)
          .sort((a, b) => a.createdAt < b.createdAt ? 1 : -1);
      }
      const ds  = app.datastore();
      const rows = await ds.executeQuery(
        `SELECT * FROM History WHERE entityType='${entityType}' AND entityId='${entityId}' ORDER BY createdAt DESC`
      );
      return (rows || []).map(_normalise);
    },
  },
};
