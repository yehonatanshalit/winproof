Line 36: `os.totalmem()` reports total installed memory, not available memory, so “Available memory” is incorrect; use `os.freemem()` for free system memory.

Line 25: `os.cpus().length` can include CPUs unavailable to the process under Linux CI CPU-affinity restrictions, overstating “Available CPU cores”; use `os.availableParallelism()`.
