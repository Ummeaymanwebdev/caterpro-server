import { col } from '../config/db.js';

export async function notify(userId, title, message, link = '') {
  await (await col('notifications')).insertOne({
    userId, title, message, link, read: false, createdAt: new Date(),
  });
}
