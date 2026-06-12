/**
 * routes/purchase-requests.js
 * CRUD + workflow for Purchase Requests.
 * All routes require authentication; role restrictions applied per action.
 */

const router   = require('express').Router();
const { v4: uuid } = require('uuid');
const { verifyToken, requireRole } = require('../middleware/auth');
const db       = require('../db');

router.use(verifyToken);

// ── LIST ──────────────────────────────────────────────────────────────────
router.get('/', async (req, res) => {
  try {
    const { page = 1, limit = 15, status, search } = req.query;
    const user = req.user;

    // Role-based filtering
    let roleFilter = {};
    if (user.role === 'it') {
      // IT sees only their own PRs
      roleFilter = { createdBy: user.id };
    }
    // founder, finance, admin see all

    const result = await db.PR.list({ page: +page, limit: +limit, status, search, ...roleFilter });
    res.json(result);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── GET ONE ───────────────────────────────────────────────────────────────
router.get('/:id', async (req, res) => {
  try {
    const pr = await db.PR.get(req.params.id);
    if (!pr) return res.status(404).json({ message: 'Purchase request not found.' });
    res.json(pr);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── CREATE ────────────────────────────────────────────────────────────────
router.post('/', requireRole('it', 'admin'), async (req, res) => {
  try {
    const { title, location, assetType, requiredDate, description, items, totalAmount } = req.body;
    if (!title || !description || !items?.length) {
      return res.status(400).json({ message: 'Title, description and items are required.' });
    }

    const prNumber = await db.generateNumber('PR');
    const pr = await db.PR.create({
      prNumber,
      title, location, assetType, requiredDate, description,
      items:          JSON.stringify(items),
      totalAmount:    totalAmount || 0,
      status:         'draft',
      createdBy:      req.user.id,
      submittedByName:req.user.name,
      createdAt:      new Date().toISOString(),
      updatedAt:      new Date().toISOString(),
    });

    await db.History.log({ entityType:'PR', entityId: pr.id, action:'created', userId: req.user.id, userName: req.user.name, userRole: req.user.role });
    res.status(201).json(pr);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── UPDATE ────────────────────────────────────────────────────────────────
router.put('/:id', requireRole('it', 'admin'), async (req, res) => {
  try {
    const pr = await db.PR.get(req.params.id);
    if (!pr) return res.status(404).json({ message: 'Not found.' });
    if (!['draft', 'rejected'].includes(pr.status)) {
      return res.status(400).json({ message: 'Only draft or rejected requests can be edited.' });
    }

    const { title, location, assetType, requiredDate, description, items, totalAmount } = req.body;
    const updated = await db.PR.update(req.params.id, {
      title, location, assetType, requiredDate, description,
      items:       JSON.stringify(items),
      totalAmount: totalAmount || 0,
      updatedAt:   new Date().toISOString(),
    });

    await db.History.log({ entityType:'PR', entityId: req.params.id, action:'updated', userId: req.user.id, userName: req.user.name, userRole: req.user.role });
    res.json(updated);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── SUBMIT ────────────────────────────────────────────────────────────────
router.patch('/:id/submit', requireRole('it', 'admin'), async (req, res) => {
  try {
    const pr = await db.PR.get(req.params.id);
    if (!pr) return res.status(404).json({ message: 'Not found.' });
    if (pr.status !== 'draft') return res.status(400).json({ message: 'Only draft PRs can be submitted.' });

    await db.PR.update(req.params.id, { status: 'pending', submittedAt: new Date().toISOString() });
    await db.History.log({ entityType:'PR', entityId: req.params.id, action:'submitted', userId: req.user.id, userName: req.user.name, userRole: req.user.role });
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── APPROVE ───────────────────────────────────────────────────────────────
router.patch('/:id/approve', requireRole('founder', 'admin'), async (req, res) => {
  try {
    const pr = await db.PR.get(req.params.id);
    if (!pr) return res.status(404).json({ message: 'Not found.' });
    if (pr.status !== 'pending') return res.status(400).json({ message: 'Only pending PRs can be approved.' });

    const { remarks } = req.body;
    await db.PR.update(req.params.id, {
      status:     'approved',
      remarks:    remarks || '',
      approvedBy: req.user.id,
      approvedAt: new Date().toISOString(),
    });
    await db.History.log({ entityType:'PR', entityId: req.params.id, action:'approved', userId: req.user.id, userName: req.user.name, userRole: req.user.role, remarks });
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── REJECT ────────────────────────────────────────────────────────────────
router.patch('/:id/reject', requireRole('founder', 'admin'), async (req, res) => {
  try {
    const pr = await db.PR.get(req.params.id);
    if (!pr) return res.status(404).json({ message: 'Not found.' });
    if (pr.status !== 'pending') return res.status(400).json({ message: 'Only pending PRs can be rejected.' });

    const { remarks } = req.body;
    if (!remarks) return res.status(400).json({ message: 'Remarks required when rejecting.' });

    await db.PR.update(req.params.id, {
      status:     'rejected',
      remarks,
      rejectedBy: req.user.id,
      rejectedAt: new Date().toISOString(),
    });
    await db.History.log({ entityType:'PR', entityId: req.params.id, action:'rejected', userId: req.user.id, userName: req.user.name, userRole: req.user.role, remarks });
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── HISTORY ───────────────────────────────────────────────────────────────
router.get('/:id/history', async (req, res) => {
  try {
    const history = await db.History.list('PR', req.params.id);
    res.json(history);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

module.exports = router;
