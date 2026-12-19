# no-posix-only-path

Disallow hard-coded `/tmp` paths and Unix socket files.

## Why

```js
fs.writeFileSync("/tmp/state.json", data);
server.listen("/tmp/app.sock");
```

On Windows `/tmp` means `C:\tmp` (on the current drive), which usually does not exist, so the first line
fails with `ENOENT`. Listening on a socket file fails with `EACCES` in every folder. Reproduced on
Windows 11 with Node 24.

## Fix

```js
fs.writeFileSync(path.join(os.tmpdir(), "state.json"), data);

const address = process.platform === "win32" ? "\\\\.\\pipe\\my-app" : path.join(os.tmpdir(), "my-app.sock");
server.listen(address);
```
