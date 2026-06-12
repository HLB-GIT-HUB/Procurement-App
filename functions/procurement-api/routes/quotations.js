/**
 * routes/quotations.js
 * Quotation CRUD + workflow + file upload + comparison endpoint.
 */

const router  = require('express').Router();
const multer  = require('multer');
const { verifyToken, requireRole } = require('../middleware/auth');
const db      = require('../db');

const upload  = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

router.use(verifyToken);

// ── LIST ──────────────────────────────────────────────────────────────────
router.get('/', async (req, res) => {
  try {
    const { page = 1, limit = 15, status, search } = req.query;
    const result = await db.QT.list({ page: +page, limit: +limit, status, search });
    res.json(result);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── GET ONE ───────────────────────────────────────────────────────────────
router.get('/:id', async (req, res) => {
  try {
    const qt = await db.QT.get(req.params.id);
    if (!qt) return res.status(404).json({ message: 'Quotation not found.' });
    res.json(qt);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── CREATE (from approved PR) ─────────────────────────────────────────────
router.post('/', requireRole('it', 'admin'), async (req, res) => {
  try {
    const { purchaseRequestId } = req.body;
    if (!purchaseRequestId) return res.status(400).json({ message: 'purchaseRequestId required.' });

    const pr = await db.PR.get(purchaseRequestId);
    if (!pr) return res.status(404).json({ message: 'Purchase request not found.' });
    if (pr.status !== 'approved') return res.status(400).json({ message: 'Only approved PRs can be converted to quotations.' });

    // Mark PR as converted
    await db.PR.update(purchaseRequestId, { status: 'converted' });
    await db.History.log({ entityType:'PR', entityId: purchaseRequestId, action:'converted', userId: req.user.id, userName: req.user.name, userRole: req.user.role });

    const qtNumber = await db.generateNumber('QT');
    const prItems  = typeof pr.items === 'string' ? JSON.parse(pr.items) : pr.items;

    // Pre-populate items from PR; vendors array empty initially
    const qtItems = (prItems || []).map(item => ({
      ...item,
      vendors: [],
    }));

    const qt = await db.QT.create({
      qtNumber,
      purchaseRequestId,
      prNumber:    pr.prNumber,
      title:       pr.title,
      location:    pr.location,
      assetType:   pr.assetType,
      description: pr.description,
      items:       JSON.stringify(qtItems),
      vendorNames: JSON.stringify([]),
      status:      'draft',
      createdBy:   req.user.id,
      createdAt:   new Date().toISOString(),
      updatedAt:   new Date().toISOString(),
    });

    await db.History.log({ entityType:'QT', entityId: qt.id, action:'created', userId: req.user.id, userName: req.user.name, userRole: req.user.role });
    res.status(201).json(qt);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── UPDATE (add vendor quotes) ─────────────────────────────────────────────
router.put('/:id', async (req, res) => {
  try {
    const qt = await db.QT.get(req.params.id);
    if (!qt) return res.status(404).json({ message: 'Quotation not found.' });
    if (['approved','rejected','po-created'].includes(qt.status)) {
      return res.status(400).json({ message: 'Cannot edit in current status.' });
    }

    const { items, vendorNames } = req.body;

    // Preserve existing addedBy attribution; stamp new vendors with current user
    const existing = typeof qt.items === 'string' ? JSON.parse(qt.items) : (qt.items || []);
    const stamped  = (items || []).map(newItem => {
      const oldItem = existing.find(i => String(i.id) === String(newItem.id));
      return {
        ...newItem,
        vendors: (newItem.vendors || []).map(newV => {
          const oldV = (oldItem?.vendors || []).find(v => v.vendorName === newV.vendorName);
          return {
            ...newV,
            // Keep attribution if already set; stamp with current user if new
            addedByName: oldV?.addedByName || req.user.name,
            addedByRole: oldV?.addedByRole || req.user.role,
            addedAt:     oldV?.addedAt     || new Date().toISOString(),
          };
        }),
      };
    });

    await db.QT.update(req.params.id, {
      items:       JSON.stringify(stamped),
      vendorNames: JSON.stringify(vendorNames || []),
      updatedAt:   new Date().toISOString(),
    });
    await db.History.log({ entityType:'QT', entityId: req.params.id, action:'updated', userId: req.user.id, userName: req.user.name, userRole: req.user.role });
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── SUBMIT BY IT ──────────────────────────────────────────────────────────
router.patch('/:id/submit-it', requireRole('it', 'admin'), async (req, res) => {
  try {
    const qt = await db.QT.get(req.params.id);
    if (!qt) return res.status(404).json({ message: 'Not found.' });
    if (qt.status !== 'draft') return res.status(400).json({ message: 'Quotation is not in draft status.' });

    await db.QT.update(req.params.id, { status: 'it-submitted', itSubmittedAt: new Date().toISOString(), itSubmittedBy: req.user.id });
    await db.History.log({ entityType:'QT', entityId: req.params.id, action:'it-submitted', userId: req.user.id, userName: req.user.name, userRole: req.user.role });
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── SUBMIT BY FINANCE ─────────────────────────────────────────────────────
router.patch('/:id/submit-finance', requireRole('finance', 'admin'), async (req, res) => {
  try {
    const qt = await db.QT.get(req.params.id);
    if (!qt) return res.status(404).json({ message: 'Not found.' });
    if (!['it-submitted', 'finance-review'].includes(qt.status)) {
      return res.status(400).json({ message: 'Invalid status for finance submission.' });
    }

    await db.QT.update(req.params.id, { status: 'pending', finSubmittedAt: new Date().toISOString(), finSubmittedBy: req.user.id });
    await db.History.log({ entityType:'QT', entityId: req.params.id, action:'finance-submitted', userId: req.user.id, userName: req.user.name, userRole: req.user.role });
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── COMPARISON ────────────────────────────────────────────────────────────
// Returns structured comparison data for the Founder
router.get('/:id/comparison', requireRole('founder', 'admin'), async (req, res) => {
  try {
    const qt    = await db.QT.get(req.params.id);
    if (!qt) return res.status(404).json({ message: 'Not found.' });

    const items       = typeof qt.items       === 'string' ? JSON.parse(qt.items)       : (qt.items || []);
    const vendorNames = typeof qt.vendorNames === 'string' ? JSON.parse(qt.vendorNames) : (qt.vendorNames || []);

    // Build per-item vendorQuotes array
    // addedByName/addedByRole are only included for founder/admin (req.user checked here)
    const showAttribution = req.user.role === 'founder' || req.user.role === 'admin';
    const enrichedItems = items.map(item => ({
      id:          item.id,
      name:        item.name,
      description: item.description,
      qty:         item.qty,
      vendorQuotes: vendorNames.map(vName => {
        const vq = (item.vendors || []).find(v => v.vendorName === vName) || {};
        const entry = {
          vendorName: vName,
          qty:        vq.qty      || 0,
          rate:       vq.rate     || 0,
          subTotal:   vq.subTotal || 0,
          files:      vq.files    || [],
        };
        // Only expose attribution to Founder / Admin
        if (showAttribution && vq.addedByName) {
          entry.addedByName = vq.addedByName;
          entry.addedByRole = vq.addedByRole;
          entry.addedAt     = vq.addedAt;
        }
        return entry;
      }),
    }));

    res.json({ vendors: vendorNames, items: enrichedItems });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── APPROVE ───────────────────────────────────────────────────────────────
router.patch('/:id/approve', requireRole('founder', 'admin'), async (req, res) => {
  try {
    const qt = await db.QT.get(req.params.id);
    if (!qt) return res.status(404).json({ message: 'Not found.' });
    if (qt.status !== 'pending') return res.status(400).json({ message: 'Only pending quotations can be approved.' });

    const { selections } = req.body; // { itemId: vendorName }
    await db.QT.update(req.params.id, {
      status:             'approved',
      approvedSelections: JSON.stringify(selections || {}),
      approvedBy:         req.user.id,
      approvedAt:         new Date().toISOString(),
    });
    await db.History.log({ entityType:'QT', entityId: req.params.id, action:'approved', userId: req.user.id, userName: req.user.name, userRole: req.user.role });
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── REJECT ────────────────────────────────────────────────────────────────
router.patch('/:id/reject', requireRole('founder', 'admin'), async (req, res) => {
  try {
    const { remarks } = req.body;
    if (!remarks) return res.status(400).json({ message: 'Remarks required.' });

    await db.QT.update(req.params.id, { status: 'rejected', remarks, rejectedAt: new Date().toISOString() });
    await db.History.log({ entityType:'QT', entityId: req.params.id, action:'rejected', userId: req.user.id, userName: req.user.name, userRole: req.user.role, remarks });
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── FILE UPLOAD ───────────────────────────────────────────────────────────
router.post('/:id/items/:itemId/files', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'No file uploaded.' });

    const { vendorName } = req.body;
    const qt    = await db.QT.get(req.params.id);
    if (!qt)    return res.status(404).json({ message: 'Not found.' });

    // Upload to Catalyst File Store
    const fileUrl  = await db.uploadFile(req.file, req.params.id);
    const fileInfo = { name: req.file.originalname, url: fileUrl, size: req.file.size, uploadedAt: new Date().toISOString() };

    // Attach to the correct vendor on the correct item
    const items = typeof qt.items === 'string' ? JSON.parse(qt.items) : (qt.items || []);
    const item  = items.find(i => String(i.id) === String(req.params.itemId));
    if (item) {
      if (!item.vendors) item.vendors = [];
      let vendor = item.vendors.find(v => v.vendorName === vendorName);
      if (!vendor) {
        vendor = { vendorName, qty: item.qty, rate: 0, subTotal: 0, files: [] };
        item.vendors.push(vendor);
      }
      if (!vendor.files) vendor.files = [];
      vendor.files.push(fileInfo);
    }

    await db.QT.update(req.params.id, { items: JSON.stringify(items), updatedAt: new Date().toISOString() });
    res.json({ success: true, file: fileInfo });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── HISTORY ───────────────────────────────────────────────────────────────
router.get('/:id/history', async (req, res) => {
  try {
    const history = await db.History.list('QT', req.params.id);
    res.json(history);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

module.exports = router;
