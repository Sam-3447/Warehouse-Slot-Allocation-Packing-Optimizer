const router = require('express').Router();
const c = require('../controllers/requestController');
const { protect, requireRole } = require('../middleware/authMiddleware');
router.use(protect);
router.get('/', requireRole('company-admin', 'platform-admin'), c.list);
router.post('/', requireRole('company-admin'), c.create);
router.post('/:id/decide', requireRole('platform-admin'), c.decide);
router.delete('/:id', requireRole('platform-admin'), c.remove);
module.exports = router;
