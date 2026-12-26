import { Router } from 'express';
import { col, oid } from '../config/db.js';
import { requireAuth } from '../middleware/auth.js';
import { partnerInput } from '../schemas.js';
import { fail, validate } from '../utils/http.js';

const router = Router();

router.get('/notifications', requireAuth, async (req, res) => {
  res.json(await (await col('notifications'))
    .find({ userId: req.user.id }).sort({ createdAt: -1 }).limit(20).toArray());
});

router.patch('/notifications/read', requireAuth, async (req, res) => {
  await (await col('notifications')).updateMany({ userId: req.user.id }, { $set: { read: true } });
  res.json({ ok: true });
});

router.post('/partner-requests', requireAuth, async (req, res) => {
  if (req.user.role !== 'customer') fail(400, 'Only customers can apply to become a partner');
  const data = validate(partnerInput, req.body);
  const requests = await col('partnerRequests');
  if (await requests.findOne({ userId: req.user.id, status: 'pending' })) {
    fail(409, 'Your application is already under review');
  }
  await requests.insertOne({
    ...data, userId: req.user.id, name: req.user.name, email: req.user.email,
    status: 'pending', createdAt: new Date(),
  });
  res.status(201).json({ ok: true });
});

export default router;
