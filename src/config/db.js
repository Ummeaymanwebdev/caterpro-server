import { MongoClient, ObjectId } from 'mongodb';
import { env } from './env.js';

let ready;

async function connect() {
  if (!env.mongoUri) throw new Error('MONGODB_URI is not set');
  const client = new MongoClient(env.mongoUri);
  await client.connect();
  const db = client.db(env.dbName);
  await Promise.all([
    db.collection('packages').createIndex({ managerId: 1 }),
    db.collection('packages').createIndex({ pricePerPerson: 1 }),
    db.collection('bookings').createIndex({ customerId: 1 }),
    db.collection('bookings').createIndex({ managerId: 1 }),
    db.collection('payments').createIndex({ tranId: 1 }, { unique: true }),
    // at most one successful payment per booking
    db.collection('payments').createIndex(
      { bookingId: 1 },
      { unique: true, partialFilterExpression: { status: 'paid' } },
    ),
    db.collection('reviews').createIndex({ bookingId: 1 }, { unique: true }),
  ]);
  return db;
}

// cached so serverless invocations reuse one connection
export function getDb() {
  ready ??= connect().catch((err) => {
    ready = undefined;
    throw err;
  });
  return ready;
}

export const col = async (name) => (await getDb()).collection(name);
export const oid = (id) => (ObjectId.isValid(id) ? new ObjectId(id) : null);
