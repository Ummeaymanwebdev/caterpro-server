import { Router } from 'express';
import { col, oid } from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { categoryInput, packageInput } from '../schemas.js';
import { listPackages, softDelete, toPackageDoc } from '../services/packages.js';
import { bookingAnalytics, bookingsPerManager } from '../services/analytics.js';
import { notify } from '../services/notify.js';
import { escapeRegex, fail, idParam, paging, validate } from '../utils/http.js';

const router = Router();
router.use(requireAuth, requireRole('admin'));

const PUBLIC_USER = { name: 1, email: 1, role: 1, status: 1, phone: 1, image: 1, createdAt: 1 };

router.get('/overview', async (req, res) => {
  const users = await col('user');
  const [customers, managers, packages, stats, perManager] = await Promise.all([
    users.countDocuments({ role: 'customer' }),
    users.countDocuments({ role: 'manager' }),
    (await col('packages')).countDocuments({ deleted: { $ne: true } }),
    bookingAnalytics(),
    bookingsPerManager(),
  ]);
  res.json({ ...stats, customers, managers, packages, perManager });
});

router.get('/users', async (req, res) => {
  const filter = { role: ['manager', 'admin'].includes(req.query.role) ? req.query.role : 'customer' };
  if (req.query.search) {
    const rx = { $regex: escapeRegex(req.query.search), $options: 'i' };
    filter.$or = [{ name: rx }, { email: rx }];
  }
  const { page, limit, skip } = paging(req.query);
  const users = await col('user');
  const [items, total] = await Promise.all([
    users.find(filter, { projection: PUBLIC_USER }).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
    users.countDocuments(filter),
  ]);
  res.json({ items, total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

router.get('/users/:id', async (req, res) => {
  const user = await (await col('user'))
    .findOne({ _id: idParam(req.params.id) }, { projection: PUBLIC_USER });
  if (!user) fail(404, 'User not found');
  const key = user.role === 'manager' ? 'managerId' : 'customerId';
  const [packages, bookings, business] = await Promise.all([
    (await col('packages')).find({ managerId: req.params.id, deleted: { $ne: true } }).toArray(),
    (await col('bookings')).find({ [key]: req.params.id }).sort({ createdAt: -1 }).toArray(),
    (await col('businesses')).findOne({ managerId: req.params.id }),
  ]);
  res.json({ user, packages, bookings, business });
});

router.patch('/users/:id', async (req, res) => {
  if (req.params.id === req.user.id) fail(400, 'You cannot change your own role or status');
  const { role, status } = req.body || {};
  const set = {};
  if (['customer', 'manager', 'admin'].includes(role)) set.role = role;
  if (['active', 'inactive'].includes(status)) set.status = status;
  if (!Object.keys(set).length) fail(400, 'Nothing to update');
  const result = await (await col('user')).updateOne({ _id: idParam(req.params.id) }, { $set: set });
  if (!result.matchedCount) fail(404, 'User not found');
  res.json({ ok: true });
});

// authorize an already registered user as catering manager
router.post('/managers', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const result = await (await col('user')).updateOne(
    { email, role: 'customer' }, { $set: { role: 'manager', status: 'active' } },
  );
  if (!result.matchedCount) fail(404, 'No customer account found with this email');
  await (await col('partnerRequests')).updateMany({ email }, { $set: { status: 'approved' } });
  res.json({ ok: true });
});

router.get('/partner-requests', async (req, res) => {
  res.json(await (await col('partnerRequests')).find({ status: 'pending' }).toArray());
});

router.patch('/partner-requests/:id', async (req, res) => {
  const status = req.body?.status === 'approved' ? 'approved' : 'rejected';
  const requests = await col('partnerRequests');
  const request = await requests.findOne({ _id: idParam(req.params.id), status: 'pending' });
  if (!request) fail(404, 'Request not found');
  if (status === 'approved') {
    await (await col('user')).updateOne({ _id: oid(request.userId) }, { $set: { role: 'manager' } });
    await (await col('businesses')).updateOne(
      { managerId: request.userId },
      { $set: { businessName: request.businessName, contact: request.contact } },
      { upsert: true },
    );
  }
  await requests.updateOne({ _id: request._id }, { $set: { status } });
  await notify(request.userId, 'Partner application', `Your application was ${status}.`);
  res.json({ ok: true });
});

router.get('/packages', async (req, res) => {
  res.json(await listPackages({ deleted: { $ne: true } }, req.query, 12));
});

router.put('/packages/:id', async (req, res) => {
  const doc = await toPackageDoc(validate(packageInput, req.body));
  const result = await (await col('packages'))
    .updateOne({ _id: idParam(req.params.id), deleted: { $ne: true } }, { $set: doc });
  if (!result.matchedCount) fail(404, 'Package not found');
  res.json({ ok: true });
});

router.patch('/packages/:id', async (req, res) => {
  const set = {};
  for (const key of ['isVisible', 'featured']) {
    if (typeof req.body?.[key] === 'boolean') set[key] = req.body[key];
  }
  if (!Object.keys(set).length) fail(400, 'Nothing to update');
  await (await col('packages')).updateOne({ _id: idParam(req.params.id) }, { $set: set });
  res.json({ ok: true });
});

router.delete('/packages/:id', async (req, res) => {
  await softDelete({ _id: idParam(req.params.id) });
  res.json({ ok: true });
});

router.post('/categories', async (req, res) => {
  const data = validate(categoryInput, req.body);
  await (await col('categories')).insertOne(data);
  res.status(201).json({ ok: true });
});

router.put('/categories/:id', async (req, res) => {
  const data = validate(categoryInput, req.body);
  const result = await (await col('categories'))
    .updateOne({ _id: idParam(req.params.id) }, { $set: data });
  if (!result.matchedCount) fail(404, 'Category not found');
  await (await col('packages'))
    .updateMany({ categoryId: req.params.id }, { $set: { categoryName: data.name } });
  res.json({ ok: true });
});

router.delete('/categories/:id', async (req, res) => {
  const used = await (await col('packages'))
    .countDocuments({ categoryId: req.params.id, deleted: { $ne: true } });
  if (used) fail(409, `${used} package(s) still use this category`);
  await (await col('categories')).deleteOne({ _id: idParam(req.params.id) });
  res.json({ ok: true });
});

router.get('/bookings', async (req, res) => {
  const { search, managerId, eventDate, paymentStatus, status } = req.query;
  const filter = {};
  if (search) filter.customerName = { $regex: escapeRegex(search), $options: 'i' };
  for (const [key, value] of Object.entries({ managerId, eventDate, paymentStatus, status })) {
    if (value) filter[key] = String(value);
  }
  res.json(await (await col('bookings')).find(filter).sort({ createdAt: -1 }).limit(200).toArray());
});

router.get('/bookings/:id', async (req, res) => {
  const booking = await (await col('bookings')).findOne({ _id: idParam(req.params.id) });
  if (!booking) fail(404, 'Booking not found');
  const payments = await (await col('payments')).find({ bookingId: req.params.id }).toArray();
  res.json({ ...booking, payments });
});

router.patch('/bookings/:id', async (req, res) => {
  const bookings = await col('bookings');
  const booking = await bookings.findOne({ _id: idParam(req.params.id) });
  if (!booking) fail(404, 'Booking not found');
  if (req.body?.action === 'resolve' && booking.issue) {
    await bookings.updateOne({ _id: booking._id }, { $set: { 'issue.resolved': true } });
  } else if (req.body?.action === 'cancel') {
    if (booking.paymentStatus === 'paid') fail(400, 'A paid booking cannot be cancelled');
    await bookings.updateOne(
      { _id: booking._id },
      { $set: { status: 'cancelled' }, $push: { history: { status: 'cancelled', at: new Date() } } },
    );
    await notify(booking.customerId, 'Booking cancelled', 'An administrator cancelled your booking.');
  } else fail(400, 'Unknown action');
  res.json({ ok: true });
});

router.get('/transactions', async (req, res) => {
  const filter = req.query.status ? { status: String(req.query.status) } : {};
  const [items, awaiting, stats] = await Promise.all([
    (await col('payments')).find(filter).sort({ createdAt: -1 }).limit(200).toArray(),
    (await col('bookings')).find({ status: 'completed', paymentStatus: { $ne: 'paid' } }).toArray(),
    bookingAnalytics(),
  ]);
  res.json({ items, awaiting, stats });
});

// records a refund that was issued from the SSLCommerz merchant panel
router.patch('/transactions/:id/refund', async (req, res) => {
  const payments = await col('payments');
  const payment = await payments.findOne({ _id: idParam(req.params.id) });
  if (!payment || !(payment.status === 'paid' || payment.needsRefund)) {
    fail(400, 'This transaction cannot be refunded');
  }
  await payments.updateOne(
    { _id: payment._id },
    { $set: { status: 'refunded', needsRefund: false, refundedAt: new Date() } },
  );
  if (payment.status === 'paid') {
    await (await col('bookings'))
      .updateOne({ _id: oid(payment.bookingId) }, { $set: { paymentStatus: 'refunded' } });
  }
  res.json({ ok: true });
});

export default router;
