# ProcureFlow – Setup & Deployment Guide

## Architecture

```
procurement-app/
├── catalyst.json                  # Catalyst project config
├── catalyst-setup.json            # DB table definitions (reference)
├── .env.example                   # Environment variables template
├── client/
│   └── procurement/
│       └── public/                # Static web client (SPA)
│           ├── index.html
│           ├── css/styles.css
│           └── js/
│               ├── auth.js        # Azure AD (MSAL)
│               ├── api.js         # HTTP client
│               ├── ui.js          # UI helpers, icons, formatting
│               ├── purchase-request.js
│               ├── quotation.js
│               ├── purchase-order.js
│               ├── reports.js
│               └── app.js         # Router & dashboard
└── functions/
    └── procurement-api/           # Node.js backend (Express)
        ├── index.js               # Entry point
        ├── db.js                  # Catalyst Datastore abstraction
        ├── middleware/auth.js     # Azure AD JWT validation
        └── routes/
            ├── auth.js
            ├── purchase-requests.js
            ├── quotations.js
            ├── purchase-orders.js
            ├── reports.js
            └── admin.js
```

---

## Step 1 – Azure Active Directory Setup

1. Go to **Azure Portal → Azure Active Directory → App registrations → New registration**
2. Name: `ProcureFlow`
3. Supported account types: **Single tenant**
4. Redirect URI: `https://your-app.catalyst.zoho.com/` (type: **SPA**)
5. After creation, note the **Application (client) ID** and **Directory (tenant) ID**
6. Under **API permissions**, add `Microsoft Graph → User.Read` (delegated)
7. Under **Authentication**, add your Catalyst app URL to Redirect URIs

---

## Step 2 – Zoho Catalyst Project Setup

### 2a. Install Catalyst CLI
```bash
npm install -g zcatalyst-cli
catalyst login
```

### 2b. Link this project
```bash
cd procurement-app
catalyst init   # select your existing Catalyst project
```

### 2c. Create Datastore tables
In the Catalyst console → **Datastore**, create each table listed in `catalyst-setup.json`.
Use the exact column names and types specified.

### 2d. Create FileStore folder
In Catalyst console → **FileStore**, create folder: `quotation-attachments`

### 2e. Set Environment Variables
In Catalyst console → **Functions → procurement-api → Configuration → Environment Variables**:

| Key | Value |
|---|---|
| `AZURE_TENANT_ID` | Your Azure tenant ID |
| `AZURE_CLIENT_ID` | Your Azure app client ID |
| `ZOHO_CLIENT_ID` | Zoho API client ID |
| `ZOHO_CLIENT_SECRET` | Zoho API client secret |
| `ZOHO_REFRESH_TOKEN` | Zoho OAuth refresh token |
| `ZOHO_BOOKS_ORG_ID` | Zoho Books organisation ID |
| `REDIRECT_URI` | `https://your-app.catalyst.zoho.com/` |
| `CLIENT_ORIGIN` | `https://your-app.catalyst.zoho.com` |

---

## Step 3 – Configure Azure AD Client ID in Frontend

In `client/procurement/public/js/auth.js`, update the fallback values OR serve them dynamically from `/api/auth/config`:

The app will auto-fetch config from `/api/auth/config` if you serve it before MSAL initialises. The simplest approach is to add a config script tag in `index.html`:

```html
<script>
  window.APP_CONFIG = {
    azureClientId:  'YOUR_CLIENT_ID',
    azureAuthority: 'https://login.microsoftonline.com/YOUR_TENANT_ID',
    redirectUri:    window.location.origin + '/'
  };
</script>
```

---

## Step 4 – Zoho Books OAuth Setup

1. Go to **https://api-console.zoho.in/** → Create a **Server-based Application**
2. Scopes: `ZohoBooks.purchaseorders.CREATE,ZohoBooks.purchaseorders.READ`
3. Generate refresh token using the authorization URL
4. Set `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`, `ZOHO_REFRESH_TOKEN`, `ZOHO_BOOKS_ORG_ID`

---

## Step 5 – Create Initial Admin User

Insert the first admin user directly in the Catalyst Datastore → Users table:
- `name`: Your Name
- `email`: your.email@company.com (must match Azure AD login email)
- `role`: `admin`
- `active`: `true`

Then add other users via the app's **User Management** screen.

---

## Step 6 – Deploy

```bash
# Deploy everything (client + function)
catalyst deploy

# Or deploy individually:
catalyst deploy --only functions
catalyst deploy --only client
```

---

## User Roles

| Role | Capabilities |
|---|---|
| **Admin** | Full access to all modules + User Management |
| **Founder** | Approve/reject Purchase Requests; Compare & approve Quotations |
| **Finance Dept.** | Add vendor quotations; Submit quotations to Founder; Create & sync Purchase Orders |
| **IT Department** | Create Purchase Requests; Create Quotations from approved PRs; Download reports |

---

## Workflow Summary

```
IT creates PR (draft)
    → IT submits PR
        → Founder approves/rejects PR
            → IT converts approved PR to Quotation
                → IT adds vendor quotes + uploads files
                    → IT submits to Finance
                        → Finance adds their vendor quotes
                            → Finance submits to Founder
                                → Founder compares quotations (lowest highlighted)
                                    → Founder selects vendor per item & approves
                                        → Finance creates Purchase Order
                                            → Finance syncs PO to Zoho Books ✓
```

---

## Local Development

```bash
cd functions/procurement-api
npm install
cp ../../.env.example .env
# Fill in your env values
node index.js
# API available at http://localhost:3000/api
```

For the frontend, open `client/procurement/public/index.html` in a browser.
Since MSAL requires a redirect URI, you may need a local HTTP server:
```bash
npx serve client/procurement/public -p 8080
```

---

## Support

For Zoho Catalyst issues: https://docs.catalyst.zoho.com/en/
For Azure AD issues: https://docs.microsoft.com/en-us/azure/active-directory/
