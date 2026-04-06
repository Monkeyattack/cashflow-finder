import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { testConnections } from './database';
import { seedDatabase } from './database/seed';
import { countyRoutes } from './routes/counties';
import { listingRoutes } from './routes/listings';
import { auctionRoutes } from './routes/auctions';
import { pipelineRoutes } from './routes/pipeline';

const app = express();
const PORT = process.env.PORT || 3000;

// Security middleware
app.use(helmet());
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3001',
  credentials: true,
}));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many requests, please try again later.',
    },
  },
});
app.use('/api', limiter);

// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Health check
app.get('/api/health', async (_req, res) => {
  const dbConnected = await testConnections();
  res.json({
    success: true,
    data: {
      status: dbConnected ? 'healthy' : 'degraded',
      service: 'taxintel-backend',
      timestamp: new Date().toISOString(),
      database: dbConnected ? 'connected' : 'disconnected',
      version: process.env.npm_package_version || '1.0.0',
      counties: ['dallas', 'collin'],
    },
  });
});

// API Routes
app.use('/api/counties', countyRoutes);
app.use('/api/listings', listingRoutes);
app.use('/api/auctions', auctionRoutes);
app.use('/api/pipeline', pipelineRoutes);

// 404 handler
app.use('/api/*', (_req, res) => {
  res.status(404).json({
    success: false,
    error: { code: 'NOT_FOUND', message: 'API endpoint not found' },
  });
});

// Global error handler
app.use((error: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Server error:', error);
  const isDev = process.env.NODE_ENV === 'development';
  res.status(error.status || 500).json({
    success: false,
    error: {
      code: error.code || 'INTERNAL_SERVER_ERROR',
      message: error.message || 'An unexpected error occurred',
      ...(isDev && { stack: error.stack }),
    },
  });
});

// Start server
app.listen(PORT, async () => {
  console.log(`TaxIntel API server running on port ${PORT}`);

  const dbConnected = await testConnections();
  if (!dbConnected) {
    console.error('Database connection failed - some features may not work');
    return;
  }

  // Seed county data on startup
  if (process.env.AUTO_SEED !== 'false') {
    try {
      await seedDatabase();
    } catch (error) {
      console.error('Seed failed (tables may not exist yet - run schema.sql first):', error);
    }
  }
});

export default app;
