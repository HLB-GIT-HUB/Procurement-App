/**
 * routes/auth.js
 * GET /api/auth/me – returns current user profile + role.
 * Called immediately after MSAL redirect to confirm access.
 */

const router = require('express').Router();
const { verifyToken } = require('../middleware/auth');

router.get('/me', verifyToken, (req, res) => {
  res.json({
    userId:    req.user.id,
    name:      req.user.name,
    email:     req.user.email,
    role:      req.user.role,
    roleLabel: req.user.roleLabel,
  });
});

// GET /api/config – returns Azure AD config (so client ID never leaks in source)
router.get('/config', (req, res) => {
  res.json({
    azureClientId:  process.env.AZURE_CLIENT_ID,
    azureAuthority: `https://login.microsoftonline.com/${process.env.AZURE_TENANT_ID}`,
    redirectUri:    process.env.REDIRECT_URI || '/',
  });
});

module.exports = router;
