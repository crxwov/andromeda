import fs from 'node:fs';
import path from 'node:path';

/**
 * SEC-05: Load .env BEFORE crypto.ts, db.ts, and other modules read process.env at import time.
 * Must be imported as the very first statement in server/index.ts.
 * Never overwrites variables already passed via the process environment.
 */
const envPath = path.resolve(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
  try {
    process.loadEnvFile?.(envPath);
  } catch {
    // Optional .env file
  }
}
