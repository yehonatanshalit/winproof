# no-file-url-main-guard

Disallow building a file URL from `process.argv[1]` by hand to detect the main module.

## Why

```js
if (import.meta.url === `file://${process.argv[1]}`) main();
```

`import.meta.url` is a URL; `process.argv[1]` is a path. Gluing `file://` in front
of a path does not make a URL:

|                                                                         | `import.meta.url`                             | `` `file://${process.argv[1]}` `` |
| ----------------------------------------------------------------------- | --------------------------------------------- | --------------------------------- |
| Windows                                                                 | `file:///C:/proj/cli.js`                      | `file://C:\proj\cli.js`           |
| Path with a space                                                       | `file:///home/a/my%20app/cli.js`              | `file:///home/a/my app/cli.js`    |
| Started through a symlink (npm bin link, macOS `/var` → `/private/var`) | the real file: `file:///private/var/t/cli.js` | the link: `file:///var/t/cli.js`  |

So on Windows, anywhere the path has a space, `#` or other characters a URL
escapes, and whenever the file is started through a symlink, the check is false,
`main()` never runs, and the program exits 0 with no output. Reproduced on
Windows 11 with Node 24 and on macOS in CI.

The rule also reports `import.meta.url.endsWith(process.argv[1])` and
`.includes(process.argv[1])`, which fail on Windows for the same reason, and follows constants:
`const entry = process.argv[1]`.

## Fix

```js
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

// True when Node was started with this file, also on Windows and through symlinks.
function isMainModule() {
  try {
    return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
  } catch {
    return false;
  }
}

if (isMainModule()) main();
```

`realpathSync` resolves symlinks, as Node does when it loads the entry module.
The `try` keeps the check false, instead of throwing, when there is no script path
(`node -e`) or the path names no file (`node cli` for `cli.js`).

On Node 22.18+ and 24.2+ you can write `if (import.meta.main)` instead.

The automatic fix adds the helper once per file, reuses existing `node:fs` and
`node:url` imports, and picks another name if `isMainModule` is taken. It is
applied when the comparison has the exact forms above; when the path is
transformed first (for example `` `file://${resolve(process.argv[1])}` ``) the rule
reports without fixing.
