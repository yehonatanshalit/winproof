# no-url-pathname-as-path

Disallow turning a file URL into a path with `.pathname` or by stripping `file://`.

## Why

```js
const dir = path.dirname(new URL(import.meta.url).pathname);
```

On Windows the pathname of `file:///C:/proj/cli.js` is `/C:/proj/cli.js`, which is
not a valid path: `fs.readFileSync("/C:/proj/x")` fails with ENOENT. On every OS the
pathname keeps URL escapes, so a folder called `my app` comes back as `my%20app`.
Reproduced on Windows 11 with Node 24.

Reported forms:

- `new URL(import.meta.url).pathname`
- `new URL(relative, import.meta.url).pathname` (not when `relative` is an absolute `https:` URL)
- `decodeURIComponent(new URL(..., import.meta.url).pathname)`
- `import.meta.url.replace("file://", "")`, `.replace(/^file:\/\//, "")`, `.slice(7)`

## Fix

```js
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));
// or, on Node 20.11+:
const dir2 = import.meta.dirname;
```
