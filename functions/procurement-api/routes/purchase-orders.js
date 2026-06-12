/**
 * routes/purchase-orders.js
 * PO CRUD + Zoho Books sync.
 */

const router = require('express').Router();
const axios  = require('axios');
const { verifyToken, requireRole } = require('../middleware/auth');
const db     = require('../db');

router.use(verifyToken);

// ── LIST ──────────────────────────────────────────────────────────────────
router.get('/', async (req, res) => {
  try {
    const { page = 1, limit = 15, status, search } = req.query;
    const result = await db.PO.list({ page: +page, limit: +limit, status, search });
    res.json(result);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── GET ONE ───────────────────────────────────────────────────────────────
router.get('/:id', async (req, res) => {
  try {
    const po = await db.PO.get(req.params.id);
    if (!po) return res.status(404).json({ message: 'PO not found.' });
    res.json(po);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── CREATE ────────────────────────────────────────────────────────────────
router.post('/', requireRole('finance', 'admin'), async (req, res) => {
  try {
    const {
      vendorName, poDate, deliveryDate, paymentTerms, deliveryTerms,
      reference, vendorAddress, deliveryAddress, terms, notes,
      items, subTotal, taxTotal, totalAmount, quotationId,
    } = req.body;

    if (!vendorName || !items?.length) {
      return res.status(400).json({ message: 'Vendor name and items are required.' });
    }

    let qtNumber = null;
    if (quotationId) {
      const qt = await db.QT.get(quotationId);
      qtNumber  = qt?.qtNumber;
      // Mark quotation as PO created
      if (qt && qt.status === 'approved') {
        await db.QT.update(quotationId, { status: 'po-created' });
        await db.History.log({ entityType:'QT', entityId: quotationId, action:'po-created', userId: req.user.id, userName: req.user.name, userRole: req.user.role });
      }
    }

    const poNumber = await db.generateNumber('PO');
    const po = await db.PO.create({
      poNumber, qtNumber, quotationId: quotationId || '',
      vendorName, poDate, deliveryDate, paymentTerms, deliveryTerms,
      reference, vendorAddress: vendorAddress || '', deliveryAddress: deliveryAddress || '',
      terms: terms || '', notes: notes || '',
      items:       JSON.stringify(items),
      subTotal:    subTotal    || 0,
      taxTotal:    taxTotal    || 0,
      totalAmount: totalAmount || 0,
      status:      'draft',
      createdBy:   req.user.id,
      createdByName: req.user.name,
      createdAt:   new Date().toISOString(),
      updatedAt:   new Date().toISOString(),
    });

    await db.History.log({ entityType:'PO', entityId: po.id, action:'created', userId: req.user.id, userName: req.user.name, userRole: req.user.role });
    res.status(201).json(po);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── UPDATE ────────────────────────────────────────────────────────────────
router.put('/:id', requireRole('finance', 'admin'), async (req, res) => {
  try {
    const po = await db.PO.get(req.params.id);
    if (!po) return res.status(404).json({ message: 'Not found.' });
    if (po.status === 'synced') return res.status(400).json({ message: 'Synced POs cannot be edited.' });

    const { vendorName, poDate, deliveryDate, paymentTerms, deliveryTerms,
            reference, vendorAddress, deliveryAddress, terms, notes,
            items, subTotal, taxTotal, totalAmount } = req.body;

    await db.PO.update(req.params.id, {
      vendorName, poDate, deliveryDate, paymentTerms, deliveryTerms,
      reference, vendorAddress, deliveryAddress, terms, notes,
      items:       JSON.stringify(items),
      subTotal, taxTotal, totalAmount,
      updatedAt:   new Date().toISOString(),
    });
    await db.History.log({ entityType:'PO', entityId: req.params.id, action:'updated', userId: req.user.id, userName: req.user.name, userRole: req.user.role });
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── ISSUE PO ──────────────────────────────────────────────────────────────
router.patch('/:id/submit', requireRole('finance', 'admin'), async (req, res) => {
  try {
    const po = await db.PO.get(req.params.id);
    if (!po) return res.status(404).json({ message: 'Not found.' });
    if (po.status !== 'draft') return res.status(400).json({ message: 'Only draft POs can be issued.' });

    await db.PO.update(req.params.id, { status: 'issued', issuedAt: new Date().toISOString() });
    await db.History.log({ entityType:'PO', entityId: req.params.id, action:'issued', userId: req.user.id, userName: req.user.name, userRole: req.user.role });
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── SYNC TO ZOHO BOOKS ─────────────────────────────────────────────────────
router.post('/:id/sync-zoho-books', requireRole('finance', 'admin'), async (req, res) => {
  try {
    const po    = await db.PO.get(req.params.id);
    if (!po) return res.status(404).json({ message: 'PO not found.' });
    if (po.status === 'synced') return res.status(400).json({ message: 'Already synced to Zoho Books.' });

    const accessToken = await getZohoBooksToken();
    const orgId       = process.env.ZOHO_BOOKS_ORG_ID;
    const items       = typeof po.items === 'string' ? JSON.parse(po.items) : (po.items || []);

    // Build Zoho Books PO payload
    const zbPayload = {
      vendor_name:      po.vendorName,
      purchaseorder_date: po.poDate,
      expected_delivery_date: po.deliveryDate,
      payment_terms_label: po.paymentTerms,
      notes:            po.notes || '',
      terms:            po.terms || '',
      reference_number: po.reference || po.poNumber,
      line_items: items.map(item => ({
        name:        item.name,
        description: item.description || '',
        quantity:    item.qty,
        unit:        item.unit || 'Nos',
        rate:        item.rate,
        tax_percentage: item.taxRate || 0,
      })),
    };

    const zbResp = await axios.post(
      `https://www.zohoapis.in/books/v3/purchaseorders?organization_id=${orgId}`,
      zbPayload,
      {
        headers: {
          Authorization: `Zoho-oauthtoken ${accessToken}`,
          'Content-Type': 'application/json',
        },
      }
    );

    const zbPO = zbResp.data.purchaseorder;
    await db.PO.update(req.params.id, {
      status:       'synced',
      zohoBooksId:  zbPO.purchaseorder_id,
      zohoPONumber: zbPO.purchaseorder_number,
      zohoBooksUrl: `https://books.zoho.in/app#/purchaseorders/${zbPO.purchaseorder_id}`,
      syncedAt:     new Date().toISOString(),
    });
    await db.History.log({ entityType:'PO', entityId: req.params.id, action:'synced-to-zoho-books', userId: req.user.id, userName: req.user.name, userRole: req.user.role });

    res.json({ success: true, zohoPOId: zbPO.purchaseorder_id, zohoPONumber: zbPO.purchaseorder_number });
  } catch (e) {
    console.error('Zoho Books sync error:', e.response?.data || e.message);
    res.status(500).json({ message: 'Zoho Books sync failed: ' + (e.response?.data?.message || e.message) });
  }
});

// ── GET ZOHO BOOKS ACCESS TOKEN ────────────────────────────────────────────
// Uses Zoho OAuth 2.0 refresh token flow
let _zbTokenCache = null;

async function getZohoBooksToken() {
  if (_zbTokenCache && _zbTokenCache.expiresAt > Date.now() + 60000) {
    return _zbTokenCache.token;
  }

  const resp = await axios.post('https://accounts.zoho.in/oauth/v2/token', null, {
    params: {
      refresh_token: process.env.ZOHO_REFRESH_TOKEN,
      client_id:     process.env.ZOHO_CLIENT_ID,
      client_secret: process.env.ZOHO_CLIENT_SECRET,
      grant_type:    'refresh_token',
    },
  });

  _zbTokenCache = {
    token:     resp.data.access_token,
    expiresAt: Date.now() + (resp.data.expires_in * 1000),
  };
  return _zbTokenCache.token;
}

// ── HISTORY ───────────────────────────────────────────────────────────────
router.get('/:id/history', async (req, res) => {
  try {
    const history = await db.History.list('PO', req.params.id);
    res.json(history);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

module.exports = router;
