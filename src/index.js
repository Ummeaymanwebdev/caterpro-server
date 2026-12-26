import express from 'express';
import cors from 'cors';
import { env } from './config/env.js';
import publicRoutes from './routes/public.js';
import accountRoutes from './routes/account.js';
import customerRoutes from './routes/customer.js';
import managerRoutes from './routes/manager.js';
import adminRoutes from './routes/admin.js';
import paymentRoutes from './routes/payments.js';
import assistantRoutes from './routes/assistant.js';

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
// unknown origins simply get no CORS header (gateway form posts still work)
app.use(cors({ origin: env.clientUrl }));
app.use(express.json({ limit: '200kb' }));
app.use(express.urlencoded({ extended: false }));

app.get('/', (req, res) => res.json({ name: 'CaterPro API', status: 'ok' }));
app.use('/api', publicRoutes);
app.use('/api/account', accountRoutes);
app.use('/api/customer', customerRoutes);
app.use('/api/manager', managerRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/assistant', assistantRoutes);

app.use((req, res) => res.status(404).json({ message: 'Route not found' }));
app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({
    message: status === 500 ? 'Something went wrong on our side' : err.message,
  });
});

if (!process.env.VERCEL) {
  app.listen(env.port, () => console.log(`CaterPro API on port ${env.port}`));
}

export default app;
