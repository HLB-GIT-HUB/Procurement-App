/**
 * auth.js – Microsoft Azure AD authentication via MSAL.js
 * Reads config from window.APP_CONFIG (injected by Catalyst function)
 * or falls back to environment-specific defaults.
 */

const Auth = (() => {
  // ── Demo / Dev mode ──────────────────────────────────────────────────────
  // When MSAL is unavailable (local preview, offline dev) OR when the URL
  // contains ?demo=<role>, the app runs with a mock user so the full UI
  // can be explored without Azure AD.  Set DEMO_MODE = false in production.
  const DEMO_ROLES = { admin:'Administrator', founder:'Founder', finance:'Finance Dept.', it:'IT Department' };
  const _demoParam = new URLSearchParams(window.location.search).get('demo');
  const DEMO_MODE  = typeof msal === 'undefined' || !!_demoParam;
  const DEMO_ROLE  = (DEMO_ROLES[_demoParam] ? _demoParam : null) || 'admin'; // default admin in preview

  // ── MSAL Configuration ──
  // Replace these with your actual Azure AD app registration values.
  // In production, serve them via a /api/config endpoint from the backend
  // so credentials are never hardcoded in client-side bundles.
  const msalConfig = {
    auth: {
      clientId:    window.APP_CONFIG?.azureClientId    || 'YOUR_AZURE_CLIENT_ID',
      authority:   window.APP_CONFIG?.azureAuthority   || 'https://login.microsoftonline.com/YOUR_TENANT_ID',
      redirectUri: window.APP_CONFIG?.redirectUri      || window.location.origin + '/',
    },
    cache: {
      cacheLocation:       'sessionStorage',
      storeAuthStateInCookie: false,
    },
  };

  const loginRequest = {
    scopes: ['openid', 'profile', 'email', 'User.Read'],
  };

  let msalInstance = null;
  let currentUser  = null;
  let currentToken = null;

  // ── Internal helpers ──

  function _initMsal() {
    if (!msalInstance) {
      msalInstance = new msal.PublicClientApplication(msalConfig);
    }
    return msalInstance;
  }

  async function _acquireToken() {
    const msal = _initMsal();
    const accounts = msal.getAllAccounts();
    if (!accounts.length) return null;

    try {
      const resp = await msal.acquireTokenSilent({ ...loginRequest, account: accounts[0] });
      currentToken = resp.accessToken;
      return currentToken;
    } catch {
      // Silent refresh failed – re-login
      msal.loginRedirect(loginRequest);
      return null;
    }
  }

  async function _handleRedirect() {
    const msal = _initMsal();
    try {
      const resp = await msal.handleRedirectPromise();
      if (resp && resp.account) {
        return resp.account;
      }
      // Check for existing session
      const accounts = msal.getAllAccounts();
      if (accounts.length) return accounts[0];
      return null;
    } catch (e) {
      console.error('MSAL redirect error:', e);
      return null;
    }
  }

  async function _fetchUserProfile(token) {
    const graphResp = await fetch('https://graph.microsoft.com/v1.0/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!graphResp.ok) return null;
    return graphResp.json();
  }

  // ── Public API ──

  async function init() {
    // ── Demo / offline mode ───────────────────────────────────────────────
    if (DEMO_MODE) {
      const ROLE_LABELS = { admin:'Administrator', founder:'Founder', finance:'Finance Dept.', it:'IT Department' };
      const demoNames   = { admin:'Alex (Admin)', founder:'Founder', finance:'Finance User', it:'IT User' };
      currentToken = 'demo-token';
      currentUser  = {
        id:        'demo-' + DEMO_ROLE,
        name:      demoNames[DEMO_ROLE] || 'Demo User',
        email:     `${DEMO_ROLE}@demo.procureflow`,
        role:      DEMO_ROLE,
        roleLabel: ROLE_LABELS[DEMO_ROLE],
        initials:  _initials(demoNames[DEMO_ROLE]),
      };
      return true;
    }

    _initMsal();
    const account = await _handleRedirect();
    if (!account) return false;

    // Acquire token for Graph + our backend
    const token = await _acquireToken();
    if (!token) return false;

    currentToken = token;

    // Get role from our backend (backend maps Azure email → role)
    try {
      const roleResp = await fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!roleResp.ok) {
        Toast.error('Account not authorised. Contact your administrator.');
        return false;
      }

      const data = await roleResp.json();
      currentUser = {
        id:          data.userId,
        name:        data.name || account.name,
        email:       data.email || account.username,
        role:        data.role,      // 'admin' | 'founder' | 'finance' | 'it'
        roleLabel:   data.roleLabel,
        initials:    _initials(data.name || account.name),
      };
      return true;
    } catch (e) {
      console.error('Failed to fetch user role:', e);
      Toast.error('Unable to connect to the server. Please try again.');
      return false;
    }
  }

  function login() {
    if (DEMO_MODE) { window.location.reload(); return; }
    const msal = _initMsal();
    msal.loginRedirect(loginRequest);
  }

  function logout() {
    if (DEMO_MODE) { currentUser = null; currentToken = null; window.location.reload(); return; }
    const msal = _initMsal();
    currentUser  = null;
    currentToken = null;
    msal.logout();
  }

  function getUser()  { return currentUser; }
  function getToken() { return currentToken; }

  function requireRole(...roles) {
    if (!currentUser) return false;
    if (currentUser.role === 'admin') return true;
    return roles.includes(currentUser.role);
  }

  function _initials(name) {
    return (name || 'U')
      .split(' ')
      .map(p => p[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();
  }

  return { init, login, logout, getUser, getToken, requireRole };
})();
