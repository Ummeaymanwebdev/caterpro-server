const trim = (url) => url?.replace(/\/+$/, '');

export const env = {
  port: process.env.PORT || 5000,
  mongoUri: process.env.MONGODB_URI,
  dbName: process.env.DB_NAME || 'caterpro',
  clientUrl: trim(process.env.CLIENT_URL) || 'http://localhost:3000',
  serverUrl: trim(process.env.SERVER_URL) || 'http://localhost:5000',
  ssl: {
    id: process.env.SSL_STORE_ID,
    password: process.env.SSL_STORE_PASSWORD,
    base: process.env.SSL_IS_LIVE === 'true'
      ? 'https://securepay.sslcommerz.com'
      : 'https://sandbox.sslcommerz.com',
  },
  gemini: {
    key: process.env.GEMINI_API_KEY,
    model: process.env.GEMINI_MODEL || 'gemini-flash-latest',
  },
};
