import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';

dotenv.config();

const apiKeyEnvPath = path.resolve(process.cwd(), 'api-key.env');
if (fs.existsSync(apiKeyEnvPath)) {
  dotenv.config({ path: apiKeyEnvPath });
}

const rawPort = Number.parseInt(process.env.PORT ?? '3000', 10);
const port = Number.isFinite(rawPort) && rawPort > 0 ? rawPort : 3000;

const corsOrigins = (process.env.CORS_ORIGIN ?? '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const dbPath = path.resolve(process.cwd(), process.env.DB_PATH ?? './data/transport.db');

const geminiApiKey = process.env.GEMINI_API_KEY?.trim() ?? '';

export const env = {
  port,
  nodeEnv: process.env.NODE_ENV ?? 'development',
  corsOrigins,
  dbPath,
  enableLiveAi:
    process.env.ENABLE_LIVE_AI !== 'false' &&
    Boolean(geminiApiKey && geminiApiKey !== 'MY_GEMINI_API_KEY'),
  geminiApiKey,
  geoapifyApiKey: process.env.GEOAPIFY_API_KEY?.trim() ?? '',
} as const;
