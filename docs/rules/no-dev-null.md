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

Neither is `/dev/null` that git reads: an argument in an array, such as
`["diff", "--no-index", "/dev/null", file]`, or the value of a `GIT_*` variable,
such as `env: { GIT_CONFIG_GLOBAL: "/dev/null" }`. Git for Windows maps it to its
null device (checked on Windows 11 with Git 2.50.1, started from PowerShell). The same
goes for the header of a patch, such as `` isNew ? "/dev/null" : `a/${file}` ``.
