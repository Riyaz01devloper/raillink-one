const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const mongoose = require('mongoose');

const { connectDB, disconnectDB } = require('./config/db');
const { AppError, notFoundHandler, errorHandler } = require('./middlewares/errorHandler');

const authRoutes = require('./routes/authRoutes');
const tripRoutes = require('./routes/tripRoutes');
const itineraryRoutes = require('./routes/itineraryRoutes');
const validatorRoutes = require('./routes/validatorRoutes');
const adminRoutes = require('./routes/adminRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const { handleWebhook } = require('./controllers/paymentController');

const app = express();

// Trust first reverse proxy (Render / Railway / Vercel / Nginx)
app.set('trust proxy', 1);

app.use(helmet());

const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:3000')
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      const normalized = origin ? origin.replace(/\/+$/, '') : '';
      if (!origin || allowedOrigins.includes(normalized)) {
        return callback(null, true);
      }
      return callback(new AppError(403, `CORS blocked origin: ${origin}`, 'CORS_FORBIDDEN'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders:
      process.env.NODE_ENV === 'test'
        ? ['Content-Type', 'Authorization', 'x-simulate-adapter-failure']
        : ['Content-Type', 'Authorization'],
  })
);

app.use(cookieParser());

// Razorpay webhook MUST receive raw JSON bytes before express.json() parses the body
app.post(
  '/api/v1/payments/webhook',
  express.raw({ type: 'application/json', limit: '100kb' }),
  handleWebhook
);

app.use(express.json({ limit: '100kb' }));

if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

app.get('/api/v1/health', (req, res) => {
  const states = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  res.status(200).json({
    success: true,
    data: {
      status: 'ok',
      database: states[mongoose.connection.readyState] || 'unknown',
      timestamp: new Date().toISOString(),
    },
  });
});

app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/trips', tripRoutes);
app.use('/api/v1/itineraries', itineraryRoutes);
app.use('/api/v1/validator', validatorRoutes);
app.use('/api/v1/admin', adminRoutes);
app.use('/api/v1/payments', paymentRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

if (require.main === module) {
  const port = Number(process.env.PORT) || 5000;
  const required = ['MONGODB_URI', 'JWT_SECRET', 'QR_SECRET'];
  const missing = required.filter((k) => !process.env[k]);
  if (missing.length > 0) {
    console.error(`[Startup Error] Missing env vars: ${missing.join(', ')}`);
    process.exit(1);
  }

  connectDB()
    .then(({ name, supportsTransactions }) => {
      console.log(
        `[DB] Connected to "${name}" | Transactions: ${
          supportsTransactions ? 'replica-set session' : 'compensating rollback (standalone)'
        }`
      );
      const server = app.listen(port, () => {
        console.log(`[Server] RailLink One API running at http://localhost:${port}/api/v1`);
      });

      const shutdown = async () => {
        server.close(async () => {
          await disconnectDB();
          process.exit(0);
        });
      };
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
    })
    .catch((err) => {
      console.error('[Startup Error]', err.message);
      process.exit(1);
    });
}

module.exports = app;
