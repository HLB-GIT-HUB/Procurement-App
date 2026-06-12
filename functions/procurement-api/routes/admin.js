/**
 * routes/admin.js – User management (Admin only)
 */

const router = require('express').Router();
const { verifyToken, requireRole } = require('../middleware/auth');
const db = require('../db');

router.use(verifyToken, requireRole('admin'));

// List users
router.get('/users', async (req, res) => {
  try {
    const users = await db.Users.list();
    res.json({ users });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Create user
router.post('/users', async (req, res) => {
  try {
    const { name, email, role, active } = req.body;
    if (!name || !email || !role) return res.status(400).json({ message: 'name, email, and role required.' });
    const validRoles = ['admin','founder','finance','it'];
    if (!validRoles.includes(role)) return res.status(400).json({ message: `Role must be one of: ${validRoles.join(', ')}` });

    const user = await db.Users.create({ name, email: email.toLowerCase(), role, active: active !== false, createdAt: new Date().toISOString() });
    res.status(201).json({ user });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Update user
router.put('/users/:id', async (req, res) => {
  try {
    const { name, email, role, active } = req.body;
    await db.Users.update(req.params.id, { name, email: email?.toLowerCase(), role, active, updatedAt: new Date().toISOString() });
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Delete user
router.delete('/users/:id', async (req, res) => {
  try {
    await db.Users.del(req.params.id);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

module.exports = router;
