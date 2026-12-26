import { Router } from 'express';
import { col } from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { businessInput, packageInput } from '../schemas.js';
import { listPackages, softDelete, toPackageDoc } from '../services/packages.js';
import { bookingAnalytics } from '../services/analytics.js';
import { notify } from '../services/notify.js';
import { fail, idParam, validate } from '../utils/http.js';

const router = Router();
router.use(requireAuth, requireRole('manager'));

// each status may only move to the listed ones
const NEXT = {
  pending: ['confirmed', 'rejected'],
  confirmed: ['preparation'],
  preparation: ['in_progress'],
  in_progress: ['completed'],
};

const owned = (req) => ({ _id: idParam(req.params.id), managerId: req.user.id });

router.get('/overview', async (req, res) => {
  const stats = await bookingAnalytics({ managerId: req.user.id });
  const totalPackages = await (await col('packages'))
    .countDocuments({ managerId: req.user.id, deleted: { $ne: true } });
  res.json({ ...stats, totalPackages });
});

router.get('/packages', async (req, res) => {
  res.json(await listPackages({ managerId: req.user.id, deleted: { $ne: true } }, req.query, 12));
});

router.post('/packages', async (req, res) => {
  const doc = await toPackageDoc(validate(packageInput, req.body));
  const { insertedId } = await (await col('packages')).insertOne({
    ...doc, managerId: req.user.id, isVisible: true, featured: false, createdAt: new Date(),
  });
  res.status(201).json({ _id: insertedId });
});

router.put('/packages/:id', async (req, res) => {
  const doc = await toPackageDoc(validate(packageInput, req.body));
  const result = await (await col('packages'))
    .updateOne({ ...owned(req), deleted: { $ne: true } }, { $set: doc });
  if (!result.matchedCount) fail(404, 'Package not found');
  res.json({ ok: true });
});

router.delete('/packages/:id', async (req, res) => {
  await softDelete(owned(req));
  res.json({ ok: true });
});

router.get('/bookings', async (req, res) => {
  res.json(await (await col('bookings'))
    .find({ managerId: req.user.id }).sort({ createdAt: -1 }).toArray());
});

router.get('/bookings/:id', async (req, res) => {
  const booking = await (await col('bookings')).findOne(owned(req));
  if (!booking) fail(404, 'Booking not found');
  const payments = await (await col('payments')).find({ bookingId: req.params.id }).toArray();
  res.json({ ...booking, payments });
});

router.patch('/bookings/:id/status', async (req, res) => {
  const status = String(req.body?.status);
  const bookings = await col('bookings');
  const booking = await bookings.findOne(owned(req));
  if (!booking) fail(404, 'Booking not found');
  if (!NEXT[booking.status]?.includes(status)) {
    fail(400, `Cannot change ${booking.status} to ${status}`);
  }
  const result = await bookings.updateOne(
    { _id: booking._id, status: booking.status },
    { $set: { status }, $push: { history: { status, at: new Date() } } },
  );
  if (!result.modifiedCount) fail(409, 'Booking changed, please refresh');

  const messages = {
    confirmed: ['Booking accepted', 'is confirmed. No payment is needed until the event is done.'],
    rejected: ['Booking rejected', 'could not be accepted.'],
    completed: ['Payment is now open', 'is completed. You can pay the full amount now.'],
  };
  const [title, tail] = messages[status] || ['Event update', `is now: ${status.replace('_', ' ')}.`];
  await notify(booking.customerId, title, `Your ${booking.package.name} booking ${tail}`,
    `/dashboard/customer/bookings/${booking._id}`);
  res.json({ ok: true });
});

router.get('/payments', async (req, res) => {
  const [payments, awaiting, stats] = await Promise.all([
    (await col('payments')).find({ managerId: req.user.id }).sort({ createdAt: -1 }).toArray(),
    (await col('bookings')).find({
      managerId: req.user.id, status: 'completed', paymentStatus: { $ne: 'paid' },
    }).toArray(),
    bookingAnalytics({ managerId: req.user.id }),
  ]);
  res.json({ payments, awaiting, stats });
});

router.get('/business', async (req, res) => {
  res.json(await (await col('businesses')).findOne({ managerId: req.user.id }) || {});
});

router.put('/business', async (req, res) => {
  const data = validate(businessInput, req.body);
  await (await col('businesses')).updateOne(
    { managerId: req.user.id }, { $set: data }, { upsert: true },
  );
  res.json({ ok: true });
});

export default router;
