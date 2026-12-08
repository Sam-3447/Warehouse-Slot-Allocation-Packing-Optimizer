const router = require('express').Router();
const c = require('../controllers/warehouseController');
const {
  protect,
  requireRole,
  authorizeWarehouse,
  requireUnlock,
} = require('../middleware/authMiddleware');
router.use(protect);
router.get('/company/:companyName', c.getCompanyWarehouses);
router.post('/unlock', requireRole('supervisor'), authorizeWarehouse, c.unlockWarehouse);
router.post('/rename', requireRole('company-admin'), authorizeWarehouse, c.renameWarehouse);
for (const [path, handler] of [
  ['allocate', c.allocateStock],
  ['remove', c.removeStock],
  ['transfer', c.transferStock],
  ['reset', c.resetWarehouse],
])
  router.post('/' + path, requireRole('supervisor'), authorizeWarehouse, requireUnlock, handler);
router.get('/slots/:warehouseId', authorizeWarehouse, requireUnlock, c.getWarehouseSlots);
router.get(
  '/allocations/:warehouseId',
  authorizeWarehouse,
  requireUnlock,
  c.getWarehouseAllocations
);
router.get('/:warehouseId', authorizeWarehouse, requireUnlock, c.getWarehouseFull);
module.exports = router;
