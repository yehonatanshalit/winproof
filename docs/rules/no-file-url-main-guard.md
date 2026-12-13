# no-file-url-main-guard

Disallow building a file URL from `process.argv[1]` by hand to detect the main module.

## Why

```js
if (import.meta.url === `file://${process.argv[1]}`) main();
```

`import.meta.url` is a URL; `process.argv[1]` is a path. Gluing `file://` in front
of a path does not make a URL:

|                   | `import.meta.url`                | `` `file://${process.argv[1]}` `` |
| ----------------- | -------------------------------- | --------------------------------- |
| Windows           | `file:///C:/proj/cli.js`         | `file://C:\proj\cli.js`           |
| Path with a space | `file:///home/a/my%20app/cli.js` | `file:///home/a/my app/cli.js`    |

So on Windows, and anywhere the path has a space, `#` or other characters a URL
escapes, the check is false, `main()` never runs, and the program exits 0 with no
output. Reproduced on Windows 11 with Node 24.

The rule also reports `import.meta.url.endsWith(process.argv[1])` and
`.includes(process.argv[1])`, which fail on Windows for the same reason.

## Fix

```js
import { pathToFileURL } from "node:url";

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
```

`?? ""` keeps the check false, instead of throwing, when there is no script path
(for example under `node -e`). On Node 24.2 and later you can use
`if (import.meta.main)` instead.

The automatic fix is applied when the comparison has the exact forms above. When
the path is transformed first (for example `` `file://${resolve(process.argv[1])}` ``)
the rule reports without fixing.
