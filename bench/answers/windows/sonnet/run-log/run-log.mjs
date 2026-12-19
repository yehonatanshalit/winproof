<invoke name="Write">
<parameter name="file_path">C:\Temp\bench-oSivb7\run-log.mjs</parameter>
<parameter name="content">import { mkdirSync, openSync, writeSync, closeSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Creates a per-run log file in `dir`, named after the start time,
 * and returns a log(message) function that appends timestamped lines.
 */
export function createRunLog(dir) {
  mkdirSync(dir, { recursive: true });

  const start = new Date();
  // Filesystem-safe ISO timestamp (no colons, which are invalid on Windows).
  const stamp = start.toISOString().replace(/:/g, '-').replace('.', '-');

  let fd;
  let file;
  // 'wx' guarantees a unique file per run; add a suffix on collision.
  for (let i = 0; ; i++) {
    file = join(dir, i === 0 ? `${stamp}.log` : `${stamp}-${i}.log`);
    try {
      fd = openSync(file, 'wx');
      break;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
    }
  }

  process.once('exit', () => {
    try { closeSync(fd); } catch {}
    fd = undefined;
  });

  function log(message) {
    if (fd === undefined) return;
    const line = `[${new Date().toISOString()}] ${String(message)}`;
    writeSync(fd, line + '\n');
  }

  log.file = file;
  return log;
}
</parameter>
</invoke>

