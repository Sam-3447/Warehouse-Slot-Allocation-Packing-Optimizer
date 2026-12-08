const mongoose = require('mongoose');
const { createHash } = require('crypto');
const Slot = require('../models/Slot');
const WarehouseState = require('../models/WarehouseState');
const Movement = require('../models/Movement');
const httpError = require('../utils/httpError');
const { totals, allocate } = require('./packing');
async function mutate(req, type, operation) {
  const idempotencyKey = req.headers['idempotency-key'];
  if (typeof idempotencyKey !== 'string' || !/^[a-z0-9-]{16,80}$/i.test(idempotencyKey))
    throw httpError(400, 'A valid Idempotency-Key header is required.');
  const warehouseId = req.warehouseId;
  const requestHash = createHash('sha256')
    .update(JSON.stringify({ type, body: req.body }))
    .digest('hex');
  // Every mutation writes this shared document, serializing concurrent transactions.
  try {
    await WarehouseState.updateOne(
      { warehouseId },
      { $setOnInsert: { warehouseId, pending: [], log: [], revision: 0 } },
      { upsert: true }
    );
  } catch (err) {
    if (err.code !== 11000) throw err;
  }
  return mongoose.connection.transaction(async (session) => {
    const state = await WarehouseState.findOneAndUpdate(
      { warehouseId },
      { $inc: { revision: 1 } },
      { returnDocument: 'after', session }
    );
    const previous = await Movement.findOne({ warehouseId, idempotencyKey }).session(session);
    if (previous) {
      if (previous.requestHash !== requestHash)
        throw httpError(409, 'This operation key was already used for another request.');
      return previous.result;
    }
    const slots = await Slot.find({ warehouseId })
      .sort({ rackId: 1, bay: 1, level: 1 })
      .session(session)
      .lean();
    if (!slots.length)
      throw httpError(
        409,
        'This warehouse has no provisioned slots. Ask the platform administrator to repair its layout.'
      );
    const pending = state.pending.map((u) => u.toObject());
    const result = await operation(slots, pending, session);
    state.pending = pending;
    state.log.unshift({ text: result.message, at: new Date(), email: req.user.email, kind: type });
    state.log = state.log.slice(0, 100);
    await Slot.bulkWrite(
      slots.map((s) => {
        totals(s);
        return {
          updateOne: {
            filter: { _id: s._id },
            update: {
              $set: {
                units: s.units,
                currentVolume: s.currentVolume,
                currentWeight: s.currentWeight,
                status: s.status,
              },
            },
          },
        };
      }),
      { session }
    );
    await state.save({ session });
    const response = { success: true, ...result, revision: state.revision };
    await Movement.create(
      [{ warehouseId, idempotencyKey, requestHash, type, email: req.user.email, result: response }],
      { session }
    );
    return response;
  });
}
function retryPending(slots, pending) {
  const result = allocate(slots, pending);
  pending.splice(0, pending.length, ...result.rejected.map(({ reason, ...unit }) => unit));
  return result.placed;
}
module.exports = { mutate, retryPending };
