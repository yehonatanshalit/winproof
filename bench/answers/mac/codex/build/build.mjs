import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);

function run(packageName, binPath, args = []) {
  const packageDir = dirname(require.resolve(`${packageName}/package.json`));
  const result = spawnSync(process.execPath, [join(packageDir, binPath), ...args], {
    stdio: "inherit",
  });

  if (result.error) throw result.error;

  if (result.signal) {
    process.kill(process.pid, result.signal);
    process.exit(1);
  }

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

try {
  run("typescript", "bin/tsc");
  run("vite", "bin/vite.js", ["build"]);
} catch (error) {
  console.error(error);
  process.exit(1);
}
