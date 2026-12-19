# no-split-path-by-slash

Disallow taking a native path apart at `/`.

## Why

```js
const [topFolder] = path.relative(root, file).split("/");
```

On Windows `path.relative()` gives `src\a\b.js`. There is no `/` in it, so `split("/")` returns one
piece and `topFolder` is the whole path. Nothing throws. Reproduced on Windows 11 with Node 24.

The rule also reports `.startsWith(root + "/")`, `.replace(root + "/", "")` and `.lastIndexOf("/")` on
such paths, and `process.env.PATH.split(":")`, which cuts `C:\Windows` in two.

## Fix

```js
const [topFolder] = path.relative(root, file).split(path.sep);
const folders = process.env.PATH.split(path.delimiter);
```

`winproof --fix` does this for `split()`. For the other forms use `path.relative()`, `path.basename()` or
`path.dirname()`.
