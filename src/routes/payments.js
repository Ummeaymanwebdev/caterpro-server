import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { col, oid } from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { notify } from '../services/notify.js';
import { fail, idParam } from '../utils/http.js';

const router = Router();

router.post('/init/:id', requireAuth, requireRole('customer'), async (req, res) => {
  const bookings = await col('bookings');
  const booking = await bookings.findOne({ _id: idParam(req.params.id), customerId: req.user.id });
  if (!booking) fail(404, 'Booking not found');
  if (booking.status !== 'completed') fail(400, 'Payment opens after the event is completed');
  if (booking.paymentStatus === 'paid') fail(409, 'This booking is already paid');
  if (booking.paymentStatus === 'refunded') fail(409, 'This booking was refunded');
  if (!env.ssl.id || !env.ssl.password) fail(503, 'Payment gateway is not configured');

  const tranId = `CP-${Date.now()}-${randomUUID().slice(0, 8)}`;
  const callback = (name) => `${env.serverUrl}/api/payments/${name}`;
  const form = new URLSearchParams({
    store_id: env.ssl.id,
    store_passwd: env.ssl.password,
    total_amount: String(booking.totalAmount),
    currency: 'BDT',
    tran_id: tranId,
    success_url: callback('success'),
    fail_url: callback('fail'),
    cancel_url: callback('cancel'),
    ipn_url: callback('ipn'),
    product_name: booking.package.name,
    product_category: 'Catering',
    product_profile: 'non-physical-goods',
    shipping_method: 'NO',
    cus_name: req.user.name,
    cus_email: req.user.email,
    cus_phone: booking.phone,
    cus_add1: booking.location,
    cus_city: 'Dhaka',
    cus_country: 'Bangladesh',
  });
  const reply = await fetch(`${env.ssl.base}/gwprocess/v4/api.php`, {
    method: 'POST', body: form, signal: AbortSignal.timeout(15000),
  }).then((r) => r.json());
  if (reply.status !== 'SUCCESS' || !reply.GatewayPageURL) {
    fail(502, reply.failedreason || 'Could not start the payment');
  }

  await (await col('payments')).insertOne({
    tranId,
    bookingId: req.params.id,
    customerId: booking.customerId,
    customerName: booking.customerName,
    managerId: booking.managerId,
    packageName: booking.package.name,
    amount: booking.totalAmount,
    method: 'SSLCommerz',
    status: 'pending',
    createdAt: new Date(),
  });
  await bookings.updateOne(
    { _id: booking._id, paymentStatus: { $ne: 'paid' } },
    { $set: { paymentStatus: 'pending' } },
  );
  res.json({ url: reply.GatewayPageURL });
});

// ask SSLCommerz directly; never trust the posted status
async function verify(body) {
  const { tran_id: tranId, val_id: valId } = body || {};
  if (typeof tranId !== 'string' || typeof valId !== 'string') return false;

  const payments = await col('payments');
  const payment = await payments.findOne({ tranId });
  if (!payment) return false;
  if (payment.status === 'paid') return true;

  const query = new URLSearchParams({
    val_id: valId, store_id: env.ssl.id, store_passwd: env.ssl.password, format: 'json',
  });
  const data = await fetch(`${env.ssl.base}/validator/api/validationserverAPI.php?${query}`, {
    signal: AbortSignal.timeout(15000),
  }).then((r) => r.json());

  const valid = ['VALID', 'VALIDATED'].includes(data.status)
    && data.tran_id === tranId
    && data.currency_type === 'BDT'
    && Math.abs(Number(data.currency_amount) - payment.amount) < 0.01;
  if (!valid) return false;

  try {
    const result = await payments.updateOne(
      { _id: payment._id, status: { $in: ['pending', 'failed'] } },
      { $set: { status: 'paid', paidAt: new Date(), valId, method: data.card_type || 'SSLCommerz', bankTranId: data.bank_tran_id } },
    );
    if (!result.modifiedCount) return true;
  } catch (err) {
    if (err.code !== 11000) throw err;
    // booking already paid by another transaction: flag this one for refund
    await payments.updateOne({ _id: payment._id }, { $set: { needsRefund: true, valId } });
    return true;
  }

  await (await col('bookings'))
    .updateOne({ _id: oid(payment.bookingId) }, { $set: { paymentStatus: 'paid' } });
  const link = `/dashboard/customer/bookings/${payment.bookingId}`;
  await notify(payment.customerId, 'Payment successful', `৳${payment.amount} received. Thank you!`, link);
  await notify(payment.managerId, 'Payment received', `${payment.customerName} paid ৳${payment.amount}`);
  return true;
}

async function markFailed(tranId) {
  if (typeof tranId !== 'string') return;
  const payments = await col('payments');
  const payment = await payments.findOne({ tranId, status: 'pending' });
  if (!payment) return;
  await payments.updateOne({ _id: payment._id }, { $set: { status: 'failed' } });
  await (await col('bookings')).updateOne(
    { _id: oid(payment.bookingId), paymentStatus: 'pending' },
    { $set: { paymentStatus: 'failed' } },
  );
}

const back = (res, status, tranId = '') => res.redirect(
  303, `${env.clientUrl}/payment/result?status=${status}&tran=${encodeURIComponent(tranId)}`,
);

router.post('/success', async (req, res) => {
  const ok = await verify(req.body);
  back(res, ok ? 'success' : 'unverified', req.body?.tran_id);
});
router.post('/fail', async (req, res) => {
  await markFailed(req.body?.tran_id);
  back(res, 'fail', req.body?.tran_id);
});
router.post('/cancel', async (req, res) => {
  await markFailed(req.body?.tran_id);
  back(res, 'cancel', req.body?.tran_id);
});
router.post('/ipn', async (req, res) => {
  res.json({ verified: await verify(req.body) });
});

export default router;
