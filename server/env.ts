import fs from 'node:fs';
import path from 'node:path';

let loaded = false;

/**
 * Loads root `.env` once using Node 22's built-in `process.loadEnvFile`
 * without overriding variables already present in `process.env`.
 */
export function loadLocalEnv(envPath = path.resolve(process.cwd(), '.env')): void {
  if (loaded) return;
  loaded = true;

  if (!fs.existsSync(envPath)) return;
  const loader = (process as NodeJS.Process & { loadEnvFile?: (file?: string) => void }).loadEnvFile;
  if (typeof loader === 'function') {
    loader(envPath);
  }
}
