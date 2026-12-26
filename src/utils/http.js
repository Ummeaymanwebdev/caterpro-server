import { oid } from '../config/db.js';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const fail = (status, message) => {
  throw new HttpError(status, message);
};

export const idParam = (value) => oid(value) ?? fail(404, 'Record not found');

export const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const paging = (query, size = 10) => {
  const page = Math.max(1, parseInt(query.page) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(query.limit) || size));
  return { page, limit, skip: (page - 1) * limit };
};

export const validate = (schema, data) => {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  return fail(400, `${issue.path.join('.') || 'input'}: ${issue.message}`);
};
