Line 15: `getInstance` checks `instance === null` and awaits `pipeline(...)` before assigning, so concurrent `embed` calls can each load the model and overwrite `instance`. Cache the promise instead.
Line 25: `new URL(import.meta.url).pathname` returns a percent-encoded path, so directories containing spaces or non-ASCII characters (e.g., `~/My Projects`) produce a bad `localModelPath`. Use `fileURLToPath(import.meta.url)`.
Line 11: The model name `all-MiniLM-L6-v2` must exactly match the directory name under `models/`. macOS is case-insensitive by default, so a casing mismatch works on your Mac but fails on the case-sensitive Linux CI.
Line 60: The `NODE_ENV === "test"` short-circuit returns mock vectors, so CI tests never exercise the real pipeline, and failures in model loading or inference go undetected.
Line 61: Every chunk gets the same `mockVector` array reference, so mutating one result mutates all of them. Return a copy.
Line 45: `mockVector` is a shared mutable static, which is the same aliasing problem as line 61 at the declaration site.
Line 78: `maxGroupSize = 1` makes the batching loop meaningless. Each chunk triggers a separate extractor call, which is slow.
Line 89: The 10 ms `setTimeout` runs after every chunk, adding latency proportional to the chunk count. It should be applied once or removed.
Line 70: The empty-input check runs after `getInstance()` at line 64, so empty calls still load the model.
Line 66: The `if (!extractor)` check is effectively dead code, since `getInstance` either returns a pipeline or throws.
Line 44: `model` is duplicated across lines 11, 44, and 48, so the constants can drift out of sync.
