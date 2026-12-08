import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const children = [
  spawn(process.execPath, ['--watch', 'Backend/server.js'], { cwd: root, stdio: 'inherit' }),
  spawn(
    process.execPath,
    [
      fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url)),
      '--host',
      '127.0.0.1',
    ],
    { cwd: fileURLToPath(new URL('../Frontend', import.meta.url)), stdio: 'inherit' }
  ),
];
// Vite may be hoisted by npm workspaces; launch its resolved entry from the root.
children[1].on('exit', (code) => {
  if (code) stop(code);
});
function stop(code = 0) {
  for (const child of children) child.kill();
  process.exitCode = code;
}
children[0].on('exit', (code) => {
  if (code) stop(code);
});
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
