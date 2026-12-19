# no-posix-process-api

Disallow `process.getuid()` and other functions that do not exist on Windows.

## Why

`process.getuid`, `geteuid`, `getgid`, `getegid`, `getgroups` and the functions that set them are `undefined` on Windows.
`process.getuid() === 0` throws `TypeError: process.getuid is not a function`.

## Fix

Automatic for the ones that read: `process.getuid?.()`.
