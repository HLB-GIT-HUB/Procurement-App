/**
 * api.js – Centralised HTTP client for all backend calls.
 * Every request automatically attaches the Azure AD Bearer token.
 */

const API = (() => {
  const BASE = '/api';

  // ── Demo data (shown when backend unavailable) ─────────────────────────
  const _DEMO = (() => {
    const now  = () => new Date().toISOString();
    const d    = n => new Date(Date.now() - n * 864e5).toISOString();
    const cur  = n => '₹ ' + n.toLocaleString('en-IN');

    const users = [
      { id:'u1', name:'Alex Admin',    email:'admin@demo.com',   role:'admin',   active:true, createdAt:d(90) },
      { id:'u2', name:'Fiona Founder', email:'founder@demo.com', role:'founder', active:true, createdAt:d(90) },
      { id:'u3', name:'Fred Finance',  email:'finance@demo.com', role:'finance', active:true, createdAt:d(90) },
      { id:'u4', name:'Ivan IT',       email:'it@demo.com',      role:'it',      active:true, createdAt:d(90) },
    ];

    const vendors = [
      { id:'v1', name:'TechVision Pvt Ltd',        email:'sales@techvision.in',    phone:'080-41234567', billingAddress:'123, Tech Park, Whitefield, Bengaluru – 560066', currency:'INR', status:'active', gstin:'29AABCT1234A1Z5', pan:'AABCT1234A', paymentTerms:'Net 30', gstTreatment:'business_gst', outstandingBalance:0, source:'demo' },
      { id:'v2', name:'ServerPro India',            email:'info@serverpro.in',      phone:'044-28765432', billingAddress:'45, Industrial Estate, Guindy, Chennai – 600032',  currency:'INR', status:'active', gstin:'33AADCS5678B1Z2', pan:'AADCS5678B', paymentTerms:'Net 45', gstTreatment:'business_gst', outstandingBalance:0, source:'demo' },
      { id:'v3', name:'Digital Edge Solutions',     email:'contact@digitaledge.co', phone:'022-66789012', billingAddress:'501, Bandra-Kurla Complex, Mumbai – 400051',        currency:'INR', status:'active', gstin:'27AACDP9012C1Z9', pan:'AACDP9012C', paymentTerms:'Net 30', gstTreatment:'business_gst', outstandingBalance:0, source:'demo' },
      { id:'v4', name:'InfraBridge',                email:'sales@infrabridge.com',  phone:'011-43210987', billingAddress:'Plot 12, Okhla Phase 1, New Delhi – 110020',        currency:'INR', status:'active', gstin:'07AACFI3456D1Z6', pan:'AACFI3456D', paymentTerms:'Net 30', gstTreatment:'business_gst', outstandingBalance:0, source:'demo' },
      { id:'v5', name:'iStore Corporate',           email:'b2b@istore.in',          phone:'080-33445566', billingAddress:'MG Road, Bengaluru – 560001',                        currency:'INR', status:'active', gstin:'29AAACI7890E1Z1', pan:'AAACI7890E', paymentTerms:'Net 15', gstTreatment:'business_gst', outstandingBalance:0, source:'demo' },
      { id:'v6', name:'NetGear Distributors India', email:'enterprise@netgear.in',  phone:'040-23456789', billingAddress:'Hitech City, Hyderabad – 500081',                   currency:'INR', status:'active', gstin:'36AABCN2345F1Z3', pan:'AABCN2345F', paymentTerms:'Net 30', gstTreatment:'business_gst', outstandingBalance:0, source:'demo' },
      { id:'v7', name:'Cisco Systems India',        email:'india-orders@cisco.com', phone:'080-39876543', billingAddress:'Prestige Tech Park, Sarjapur Rd, Bengaluru – 560103', currency:'INR', status:'active', gstin:'29AAACF4321G1Z7', pan:'AAACF4321G', paymentTerms:'Net 45', gstTreatment:'business_gst', outstandingBalance:0, source:'demo' },
      { id:'v8', name:'OfficeSupply Co.',           email:'orders@officesupply.in', phone:'022-55667788', billingAddress:'Andheri East, Mumbai – 400069',                    currency:'INR', status:'inactive', gstin:'27AAACO8765H1Z4', pan:'AAACO8765H', paymentTerms:'Due on Receipt', gstTreatment:'consumer', outstandingBalance:0, source:'demo' },
    ];

    const prs = [
      { id:'pr1', prNumber:'PR-0001', title:'Laptops for Sales Team', location:'Head Office', assetType:'Computer & Peripherals',
        description:'15 laptops needed for new sales hires joining Q4.', totalAmount:975000,
        status:'approved', submittedByName:'Ivan IT', createdAt:d(10), updatedAt:d(9), submittedAt:d(9),
        approvedAt:d(8), remarks:'', requiredDate:'2026-07-15',
        items:[
          {id:'i1',name:'Dell Latitude 5540',description:'i7 16GB 512SSD',qty:15,rate:65000,subTotal:975000},
        ]},
      { id:'pr2', prNumber:'PR-0002', title:'Network Switches – Branch Mumbai', location:'Branch Office – Mumbai', assetType:'Networking Equipment',
        description:'Replace aging 2018 switches with Cisco 9200 series.', totalAmount:320000,
        status:'pending', submittedByName:'Ivan IT', createdAt:d(5), updatedAt:d(4), submittedAt:d(4),
        requiredDate:'2026-07-30',
        items:[
          {id:'i2',name:'Cisco Catalyst 9200',description:'48-port PoE',qty:4,rate:80000,subTotal:320000},
        ]},
      { id:'pr3', prNumber:'PR-0003', title:'Standing Desks – Head Office', location:'Head Office', assetType:'Office Furniture',
        description:'Ergonomic sit-stand desks for open floor plan.', totalAmount:150000,
        status:'draft', submittedByName:'Ivan IT', createdAt:d(2), updatedAt:d(2), requiredDate:'',
        items:[
          {id:'i3',name:'IKEA Bekant Standing Desk',description:'160×80cm',qty:10,rate:15000,subTotal:150000},
        ]},
      { id:'pr4', prNumber:'PR-0004', title:'Security Cameras – Data Centre', location:'Data Centre', assetType:'Security Systems',
        description:'IP cameras with NVR for 24/7 monitoring.', totalAmount:480000,
        status:'rejected', submittedByName:'Ivan IT', createdAt:d(15), updatedAt:d(13),
        remarks:'Budget not approved for this quarter. Re-submit in Q3.', requiredDate:'2026-06-30',
        items:[
          {id:'i4',name:'Hikvision DS-2CD2143G2',description:'4MP dome camera',qty:12,rate:25000,subTotal:300000},
          {id:'i5',name:'Hikvision NVR 16ch',description:'4K recording',qty:2,rate:90000,subTotal:180000},
        ]},
      { id:'pr5', prNumber:'PR-0005', title:'Server Upgrade – Mumbai DC', location:'Data Centre', assetType:'Server & Storage',
        description:'Replace EOL servers.', totalAmount:1200000,
        status:'converted', submittedByName:'Ivan IT', createdAt:d(20), updatedAt:d(18), requiredDate:'2026-07-01',
        items:[
          {id:'i6',name:'Dell PowerEdge R750',description:'2xXeon 64GB',qty:2,rate:600000,subTotal:1200000},
        ]},
    ];

    const qts = [
      { id:'qt1', qtNumber:'QT-0001', purchaseRequestId:'pr5', prNumber:'PR-0005',
        title:'Server Upgrade – Mumbai DC', location:'Data Centre', assetType:'Server & Storage',
        description:'Replace EOL servers.',
        vendorNames:['TechVision Pvt Ltd','ServerPro India','Digital Edge Solutions'],
        vendorCount:3, lowestTotal:1140000, status:'pending',
        itSubmittedAt:d(16), finSubmittedAt:d(14), createdAt:d(18), updatedAt:d(14),
        items:[
          { id:'i6', name:'Dell PowerEdge R750', description:'2xXeon 64GB', qty:2,
            vendors:[
              {vendorName:'TechVision Pvt Ltd',   qty:2, rate:570000, subTotal:1140000, files:[]},
              {vendorName:'ServerPro India',       qty:2, rate:595000, subTotal:1190000, files:[]},
              {vendorName:'Digital Edge Solutions',qty:2, rate:610000, subTotal:1220000, files:[]},
            ]
          },
        ],
        approvedSelections: null,
      },
      { id:'qt2', qtNumber:'QT-0002', purchaseRequestId:'pr1', prNumber:'PR-0001',
        title:'Laptops for Sales Team', location:'Head Office', assetType:'Computer & Peripherals',
        description:'15 laptops for new hires.',
        vendorNames:['TechVision Pvt Ltd','InfraBridge','iStore Corporate'],
        vendorCount:3, lowestTotal:945000, status:'approved',
        itSubmittedAt:d(7), finSubmittedAt:d(6), approvedAt:d(5), createdAt:d(8), updatedAt:d(5),
        items:[
          { id:'i1', name:'Dell Latitude 5540', description:'i7 16GB 512SSD', qty:15,
            vendors:[
              {vendorName:'TechVision Pvt Ltd',qty:15, rate:63000, subTotal:945000, files:[]},
              {vendorName:'InfraBridge',        qty:15, rate:65000, subTotal:975000, files:[]},
              {vendorName:'iStore Corporate',   qty:15, rate:67500, subTotal:1012500,files:[]},
            ]
          },
        ],
        approvedSelections:{'i1':'TechVision Pvt Ltd'},
      },
    ];

    const pos = [
      { id:'po1', poNumber:'PO-0001', qtNumber:'QT-0002', quotationId:'qt2',
        vendorName:'TechVision Pvt Ltd', poDate:'2026-06-05', deliveryDate:'2026-06-25',
        paymentTerms:'Net 30', deliveryTerms:'DDP', reference:'QT-0002',
        vendorAddress:'123, Tech Park, Whitefield, Bengaluru – 560066',
        deliveryAddress:'ProcureFlow HQ, 7th Floor, Connaught Place, New Delhi – 110001',
        terms:'Warranty: 3 years on-site. Delivery: within 20 days of PO.',
        notes:'Coordinate delivery with IT dept.',
        subTotal:945000, taxTotal:170100, totalAmount:1115100,
        status:'synced', zohoBooksId:'ZB-PO-00041', zohoPONumber:'PO-00041',
        zohoBooksUrl:'https://books.zoho.in/app#/purchaseorders/ZB-PO-00041',
        syncedAt:d(3), createdByName:'Fred Finance', createdAt:d(4), updatedAt:d(3),
        items:[
          {id:'i1',name:'Dell Latitude 5540',description:'i7 16GB 512SSD',qty:15,unit:'Nos',rate:63000,taxRate:18,taxAmount:170100,subTotal:945000,total:1115100},
        ]},
    ];

    const summary = {
      totalPR:9, totalQT:4, totalPO:2, totalPOValue:2230200, syncedToBooks:1,
      pendingApprovals:2, pendingPR:1, pendingQT:1,
      prDraft:1, prPending:1, prApproved:1, prRejected:1, prConverted:1,
      qtDraft:0, qtITSubmit:0, qtFinReview:0, qtPending:1, qtApproved:1, qtPOCreated:1,
      poDraft:0, poIssued:1, poSynced:1,
      recentPR: prs.slice(0,4),
      recentQT: qts,
      monthlyPO:[],
    };

    return { prs, qts, pos, users, vendors, summary };
  })();

  function _demoMode() { return typeof msal === 'undefined' || !!new URLSearchParams(window.location.search).get('demo'); }

  async function _demoReq(method, path, body) {
    await new Promise(r => setTimeout(r, 180)); // simulate latency
    const seg = path.split('?')[0].replace(/^\//, '').split('/');

    // ── Auth ──
    if (path.startsWith('/auth/me')) return { userId:'u1', name:'Alex Admin', email:'admin@demo.com', role:'admin', roleLabel:'Administrator' };

    // ── Reports ──
    if (path.startsWith('/reports/summary'))          return _DEMO.summary;
    if (path.startsWith('/reports/purchase-requests'))return { records: _DEMO.prs, total:_DEMO.prs.length, page:1, totalPages:1 };
    if (path.startsWith('/reports/quotations'))       return { records: _DEMO.qts, total:_DEMO.qts.length, page:1, totalPages:1 };
    if (path.startsWith('/reports/purchase-orders'))  return { records: _DEMO.pos, total:_DEMO.pos.length, page:1, totalPages:1 };
    if (path.startsWith('/reports/export'))           return { csv: 'No,Data\n1,Demo' };

    // ── Purchase Requests ──
    if (seg[0] === 'purchase-requests') {
      if (method === 'GET' && !seg[1])      return { records:_DEMO.prs, total:_DEMO.prs.length, page:1, totalPages:1 };
      if (method === 'GET' && seg[2] === 'history') return [
        {action:'submitted',userName:'Ivan IT',userRole:'it',createdAt:new Date(Date.now()-4*864e5).toISOString(),remarks:''},
        {action:'created',  userName:'Ivan IT',userRole:'it',createdAt:new Date(Date.now()-5*864e5).toISOString(),remarks:''},
      ];
      if (method === 'GET')                 return _DEMO.prs.find(p=>p.id===seg[1]) || _DEMO.prs[0];
      if (method === 'POST')                { const n={...body,id:'pr-new-'+Date.now(),prNumber:'PR-NEW',status:'draft',createdAt:new Date().toISOString()}; _DEMO.prs.unshift(n); return n; }
      if (method === 'PUT')                 { const p=_DEMO.prs.find(x=>x.id===seg[1]); if(p)Object.assign(p,body); return p; }
      if (path.includes('/submit'))         { const p=_DEMO.prs.find(x=>x.id===seg[1]); if(p)p.status='pending'; return {success:true}; }
      if (path.includes('/approve'))        { const p=_DEMO.prs.find(x=>x.id===seg[1]); if(p){p.status='approved';p.remarks=body?.remarks||'';} return {success:true}; }
      if (path.includes('/reject'))         { const p=_DEMO.prs.find(x=>x.id===seg[1]); if(p){p.status='rejected';p.remarks=body?.remarks||'';} return {success:true}; }
    }

    // ── Quotations ──
    if (seg[0] === 'quotations') {
      if (method === 'GET' && !seg[1])      return { records:_DEMO.qts, total:_DEMO.qts.length, page:1, totalPages:1 };
      if (method === 'GET' && seg[2] === 'history') return [{action:'finance-submitted',userName:'Fred Finance',userRole:'finance',createdAt:new Date().toISOString(),remarks:''}];
      if (method === 'GET' && seg[2] === 'comparison') {
        const qt = _DEMO.qts.find(q=>q.id===seg[1]) || _DEMO.qts[0];
        // Simulate mixed attribution: IT added first two vendors, Finance added the third
        const _dago = n => new Date(Date.now() - n * 864e5).toISOString();
        const attributions = [
          { addedByName:'Ivan IT',      addedByRole:'it',      addedAt: _dago(16) },
          { addedByName:'Ivan IT',      addedByRole:'it',      addedAt: _dago(16) },
          { addedByName:'Fred Finance', addedByRole:'finance', addedAt: _dago(14) },
        ];
        return {
          vendors: qt.vendorNames,
          items: (qt.items||[]).map(item=>({
            ...item,
            vendorQuotes:(item.vendors||[]).map((v,i)=>({
              vendorName:  v.vendorName,
              qty:         v.qty,
              rate:        v.rate,
              subTotal:    v.subTotal,
              files:       v.files,
              addedByName: (attributions[i]||attributions[0]).addedByName,
              addedByRole: (attributions[i]||attributions[0]).addedByRole,
              addedAt:     (attributions[i]||attributions[0]).addedAt,
            }))
          }))
        };
      }
      if (method === 'GET')                 return _DEMO.qts.find(q=>q.id===seg[1]) || _DEMO.qts[0];
      if (method === 'POST')                { const pr=_DEMO.prs.find(p=>p.id===body?.purchaseRequestId); const n={id:'qt-'+Date.now(),qtNumber:'QT-NEW',status:'draft',purchaseRequestId:body?.purchaseRequestId,prNumber:pr?.prNumber,title:pr?.title,location:pr?.location,assetType:pr?.assetType,description:pr?.description,items:pr?.items?.map(i=>({...i,vendors:[]})),vendorNames:[],vendorCount:0,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()}; _DEMO.qts.unshift(n); return n; }
      if (method === 'PUT')                 { const q=_DEMO.qts.find(x=>x.id===seg[1]); if(q){Object.assign(q,{items:body?.items||q.items,vendorNames:body?.vendorNames||q.vendorNames,vendorCount:(body?.vendorNames||[]).length,updatedAt:new Date().toISOString()});} return {success:true}; }
      if (path.includes('/submit-it'))      { const q=_DEMO.qts.find(x=>x.id===seg[1]); if(q)q.status='it-submitted'; return {success:true}; }
      if (path.includes('/submit-finance')) { const q=_DEMO.qts.find(x=>x.id===seg[1]); if(q)q.status='pending'; return {success:true}; }
      if (path.includes('/approve'))        { const q=_DEMO.qts.find(x=>x.id===seg[1]); if(q){q.status='approved';q.approvedSelections=body?.selections;} return {success:true}; }
      if (path.includes('/reject'))         { const q=_DEMO.qts.find(x=>x.id===seg[1]); if(q){q.status='rejected';q.remarks=body?.remarks;} return {success:true}; }
      if (path.includes('/files'))          return { success:true, file:{name:'demo-quote.pdf', url:'#', uploadedAt:new Date().toISOString()} };
    }

    // ── Purchase Orders ──
    if (seg[0] === 'purchase-orders') {
      if (method === 'GET' && !seg[1])      return { records:_DEMO.pos, total:_DEMO.pos.length, page:1, totalPages:1 };
      if (method === 'GET' && seg[2] === 'history') return [{action:'created',userName:'Fred Finance',userRole:'finance',createdAt:new Date().toISOString(),remarks:''}];
      if (method === 'GET')                 return _DEMO.pos.find(p=>p.id===seg[1]) || _DEMO.pos[0];
      if (method === 'POST' && !seg[1])     { const n={...body,id:'po-'+Date.now(),poNumber:'PO-NEW',status:'draft',createdByName:'Fred Finance',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()}; _DEMO.pos.unshift(n); return n; }
      if (path.includes('/submit'))         { const p=_DEMO.pos.find(x=>x.id===seg[1]); if(p)p.status='issued'; return {success:true}; }
      if (path.includes('/sync-zoho-books')){ const p=_DEMO.pos.find(x=>x.id===seg[1]); if(p){p.status='synced';p.zohoBooksId='ZB-PO-DEMO';p.zohoBooksUrl='#';} return {success:true,zohoPOId:'ZB-PO-DEMO'}; }
    }

    // ── Vendors ──
    if (seg[0] === 'vendors') {
      let list = [..._DEMO.vendors];
      const qs = new URLSearchParams(path.split('?')[1] || '');
      const search = qs.get('search') || '';
      const status = qs.get('status') || '';
      const name   = qs.get('name')   || '';

      if (seg[1] === 'lookup') {
        const match = list.find(v => v.name.toLowerCase() === name.toLowerCase().trim());
        return { exists: !!match, vendor: match || null, source: 'demo' };
      }
      if (method === 'POST' && seg[1] === 'refresh') return { success: true, count: list.length };

      if (search) list = list.filter(v => v.name.toLowerCase().includes(search.toLowerCase()));
      if (status) list = list.filter(v => v.status === status);
      return { vendors: list, source: 'demo' };
    }

    // ── Admin ──
    if (seg[0] === 'admin' && seg[1] === 'users') {
      if (method === 'GET')    return { users: _DEMO.users };
      if (method === 'POST')   { const n={...body,id:'u-'+Date.now(),createdAt:new Date().toISOString()}; _DEMO.users.push(n); return {user:n}; }
      if (method === 'PUT')    { const u=_DEMO.users.find(x=>x.id===seg[2]); if(u)Object.assign(u,body); return {success:true}; }
      if (method === 'DELETE') { const i=_DEMO.users.findIndex(x=>x.id===seg[2]); if(i>-1)_DEMO.users.splice(i,1); return {success:true}; }
    }

    return { records:[], total:0, page:1, totalPages:1 };
  }

  async function _req(method, path, body, isFormData) {
    if (_demoMode()) return _demoReq(method, path, body);

    const token = Auth.getToken();
    const headers = { Authorization: `Bearer ${token}` };
    if (!isFormData) headers['Content-Type'] = 'application/json';

    const opts = { method, headers };
    if (body) opts.body = isFormData ? body : JSON.stringify(body);

    let resp;
    try {
      resp = await fetch(BASE + path, opts);
    } catch {
      throw new Error('Network error. Please check your connection.');
    }

    if (resp.status === 401) { Auth.logout(); return; }

    const text = await resp.text();
    let data;
    try { data = JSON.parse(text); } catch { data = { message: text }; }

    if (!resp.ok) throw new Error(data.message || `Request failed (${resp.status})`);
    return data;
  }

  const get    = (path)          => _req('GET',    path);
  const post   = (path, body)    => _req('POST',   path, body);
  const put    = (path, body)    => _req('PUT',    path, body);
  const patch  = (path, body)    => _req('PATCH',  path, body);
  const del    = (path)          => _req('DELETE', path);
  const upload = (path, formData)=> _req('POST',   path, formData, true);

  // ── Purchase Requests ──
  const PR = {
    list:     (params = {}) => get('/purchase-requests?' + new URLSearchParams(params)),
    get:      (id)          => get(`/purchase-requests/${id}`),
    create:   (data)        => post('/purchase-requests', data),
    update:   (id, data)    => put(`/purchase-requests/${id}`, data),
    submit:   (id)          => patch(`/purchase-requests/${id}/submit`),
    approve:  (id, remarks) => patch(`/purchase-requests/${id}/approve`, { remarks }),
    reject:   (id, remarks) => patch(`/purchase-requests/${id}/reject`,  { remarks }),
    history:  (id)          => get(`/purchase-requests/${id}/history`),
  };

  // ── Quotations ──
  const QT = {
    list:         (params = {})        => get('/quotations?' + new URLSearchParams(params)),
    get:          (id)                 => get(`/quotations/${id}`),
    create:       (data)               => post('/quotations', data),
    update:       (id, data)           => put(`/quotations/${id}`, data),
    submitIT:     (id)                 => patch(`/quotations/${id}/submit-it`),
    submitFin:    (id)                 => patch(`/quotations/${id}/submit-finance`),
    approve:      (id, selections)     => patch(`/quotations/${id}/approve`, { selections }),
    reject:       (id, remarks)        => patch(`/quotations/${id}/reject`,  { remarks }),
    uploadFile:   (id, itemId, fd)     => upload(`/quotations/${id}/items/${itemId}/files`, fd),
    comparison:   (id)                 => get(`/quotations/${id}/comparison`),
    history:      (id)                 => get(`/quotations/${id}/history`),
  };

  // ── Purchase Orders ──
  const PO = {
    list:     (params = {}) => get('/purchase-orders?' + new URLSearchParams(params)),
    get:      (id)          => get(`/purchase-orders/${id}`),
    create:   (data)        => post('/purchase-orders', data),
    update:   (id, data)    => put(`/purchase-orders/${id}`, data),
    submit:   (id)          => patch(`/purchase-orders/${id}/submit`),
    syncBooks:(id)          => post(`/purchase-orders/${id}/sync-zoho-books`),
    history:  (id)          => get(`/purchase-orders/${id}/history`),
  };

  // ── Reports ──
  const Reports = {
    summary:  ()       => get('/reports/summary'),
    prStatus: (params) => get('/reports/purchase-requests?' + new URLSearchParams(params)),
    qtStatus: (params) => get('/reports/quotations?' + new URLSearchParams(params)),
    poStatus: (params) => get('/reports/purchase-orders?' + new URLSearchParams(params)),
    export:   (type, params) => get(`/reports/export/${type}?` + new URLSearchParams(params)),
  };

  // ── Vendors ──
  const Vendors = {
    list:    (params = {}) => get('/vendors?' + new URLSearchParams(params)),
    lookup:  (name)        => get('/vendors/lookup?name=' + encodeURIComponent(name)),
    refresh: ()            => post('/vendors/refresh'),
  };

  // ── Users / Admin ──
  const Users = {
    list:   ()         => get('/admin/users'),
    update: (id, data) => put(`/admin/users/${id}`, data),
    create: (data)     => post('/admin/users', data),
    del:    (id)       => del(`/admin/users/${id}`),
  };

  return { get, post, put, patch, del, upload, PR, QT, PO, Reports, Vendors, Users };
})();
