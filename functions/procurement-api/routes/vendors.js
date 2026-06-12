/**
 * routes/vendors.js
 * Fetches vendor list from Zoho Books and caches it for 5 minutes.
 * Also exposes a lookup endpoint used by PO creation for validation.
 */

const router = require('express').Router();
const axios  = require('axios');
const { verifyToken } = require('../middleware/auth');

router.use(verifyToken);

// ── In-memory cache ────────────────────────────────────────────────────────
let _cache = { vendors: null, expiresAt: 0 };

async function getZohoBooksToken() {
  // Reuse the same token helper as purchase-orders.js
  const resp = await axios.post('https://accounts.zoho.in/oauth/v2/token', null, {
    params: {
      refresh_token: process.env.ZOHO_REFRESH_TOKEN,
      client_id:     process.env.ZOHO_CLIENT_ID,
      client_secret: process.env.ZOHO_CLIENT_SECRET,
      grant_type:    'refresh_token',
    },
  });
  return resp.data.access_token;
}

async function fetchFromZohoBooks() {
  // Return cache if still fresh (5 min TTL)
  if (_cache.vendors && _cache.expiresAt > Date.now()) return _cache.vendors;

  const token = await getZohoBooksToken();
  const orgId = process.env.ZOHO_BOOKS_ORG_ID;

  // Zoho Books returns paginated contacts; fetch up to 200 vendors
  const resp = await axios.get(
    `https://www.zohoapis.in/books/v3/contacts?organization_id=${orgId}&contact_type=vendor&per_page=200`,
    { headers: { Authorization: `Zoho-oauthtoken ${token}` } }
  );

  const vendors = (resp.data.contacts || []).map(c => ({
    id:             c.contact_id,
    name:           c.contact_name,
    email:          c.email           || '',
    phone:          c.phone           || '',
    website:        c.website         || '',
    billingAddress: c.billing_address
      ? [c.billing_address.address, c.billing_address.city, c.billing_address.state, c.billing_address.zip]
          .filter(Boolean).join(', ')
      : '',
    currency:       c.currency_code   || 'INR',
    status:         c.status          || 'active',
    gstTreatment:   c.gst_treatment   || '',
    gstin:          c.gst_no          || '',
    pan:            c.pan_no          || '',
    paymentTerms:   c.payment_terms_label || '',
    outstandingBalance: c.outstanding_receivable_amount || 0,
    source:         'zoho-books',
  }));

  _cache = { vendors, expiresAt: Date.now() + 5 * 60 * 1000 };
  return vendors;
}

// ── GET /api/vendors — full list ─────────────────────────────────────────
router.get('/', async (req, res) => {
  try {
    const { search = '', status = '' } = req.query;

    // Fall back to demo data when Zoho credentials not configured
    if (!process.env.ZOHO_REFRESH_TOKEN || process.env.ZOHO_REFRESH_TOKEN === 'your-zoho-refresh-token') {
      return res.json({ vendors: _getDemoVendors(search, status), source: 'demo' });
    }

    let vendors = await fetchFromZohoBooks();
    if (search) vendors = vendors.filter(v => v.name.toLowerCase().includes(search.toLowerCase()));
    if (status) vendors = vendors.filter(v => v.status === status);

    res.json({ vendors, source: 'zoho-books' });
  } catch (e) {
    console.error('Vendor fetch error:', e.response?.data || e.message);
    // Degrade gracefully — return demo data with a warning
    res.json({ vendors: _getDemoVendors(), source: 'demo', warning: 'Could not reach Zoho Books: ' + e.message });
  }
});

// ── GET /api/vendors/lookup?name=… — used by PO validation ───────────────
router.get('/lookup', async (req, res) => {
  try {
    const { name } = req.query;
    if (!name) return res.status(400).json({ message: 'name parameter required.' });

    if (!process.env.ZOHO_REFRESH_TOKEN || process.env.ZOHO_REFRESH_TOKEN === 'your-zoho-refresh-token') {
      const demo = _getDemoVendors();
      const match = demo.find(v => v.name.toLowerCase() === name.toLowerCase().trim());
      return res.json({ exists: !!match, vendor: match || null, source: 'demo' });
    }

    const vendors = await fetchFromZohoBooks();
    const match   = vendors.find(v => v.name.toLowerCase() === name.toLowerCase().trim());
    res.json({ exists: !!match, vendor: match || null, source: 'zoho-books' });
  } catch (e) {
    res.status(500).json({ message: 'Vendor lookup failed: ' + e.message });
  }
});

