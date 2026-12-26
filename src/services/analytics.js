import { col } from '../config/db.js';

export async function bookingAnalytics(match = {}) {
  const [facet] = await (await col('bookings')).aggregate([
    { $match: match },
    {
      $facet: {
        total: [{ $count: 'n' }],
        status: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
        popular: [
          { $match: { status: { $nin: ['rejected', 'cancelled'] } } },
          { $group: { _id: '$packageId', name: { $first: '$package.name' }, count: { $sum: 1 } } },
          { $sort: { count: -1 } },
          { $limit: 5 },
        ],
        awaiting: [
          { $match: { status: 'completed', paymentStatus: { $ne: 'paid' } } },
          { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: '$totalAmount' } } },
        ],
      },
    },
  ]).toArray();

  const [money] = await (await col('payments')).aggregate([
    { $match: { ...match, status: 'paid' } },
    {
      $facet: {
        total: [{ $group: { _id: null, amount: { $sum: '$amount' }, count: { $sum: 1 } } }],
        monthly: [
          {
            $group: {
              _id: { $dateToString: { format: '%Y-%m', date: '$paidAt', timezone: 'Asia/Dhaka' } },
              revenue: { $sum: '$amount' },
            },
          },
          { $sort: { _id: -1 } },
          { $limit: 12 },
          { $sort: { _id: 1 } },
        ],
      },
    },
  ]).toArray();

  const status = Object.fromEntries(facet.status.map((s) => [s._id, s.count]));
  return {
    totalBookings: facet.total[0]?.n || 0,
    pending: status.pending || 0,
    confirmed: (status.confirmed || 0) + (status.preparation || 0) + (status.in_progress || 0),
    completed: status.completed || 0,
    statusDistribution: facet.status.map((s) => ({ status: s._id, count: s.count })),
    popularPackages: facet.popular.map((p) => ({ name: p.name, count: p.count })),
    awaitingCount: facet.awaiting[0]?.count || 0,
    awaitingAmount: facet.awaiting[0]?.amount || 0,
    revenue: money.total[0]?.amount || 0,
    transactions: money.total[0]?.count || 0,
    monthlyRevenue: money.monthly.map((m) => ({ month: m._id, revenue: m.revenue })),
  };
}

export async function bookingsPerManager() {
  return (await col('bookings')).aggregate([
    { $group: { _id: '$managerId', count: { $sum: 1 } } },
    { $lookup: {
      from: 'user',
      let: { id: '$_id' },
      pipeline: [{ $match: { $expr: { $eq: [{ $toString: '$_id' }, '$$id'] } } }],
      as: 'manager',
    } },
    { $project: { _id: 0, count: 1, name: { $first: '$manager.name' } } },
    { $sort: { count: -1 } },
  ]).toArray();
}
