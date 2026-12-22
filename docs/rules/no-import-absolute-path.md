# no-import-absolute-path

Disallow `import()` of a file path that is not turned into a file URL.

## Why

```js
const config = await import(path.resolve("app.config.js"));
```

`import()` takes a URL or a module name. On macOS and Linux an absolute path such as
`/home/me/app.config.js` happens to work. On Windows the path is `C:\me\app.config.js`,
Node reads `C:` as a URL scheme, and the import throws:

```
ERR_UNSUPPORTED_ESM_URL_SCHEME: Only URLs with a scheme in: file, data, and node are
supported by the default ESM loader. On Windows, absolute paths must be valid file:// URLs.
```

This is how plugin and config loaders break. Reproduced on Windows 11 with Node 24.

The rule reports paths it can recognise: calls to `node:path`, `process.cwd()`,
`__dirname`, `import.meta.dirname` and `fileURLToPath()`, directly or through a `const`.
TypeScript that is compiled to `require()` is not affected by the bug; turn the rule off there.

## Fix

```js
import { pathToFileURL } from "node:url";

const config = await import(pathToFileURL(path.resolve("app.config.js")).href);
```

`winproof --fix` does this, and keeps a `?query` or `#fragment` after the path outside of the call. When it is not
clear where the path ends, as in `path.resolve(file) + suffix`, it only reports.

`import(path.join("pkg", "plugin.js"))` is reported without a fix: it can name a file in a package, which has to be
written with `/`.