// ── GET /api/vendors/refresh — force cache bust (admin) ──────────────────
router.post('/refresh', async (req, res) => {
  _cache = { vendors: null, expiresAt: 0 };
  try {
    const vendors = await fetchFromZohoBooks();
    res.json({ success: true, count: vendors.length });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── Demo vendor data ───────────────────────────────────────────────────────
function _getDemoVendors(search = '', status = '') {
  const all = [
    { id:'v1', name:'TechVision Pvt Ltd',        email:'sales@techvision.in',     phone:'080-41234567', billingAddress:'123, Tech Park, Whitefield, Bengaluru – 560066', currency:'INR', status:'active', gstin:'29AABCT1234A1Z5', pan:'AABCT1234A', paymentTerms:'Net 30', gstTreatment:'business_gst', outstandingBalance:0, source:'demo' },
    { id:'v2', name:'ServerPro India',            email:'info@serverpro.in',       phone:'044-28765432', billingAddress:'45, Industrial Estate, Guindy, Chennai – 600032',  currency:'INR', status:'active', gstin:'33AADCS5678B1Z2', pan:'AADCS5678B', paymentTerms:'Net 45', gstTreatment:'business_gst', outstandingBalance:0, source:'demo' },
    { id:'v3', name:'Digital Edge Solutions',     email:'contact@digitaledge.co',  phone:'022-66789012', billingAddress:'501, Bandra-Kurla Complex, Mumbai – 400051',        currency:'INR', status:'active', gstin:'27AACDP9012C1Z9', pan:'AACDP9012C', paymentTerms:'Net 30', gstTreatment:'business_gst', outstandingBalance:0, source:'demo' },
    { id:'v4', name:'InfraBridge',                email:'sales@infrabridge.com',   phone:'011-43210987', billingAddress:'Plot 12, Okhla Phase 1, New Delhi – 110020',        currency:'INR', status:'active', gstin:'07AACFI3456D1Z6', pan:'AACFI3456D', paymentTerms:'Net 30', gstTreatment:'business_gst', outstandingBalance:0, source:'demo' },
    { id:'v5', name:'iStore Corporate',           email:'b2b@istore.in',           phone:'080-33445566', billingAddress:'MG Road, Bengaluru – 560001',                        currency:'INR', status:'active', gstin:'29AAACI7890E1Z1', pan:'AAACI7890E', paymentTerms:'Net 15', gstTreatment:'business_gst', outstandingBalance:0, source:'demo' },
    { id:'v6', name:'NetGear Distributors India', email:'enterprise@netgear.in',   phone:'040-23456789', billingAddress:'Hitech City, Hyderabad – 500081',                   currency:'INR', status:'active', gstin:'36AABCN2345F1Z3', pan:'AABCN2345F', paymentTerms:'Net 30', gstTreatment:'business_gst', outstandingBalance:0, source:'demo' },
    { id:'v7', name:'Cisco Systems India',        email:'india-orders@cisco.com',  phone:'080-39876543', billingAddress:'Prestige Tech Park, Sarjapur Rd, Bengaluru – 560103',currency:'INR',status:'active', gstin:'29AAACF4321G1Z7', pan:'AAACF4321G', paymentTerms:'Net 45', gstTreatment:'business_gst', outstandingBalance:0, source:'demo' },
    { id:'v8', name:'OfficeSupply Co.',           email:'orders@officesupply.in',  phone:'022-55667788', billingAddress:'Andheri East, Mumbai – 400069',                    currency:'INR', status:'inactive', gstin:'27AAACO8765H1Z4', pan:'AAACO8765H', paymentTerms:'Due on Receipt', gstTreatment:'consumer', outstandingBalance:0, source:'demo' },
  ];

  let result = all;
  if (search) result = result.filter(v => v.name.toLowerCase().includes(search.toLowerCase()));
  if (status) result = result.filter(v => v.status === status);
  return result;
}

module.exports = router;
