/**
 * middleware/auth.js
 * Validates Azure AD JWT tokens via JWKS (public key endpoint).
 * Attaches req.user with { id, name, email, role, roleLabel } after validation.
 */

const jwt    = require('jsonwebtoken');
const jwksRsa= require('jwks-rsa');

const TENANT_ID   = process.env.AZURE_TENANT_ID;
const CLIENT_ID   = process.env.AZURE_CLIENT_ID;

const jwksClient = jwksRsa({
  jwksUri: `https://login.microsoftonline.com/${TENANT_ID}/discovery/v2.0/keys`,
  cache:   true,
  rateLimit: true,
});

function getKey(header, callback) {
  jwksClient.getSigningKey(header.kid, (err, key) => {
    if (err) return callback(err);
    callback(null, key.getPublicKey());
  });
}

/**
 * verifyToken – Express middleware.
 * Extracts Bearer token, verifies it, then looks up the user's role
 * in the Catalyst Datastore (Users table) by email.
 */
async function verifyToken(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Missing or invalid Authorization header.' });
  }

  const token = authHeader.split(' ')[1];

  jwt.verify(
    token,
    getKey,
    {
      audience: CLIENT_ID,
      issuer:   `https://login.microsoftonline.com/${TENANT_ID}/v2.0`,
      algorithms: ['RS256'],
    },
    async (err, decoded) => {
      if (err) {
        return res.status(401).json({ message: 'Invalid or expired token.', detail: err.message });
      }

      // Look up user role in Catalyst Datastore
      try {
        const catalyst = require('../catalyst');
        const db       = catalyst.datastore();
        const table    = db.table('Users');
        const result   = await table.getDocumentDetails({
          select: ['ROWID','name','email','role','active'],
          where:  [{ columnName: 'email', condition: 'equal', value: decoded.preferred_username || decoded.email }],
        });

        if (!result.data?.length) {
          return res.status(403).json({ message: 'User not found in system. Contact administrator.' });
        }

        const dbUser = result.data[0];
        if (!dbUser.active) {
          return res.status(403).json({ message: 'Your account has been deactivated.' });
        }

        const ROLE_LABELS = { admin:'Administrator', founder:'Founder', finance:'Finance Dept.', it:'IT Department' };

        req.user = {
          id:        String(dbUser.ROWID),
          name:      dbUser.name,
          email:     dbUser.email,
          role:      dbUser.role,
          roleLabel: ROLE_LABELS[dbUser.role] || dbUser.role,
        };
        next();
      } catch (dbErr) {
        console.error('Auth DB error:', dbErr);
        res.status(500).json({ message: 'Authentication service error.' });
      }
    }
  );
}

/**
 * requireRole(...roles) – factory that returns middleware restricting access.
 * Admin always passes.
 */
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ message: 'Not authenticated.' });
    if (req.user.role === 'admin' || roles.includes(req.user.role)) return next();
    res.status(403).json({ message: `Access denied. Required role: ${roles.join(' or ')}.` });
  };
}

module.exports = { verifyToken, requireRole };
