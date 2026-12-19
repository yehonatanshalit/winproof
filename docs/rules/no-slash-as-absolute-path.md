# no-slash-as-absolute-path

Disallow `startsWith("/")` as the test for an absolute path.

## Why

```js
const file = input.startsWith("/") ? input : path.join(process.cwd(), input);
```

On Windows an absolute path starts with a drive. `D:\data\a.json` is taken for a relative path here, and `path.join()` makes
`C:\project\D:\data\a.json` of it. With `path.resolve()` in place of `path.join()` nothing goes wrong, so that is not reported.

## Fix

Automatic: `path.isAbsolute(input)`. Or leave out the test: `path.resolve(input)` does the same.
