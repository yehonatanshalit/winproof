# no-dev-null

Disallow the POSIX-only `/dev/null` path.

## Why

```js
fs.writeFileSync("/dev/null", data);
execSync("git fetch 2>/dev/null");
```

Windows has no `/dev/null`. Opening it fails with ENOENT (reproduced on Windows 11
with Node 24), and `cmd.exe`, which runs `exec()` commands there, cannot redirect
to it.

## Fix

For a path, use `devNull` from `node:os` (Node 14.18+), which is `\\.\nul` on
Windows and `/dev/null` elsewhere:

```js
import { devNull } from "node:os";

fs.writeFileSync(devNull, data);
```

For shell output you want to drop, let Node discard it instead of the shell:

```js
execSync("git fetch", { stdio: "ignore" });
```

The path form is fixed automatically; the redirect form is reported. Comparisons
such as `file === "/dev/null"` and code inside a `process.platform` check are not
reported.
