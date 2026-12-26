import { Router } from 'express';
import { col } from '../config/db.js';
import { listPackages, publicFilter } from '../services/packages.js';
import { fail, idParam, validate } from '../utils/http.js';
import { oid } from '../config/db.js';
import { contactInput } from '../schemas.js';

const router = Router();

router.get('/categories', async (req, res) => {
  res.json(await (await col('categories')).find().sort({ name: 1 }).toArray());
});

router.get('/packages', async (req, res) => {
  res.json(await listPackages(await publicFilter(), req.query));
});

router.get('/packages/featured', async (req, res) => {
  res.json(await (await col('packages'))
    .find(await publicFilter()).sort({ featured: -1, createdAt: -1 }).limit(6).toArray());
});

router.get('/packages/:id', async (req, res) => {
  const item = await (await col('packages')).findOne({ _id: idParam(req.params.id), ...await publicFilter() });
  if (!item) fail(404, 'Package not found');
  const [business, manager, reviews] = await Promise.all([
    (await col('businesses')).findOne({ managerId: item.managerId }),
    (await col('user')).findOne({ _id: oid(item.managerId) }),
    (await col('reviews')).find({ packageId: String(item._id) }).sort({ createdAt: -1 }).limit(10).toArray(),
  ]);
  res.json({ ...item, business, manager: manager && { name: manager.name }, reviews });
});

router.get('/reviews', async (req, res) => {
  res.json(await (await col('reviews')).find().sort({ createdAt: -1 }).limit(6).toArray());
});

router.post('/contact', async (req, res) => {
  const data = validate(contactInput, req.body);
  await (await col('messages')).insertOne({ ...data, createdAt: new Date() });
  res.status(201).json({ ok: true });
});

export default router;
