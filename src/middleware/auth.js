import { createRemoteJWKSet, jwtVerify } from 'jose';
import { env } from '../config/env.js';
import { col, oid } from '../config/db.js';
import { fail } from '../utils/http.js';

const jwks = createRemoteJWKSet(new URL(`${env.clientUrl}/api/auth/jwks`));

export async function requireAuth(req, res, next) {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  if (!token) fail(401, 'Please log in to continue');

  let payload;
  try {
    ({ payload } = await jwtVerify(token, jwks, {
      issuer: env.clientUrl,
      audience: env.clientUrl,
    }));
  } catch {
    fail(401, 'Your session has expired. Please log in again');
  }

  // role and status come from the database, never from the request
  const user = await (await col('user')).findOne({ _id: oid(payload.sub) });
  if (!user) fail(401, 'Account not found');
  if (user.status === 'inactive') fail(403, 'Your account has been deactivated');

  req.user = {
    id: String(user._id),
    name: user.name,
    email: user.email,
    phone: user.phone || '',
    role: user.role || 'customer',
  };
  next();
}

export const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) fail(403, 'You do not have permission for this action');
  next();
};
