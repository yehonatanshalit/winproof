1. Line 25: `new URL(import.meta.url).pathname` breaks on Windows (the platform here is win32). It yields a leading-slash path like `/C:/...` and percent-encodes spaces as `%20`, so `localModelPath` is wrong. Use `fileURLToPath(import.meta.url)`.
2. Lines 15-34: The singleton check and assignment are not concurrency-safe. Two calls to `embed` made before the first load finishes both see `instance === null` and each load the model. Cache the promise instead.
3. Line 64: `getInstance()` runs before the `chunks.length === 0` check on line 70, so an empty input still loads the whole model.
4. Lines 20-21, 31-34: With `allowRemoteModels = false`, `pipeline(task, "all-MiniLM-L6-v2")` only works if the model files are already in `models/`. If they are missing, the error is unclear. The setting is also written to the shared global `env`, affecting other users of the library.
5. Lines 60-62: The `NODE_ENV === "test"` branch is in production code. If that variable is set in a deployed environment, every embedding silently becomes the same fake vector, which corrupts the index without any error.
6. Line 45: `mockVector` is one shared array, and it is returned by reference for every chunk (line 61). Any caller that mutates a returned vector changes the mock for all of them.
7. Lines 66-68: `getInstance()` never returns a falsy value, so this check can never fire. The error it would throw is not reachable.
8. Lines 43, 77-83: `maxGroupSize = 1` makes the batching loop pointless and processes chunks one at a time. Batching would be much faster.
9. Line 89: The 10 ms `setTimeout` runs after every chunk, including the last one, adding latency to every call.
10. Lines 45, 44/11: The dimension 384 is hardcoded and not derived from the model. The model name is also duplicated across lines 11, 44, and 53.
11. Line 90: `outputs.push(...output.tolist())` spreads the array into function arguments. This can exceed the argument limit if the batch size is ever raised.
