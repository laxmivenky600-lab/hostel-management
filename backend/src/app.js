import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import healthRouter from './routes/health.js';
import authRouter from './routes/auth.js';
import dashboardRouter from './routes/dashboard.js';
import studentsRouter from './routes/students.js';
import feesRouter from './routes/fees.js';
import paymentsRouter from './routes/payments.js';
import excelRouter from './routes/excel.js';
import reportsRouter from './routes/reports.js';
import remindersRouter from './routes/reminders.js';
import voiceRemindersRouter from './routes/voiceReminders.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.frontendUrl,
      credentials: true
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

  app.use('/api/health', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/students', studentsRouter);
  app.use('/api/fees', feesRouter);
  app.use('/api/payments', paymentsRouter);
  app.use('/api/excel', excelRouter);
  app.use('/api/reports', reportsRouter);
  app.use('/api/reminders', remindersRouter);
  app.use('/api/voice-reminders', voiceRemindersRouter);

  const frontendDist = path.resolve(__dirname, '../../frontend/dist');
  if (env.nodeEnv === 'production' && fs.existsSync(path.join(frontendDist, 'index.html'))) {
    app.use(express.static(frontendDist));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(frontendDist, 'index.html'));
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
