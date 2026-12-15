import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const frontendDir = fileURLToPath(new URL('../Frontend', import.meta.url));
const lockDir = path.join(frontendDir, 'node_modules', '.vite', 'lock');
const stateFile = path.join(root, 'node_modules', '.nexvault-dev.json');
const replaceExisting = process.argv.includes('--replace');

function isAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM';
  }
}

function terminatePid(pid) {
  if (!isAlive(pid)) return;
  try {
    process.kill(pid, 'SIGTERM');
  } catch {
    // Ignore if already exited.
  }
}

function removeOwnLocks(targetPid) {
  if (!fs.existsSync(lockDir)) return;
  for (const name of fs.readdirSync(lockDir)) {
    if (!name.endsWith('.json')) continue;
    const file = path.join(lockDir, name);
    try {
      const record = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (record?.pid === targetPid) fs.rmSync(file, { force: true });
    } catch {
      // Ignore unreadable lock files.
    }
  }
}

function cleanupState() {
  if (!fs.existsSync(stateFile)) return;
  try {
    const saved = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    if (saved?.parent === process.pid) fs.rmSync(stateFile, { force: true });
  } catch {
    fs.rmSync(stateFile, { force: true });
  }
}

function inspectExistingDev() {
  if (replaceExisting && fs.existsSync(stateFile)) {
    try {
      const saved = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
      terminatePid(saved?.backend);
      terminatePid(saved?.frontend);
      terminatePid(saved?.parent);
    } catch {
      // Ignore malformed state file.
    }
    fs.rmSync(stateFile, { force: true });
  }

  if (!fs.existsSync(lockDir)) return;
  for (const name of fs.readdirSync(lockDir)) {
    if (!name.endsWith('.json')) continue;
    const file = path.join(lockDir, name);
    let record;
    try {
      record = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      continue;
    }
    if (record?.command !== 'dev') continue;
    if (!isAlive(record.pid)) {
      fs.rmSync(file, { force: true });
      continue;
    }
    if (replaceExisting) {
      terminatePid(record.pid);
      fs.rmSync(file, { force: true });
      continue;
    }
    const url = record.urls?.local?.[0] || record.urls?.network?.[0] || 'http://127.0.0.1:5173/';
    console.error(
      `NEXVAULT dev server is already running at ${url} (PID ${record.pid}).\n` +
        'Close the existing dev terminal or run: npm run dev -- --replace'
    );
    process.exit(1);
  }
}

inspectExistingDev();

const backend = spawn(process.execPath, ['--watch', 'Backend/server.js'], {
  cwd: root,
  stdio: 'inherit',
});
const frontend = spawn(
  process.execPath,
  [
    fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url)),
    '--host',
    '127.0.0.1',
  ],
  { cwd: frontendDir, stdio: 'inherit' }
);

try {
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  fs.writeFileSync(
    stateFile,
    JSON.stringify({ parent: process.pid, backend: backend.pid, frontend: frontend.pid })
  );
} catch {
  // Non-fatal if state file cannot be written.
}

const children = [backend, frontend];
let stopping = false;

function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) {
    if (child.exitCode === null && !child.killed) {
      try {
        child.kill('SIGINT');
      } catch {
        child.kill();
      }
    }
  }
  setTimeout(() => {
    for (const child of children) {
      if (child.exitCode === null) {
        try {
          child.kill('SIGKILL');
        } catch {
          // Ignore already exited child.
        }
      }
    }
    removeOwnLocks(frontend.pid);
    cleanupState();
    process.exit(code);
  }, 400).unref();
}

for (const child of children) {
  child.on('exit', (code) => {
    if (child === frontend) removeOwnLocks(frontend.pid);
    if (!stopping) stop(code ?? 0);
  });
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
process.on('exit', () => {
  removeOwnLocks(frontend.pid);
  cleanupState();
});
