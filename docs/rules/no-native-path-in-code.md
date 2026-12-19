# no-native-path-in-code

Disallow native paths in generated import statements.

## Why

```js
writeFileSync("entry.js", `import app from "${path.resolve("app.js")}";`);
```

On Windows the file gets `import app from "C:\new\app.js"`. In JavaScript `\n` is a line break and `\a` is `a`, so the import
fails. And even with `\\`, `import` does not accept `C:\...`.

## Fix

```js
writeFileSync("entry.js", `import app from ${JSON.stringify(pathToFileURL(file).href)};`);
```

For a relative path: `path.relative(from, file).split(path.sep).join("/")`, with `./` in front.
