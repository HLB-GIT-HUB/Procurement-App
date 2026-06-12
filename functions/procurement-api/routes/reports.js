/**
 * routes/reports.js
 * Summary, filtered reports, and CSV export endpoints.
 */

const router = require('express').Router();
const { verifyToken } = require('../middleware/auth');
const db = require('../db');

router.use(verifyToken);

// ── SUMMARY (dashboard) ────────────────────────────────────────────────────
router.get('/summary', async (req, res) => {
  try {
    const user = req.user;
    const [prStats, qtStats, poStats, recentPR, recentQT] = await Promise.all([
      db.PR.stats(user),
      db.QT.stats(user),
      db.PO.stats(user),
      db.PR.recent(5),
      db.QT.recent(5),
    ]);

    // Pending approvals counts vary by role
    let pendingPR = 0, pendingQT = 0;
    if (user.role === 'founder' || user.role === 'admin') {
      pendingPR = prStats.pending || 0;
      pendingQT = qtStats.pending || 0;
    }
    if (user.role === 'finance' || user.role === 'admin') {
      pendingQT = qtStats.itSubmitted || 0; // Finance needs to add their quotes
    }

    res.json({
      // Totals
      totalPR:       prStats.total       || 0,
      totalQT:       qtStats.total       || 0,
      totalPO:       poStats.total       || 0,
      totalPOValue:  poStats.totalValue  || 0,
      syncedToBooks: poStats.synced      || 0,
      pendingApprovals: pendingPR + pendingQT,
      pendingPR, pendingQT,

      // PR breakdown
      prDraft:     prStats.draft     || 0,
      prPending:   prStats.pending   || 0,
      prApproved:  prStats.approved  || 0,
      prRejected:  prStats.rejected  || 0,
      prConverted: prStats.converted || 0,

      // QT breakdown
      qtDraft:     qtStats.draft       || 0,
      qtITSubmit:  qtStats.itSubmitted || 0,
      qtFinReview: qtStats.finReview   || 0,
      qtPending:   qtStats.pending     || 0,
      qtApproved:  qtStats.approved    || 0,
      qtPOCreated: qtStats.poCreated   || 0,

      // PO breakdown
      poDraft:     poStats.draft   || 0,
      poIssued:    poStats.issued  || 0,
      poSynced:    poStats.synced  || 0,

      recentPR, recentQT,
      monthlyPO: poStats.monthly || [],
    });
  } catch (e) {
    console.error('Summary error:', e);
    res.status(500).json({ message: e.message });
  }
});

// ── PR REPORT ─────────────────────────────────────────────────────────────
router.get('/purchase-requests', async (req, res) => {
  try {
    const { from, to, status, limit = 200 } = req.query;
    const records = await db.PR.list({ from, to, status, limit: +limit, page: 1 });
    res.json(records);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── QT REPORT ─────────────────────────────────────────────────────────────
router.get('/quotations', async (req, res) => {
  try {
    const { from, to, status, limit = 200 } = req.query;
    const records = await db.QT.list({ from, to, status, limit: +limit, page: 1 });
    res.json(records);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── PO REPORT ─────────────────────────────────────────────────────────────
router.get('/purchase-orders', async (req, res) => {
  try {
    const { from, to, status, limit = 200 } = req.query;
    const records = await db.PO.list({ from, to, status, limit: +limit, page: 1 });
    res.json(records);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── CSV EXPORT ─────────────────────────────────────────────────────────────
router.get('/export/:type', async (req, res) => {
  try {
    const { type } = req.params;
    const { from, to, status } = req.query;

    let records = [], headers = [], rowMapper;

    if (type === 'purchase-requests') {
      const data = await db.PR.list({ from, to, status, limit: 10000, page: 1 });
      records    = data.records || [];
      headers    = ['PR Number','Title','Location','Asset Type','Total Amount','Submitted By','Date','Status'];
      rowMapper  = r => [r.prNumber, r.title, r.location, r.assetType, r.totalAmount, r.submittedByName, r.createdAt, r.status];
    } else if (type === 'quotations') {
      const data = await db.QT.list({ from, to, status, limit: 10000, page: 1 });
      records    = data.records || [];
      headers    = ['QT Number','PR Number','Title','Vendors','Status'];
      rowMapper  = r => [r.qtNumber, r.prNumber, r.title, r.vendorCount, r.status];
    } else if (type === 'purchase-orders') {
      const data = await db.PO.list({ from, to, status, limit: 10000, page: 1 });
      records    = data.records || [];
      headers    = ['PO Number','QT Number','Vendor','Total Amount','Status','Zoho Books ID'];
      rowMapper  = r => [r.poNumber, r.qtNumber, r.vendorName, r.totalAmount, r.status, r.zohoBooksId || ''];
    }

    const csv = [
      headers.join(','),
      ...records.map(r => rowMapper(r).map(v => `"${String(v || '').replace(/"/g, '""')}"`).join(',')),
    ].join('\n');

    res.json({ csv });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

module.exports = router;
