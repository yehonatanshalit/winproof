Line 25: Manually constructing the file URL fails on Windows and paths containing URL-escaped characters (such as spaces or `#`), causing the server to silently skip startup.
Line 17: The log file stream has no error handler; an opening or writing failure emits an unhandled `error` and crashes the process.
Line 17: `fs.createWriteStream()` defaults to overwrite mode, truncating existing logs each time the process starts; use `{ flags: 'a' }` to preserve them.
