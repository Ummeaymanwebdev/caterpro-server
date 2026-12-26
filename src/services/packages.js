import { col, oid } from '../config/db.js';
import { escapeRegex, fail, paging } from '../utils/http.js';

export const PUBLIC_FILTER = { deleted: { $ne: true }, isVisible: true, isAvailable: true };

// only packages of active catering managers are public
export async function publicFilter() {
  const managers = await (await col('user'))
    .find({ role: 'manager', status: { $ne: 'inactive' } }, { projection: { _id: 1 } }).toArray();
  return { ...PUBLIC_FILTER, managerId: { $in: managers.map((m) => String(m._id)) } };
}

const SORTS = {
  price_asc: { pricePerPerson: 1, _id: 1 },
  price_desc: { pricePerPerson: -1, _id: 1 },
  newest: { createdAt: -1, _id: 1 },
};

// search, filter, sort and paginate inside MongoDB
export async function listPackages(base, query, size = 9) {
  const filter = { ...base };
  if (query.search) filter.name = { $regex: escapeRegex(query.search), $options: 'i' };
  if (query.category) filter.categoryId = String(query.category);
  const min = Number(query.minPrice);
  const max = Number(query.maxPrice);
  if (min > 0 || max > 0) {
    filter.pricePerPerson = {
      ...(min > 0 && { $gte: min }),
      ...(max > 0 && { $lte: max }),
    };
  }
  const { page, limit, skip } = paging(query, size);
  const packages = await col('packages');
  const [items, total] = await Promise.all([
    packages.find(filter).sort(SORTS[query.sort] || SORTS.newest).skip(skip).limit(limit).toArray(),
    packages.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.max(1, Math.ceil(total / limit)) };
}

export async function toPackageDoc(data) {
  const category = await (await col('categories')).findOne({ _id: oid(data.categoryId) });
  if (!category) fail(400, 'Choose a valid category');
  return { ...data, categoryName: category.name, updatedAt: new Date() };
}

// soft delete keeps historical bookings intact
export async function softDelete(filter) {
  const result = await (await col('packages')).updateOne(
    { ...filter, deleted: { $ne: true } },
    { $set: { deleted: true, isAvailable: false, updatedAt: new Date() } },
  );
  if (!result.matchedCount) fail(404, 'Package not found');
}
