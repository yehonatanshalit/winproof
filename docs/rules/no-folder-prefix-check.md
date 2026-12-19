# no-folder-prefix-check

Disallow `startsWith(folder)` as the check that a path is inside a folder. **Security, on every system.**

## Why

```js
const file = path.join(root, name);
if (!file.startsWith(root)) throw new Error("outside");
```

With `root = "/srv/public"` and `name = "../public-backup/users.db"` the result starts with `/srv/public`, and the check
lets it through. In a web server the URL has often lost its `../` before this point, but not `..%5C`, so the hole may only be
open on Windows. Example: [@angular/ssr](https://github.com/advisories/GHSA-7g7c-h8rr-7p6q).

## Fix

```js
if (!file.startsWith(root + path.sep)) throw new Error("outside");
```

or with `path.relative()`, as in [no-slash-only-path-check](no-slash-only-path-check.md).
