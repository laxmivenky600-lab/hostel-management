import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const env = {
  port: Number(process.env.PORT || 5000),
  nodeEnv: process.env.NODE_ENV || 'development',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'hostel_management',
    ssl: (process.env.DB_SSL || 'false').toLowerCase() === 'true'
  },
  jwtSecret: process.env.JWT_SECRET || 'dev_secret_change_in_production_min_32_chars',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  adminSeed: {
    name: process.env.ADMIN_NAME || 'Hostel Admin',
    email: process.env.ADMIN_EMAIL || 'admin@hostel.com',
    password: process.env.ADMIN_PASSWORD || 'Admin@1234'
  },
  whatsapp: {
    accessToken: process.env.WHATSAPP_ACCESS_TOKEN || '',
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || '',
    apiVersion: process.env.WHATSAPP_API_VERSION || 'v21.0',
    templateName: process.env.WHATSAPP_TEMPLATE_NAME || 'hostel_fee_reminder',
    templateLang: process.env.WHATSAPP_TEMPLATE_LANG || 'en',
    useTemplate: (process.env.WHATSAPP_USE_TEMPLATE || 'true').toLowerCase() === 'true'
  },
  voice: {
    providerMode: (process.env.VOICE_PROVIDER_MODE || 'mock').toLowerCase(),
    liveEnabled: (process.env.VOICE_LIVE_ENABLED || 'false').toLowerCase() === 'true',
    exotelSubdomain: process.env.EXOTEL_SUBDOMAIN || 'api.exotel.com',
    exotelSid: process.env.EXOTEL_SID || '',
    exotelApiKey: process.env.EXOTEL_API_KEY || '',
    exotelApiToken: process.env.EXOTEL_API_TOKEN || '',
    exotelCallerId: process.env.EXOTEL_CALLER_ID || '',
    exotelAppUrl: process.env.EXOTEL_APP_URL || '',
    publicBaseUrl: process.env.VOICE_PUBLIC_BASE_URL || '',
    adminVerifiedPhone: process.env.ADMIN_VERIFIED_PHONE || '',
    maxRetries: Math.max(0, Math.min(5, Number(process.env.VOICE_CALL_MAX_RETRIES || 2)))
  }
};
