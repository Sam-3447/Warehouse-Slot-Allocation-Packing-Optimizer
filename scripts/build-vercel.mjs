import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const vite = join(dirname(require.resolve('vite/package.json')), 'bin/vite.js');
const frontend = fileURLToPath(new URL('../Frontend', import.meta.url));
// A full-stack deployment calls its own API, even if an old Render URL remains in Vercel settings.
const result = spawnSync(process.execPath, [vite, 'build'], {
  cwd: frontend,
  env: { ...process.env, NODE_ENV: 'production', VITE_API_URL: '' },
  stdio: 'inherit',
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
