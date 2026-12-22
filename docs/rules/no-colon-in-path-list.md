# no-colon-in-path-list

Disallow joining `PATH` with `:`.

## Why

```js
const env = { ...process.env, PATH: `${bin}:${process.env.PATH}` };
```

On Windows folders in `PATH` are separated by `;`. The new folder and the first folder that was there become one name that does
not exist, so programs in both are not found.

## Fix

Automatic: `` `${bin}${path.delimiter}${process.env.PATH}` ``. Every `:` of the list is replaced. If one of them may mean
something else, as in `http://` or `C:\`, the list is reported without a fix.
