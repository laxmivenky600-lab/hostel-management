import { createApp } from './app.js';
import { env } from './config/env.js';
import { testConnection } from './config/db.js';
import { startScheduledJobs } from './jobs/scheduler.js';

const app = createApp();

async function startServer() {
  try {
    await testConnection();
    console.log('MySQL connection verified.');
  } catch (error) {
    console.warn('Warning: Could not connect to MySQL on startup:', error.message);
  }

  startScheduledJobs();

  app.listen(env.port, () => {
    console.log(`Hostel Management API running on http://localhost:${env.port}`);
  });
}

startServer();
