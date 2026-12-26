import { Router } from 'express';
import { col } from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { bookingInput, reviewInput } from '../schemas.js';
import { publicFilter } from '../services/packages.js';
import { bookingAnalytics } from '../services/analytics.js';
import { notify } from '../services/notify.js';
import { fail, idParam, validate } from '../utils/http.js';

const router = Router();
router.use(requireAuth, requireRole('customer'));

const mine = async (req) => {
  const booking = await (await col('bookings'))
    .findOne({ _id: idParam(req.params.id), customerId: req.user.id });
  return booking ?? fail(404, 'Booking not found');
};

router.get('/overview', async (req, res) => {
  const stats = await bookingAnalytics({ customerId: req.user.id });
  const recent = await (await col('bookings'))
    .find({ customerId: req.user.id }).sort({ createdAt: -1 }).limit(5).toArray();
  res.json({ ...stats, totalPaid: stats.revenue, recent });
});

router.post('/bookings', async (req, res) => {
  const data = validate(bookingInput, req.body);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
  if (data.eventDate <= today) fail(400, 'Event date must be in the future');

  const pack = await (await col('packages')).findOne({ _id: idParam(data.packageId), ...await publicFilter() });
  if (!pack) fail(404, 'This package is no longer available');
  if (data.guests < pack.minGuests) fail(400, `Minimum ${pack.minGuests} guests required`);

  const booking = {
    ...data,
    customerId: req.user.id,
    customerName: req.user.name,
    customerEmail: req.user.email,
    managerId: pack.managerId,
    // snapshot: later package edits do not change this booking
    package: {
      name: pack.name, image: pack.images[0], categoryName: pack.categoryName,
      pricePerPerson: pack.pricePerPerson, menu: pack.menu,
    },
    // calculated on the server; any amount sent by the client is ignored
    totalAmount: pack.pricePerPerson * data.guests,
    status: 'pending',
    paymentStatus: 'unpaid',
    history: [{ status: 'pending', at: new Date() }],
    createdAt: new Date(),
  };
  const { insertedId } = await (await col('bookings')).insertOne(booking);
  await notify(pack.managerId, 'New booking request',
    `${req.user.name} requested ${pack.name} on ${data.eventDate}`,
    `/dashboard/manager/bookings/${insertedId}`);
  res.status(201).json({ ...booking, _id: insertedId });
});

router.get('/bookings', async (req, res) => {
  res.json(await (await col('bookings'))
    .find({ customerId: req.user.id }).sort({ createdAt: -1 }).toArray());
});

router.get('/bookings/:id', async (req, res) => {
  const booking = await mine(req);
  const [payments, review] = await Promise.all([
    (await col('payments')).find({ bookingId: req.params.id }).sort({ createdAt: -1 }).toArray(),
    (await col('reviews')).findOne({ bookingId: req.params.id }),
  ]);
  res.json({ ...booking, payments, review });
});

router.patch('/bookings/:id/cancel', async (req, res) => {
  const result = await (await col('bookings')).updateOne(
    { _id: idParam(req.params.id), customerId: req.user.id, status: 'pending' },
    { $set: { status: 'cancelled' }, $push: { history: { status: 'cancelled', at: new Date() } } },
  );
  if (!result.matchedCount) fail(400, 'Only pending requests can be cancelled');
  res.json({ ok: true });
});

router.post('/bookings/:id/report', async (req, res) => {
  const message = String(req.body?.message || '').trim();
  if (message.length < 10 || message.length > 600) fail(400, 'Describe the issue in 10 to 600 characters');
  const booking = await mine(req);
  await (await col('bookings')).updateOne(
    { _id: booking._id },
    { $set: { issue: { message, resolved: false, at: new Date() } } },
  );
  res.json({ ok: true });
});

router.get('/payments', async (req, res) => {
  res.json(await (await col('payments'))
    .find({ customerId: req.user.id }).sort({ createdAt: -1 }).toArray());
});

router.post('/reviews', async (req, res) => {
  const data = validate(reviewInput, req.body);
  const booking = await (await col('bookings')).findOne({
    _id: idParam(data.bookingId), customerId: req.user.id, status: 'completed',
  });
  if (!booking) fail(400, 'You can review only your completed events');
  try {
    await (await col('reviews')).insertOne({
      ...data, packageId: booking.packageId, packageName: booking.package.name,
      customerId: req.user.id, customerName: req.user.name, createdAt: new Date(),
    });
  } catch (err) {
    if (err.code === 11000) fail(409, 'You have already reviewed this event');
    throw err;
  }
  res.status(201).json({ ok: true });
});

export default router;
