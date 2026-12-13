# no-process-env-home

Disallow reading the home directory from `process.env.HOME`.

## Why

```js
const config = path.join(process.env.HOME, ".myrc");
```

Windows does not define `HOME` by default; it uses `USERPROFILE`. Unless something
else set it (Git for Windows and some shells do), `process.env.HOME` is undefined
and `path.join` throws.

## Fix

```js
import { homedir } from "node:os";

const config = path.join(homedir(), ".myrc");
```

`os.homedir()` reads `HOME` on POSIX, as before, and `USERPROFILE` on Windows.

Not reported: writes (`process.env.HOME = dir`, common in tests), `delete`,
comparisons, reads with a fallback (`process.env.HOME || ...`,
`process.env.HOME ?? ...`), and code inside a `process.platform` check.
