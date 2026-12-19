# no-slash-only-path-check

Disallow path traversal checks that only know `/`. **Security.**

## Why

On Windows `\` separates folders as well, and Node's `path` functions return it.

```js
const inside = path.relative(root, file);
if (inside.startsWith("../")) throw new Error("outside"); // never true on Windows: it is "..\\secret"
```

```js
if (name.includes("/")) throw new Error("bad name");
return path.join(root, name); // "..\\..\\secret" passes
```

In both cases a path outside the folder gets through, on Windows only. Example:
[signalk-server](https://github.com/advisories/GHSA-vrhw-v2hw-jffx).

The second form is reported when the value is refused because of the `/` (an error, or "not valid") and then used in
`path.join()`, `path.resolve()` or a function of `fs`, also through functions in the same file. Code that mentions `\`,
`path.sep`, `path.basename()` or `path.relative()` nearby is left alone.

## Fix

The first form is fixed automatically, with `` `..${path.sep}` ``. For the second, check the result and not the input:

```js
const file = path.resolve(root, name);
const inside = path.relative(root, file);
if (inside === ".." || inside.startsWith(`..${path.sep}`) || path.isAbsolute(inside)) throw new Error("outside");
```

`path.isAbsolute(inside)` is needed because there is no relative path from `C:` to `D:`.
