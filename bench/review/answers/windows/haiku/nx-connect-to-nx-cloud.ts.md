1. Line 268: `nxJson.nxCloudAccessToken = token` writes a secret into `nx.json`, which is normally committed to the repo, so the token is exposed to anyone with repo access.
2. Line 43: `getRootPackageName` never reads the root `package.json` when `directory` is `undefined` (the default), so the workspace name falls back to `'my-workspace'` in the common case.
3. Line 53: `git log` runs in the process's current directory, not `tree.root`, so it can read the wrong repository's history.
4. Line 53: `| tail -1` is a POSIX pipeline that likely doesn't exist on Windows, where this file is being run. `execSync` then throws, and the `catch` on line 61 silently sends the current time as `nxInitDate`.
5. Line 62: when the git lookup fails, the fallback returns `new Date()`, which records a false "init" date instead of signaling that the value is unknown.
6. Line 127: `options.nxCloudUrl` is passed to the loader unnormalized, while `nxCloudUrl` on line 125 is normalized and used for error reporting, so the loader and the error path can see different URLs.
7. Line 264: when `NX_CLOUD_API` or `NRWL_API` is set in a developer's environment, it is written into the committed `nx.json`, leaking a local environment setting into shared config.
8. Line 287: the same environment-override leak as line 264, in `addNxCloudIdToNxJson`.
9. Line 304: `schema.installationSource ??= 'user'` mutates the caller's options object.
10. Line 47: `catch (e) {}` silently swallows all errors, including malformed JSON in `package.json`, with no logging.
11. Line 84: the `response.data.message` check throws on any response that contains a `message` field, including successful ones, so it can misclassify a 2xx response as an error.
12. Line 109: same as line 84 for the V2 endpoint.
13. Lines 203–208: the revalidation loop calls `verifyOrUpdateNxCloudClient` a second time with `forceRevalidate: true`, which can trigger a redundant download or update even when the first call's result was valid but lacked the export.
14. Line 212: `__dirname` is not defined in ES modules; this only works if the file is compiled to CommonJS.
15. Lines 344, 352, 361: `getNxInitDate()` is called separately in each request path, spawning a new `git` process each time instead of computing the value once.
16. Lines 66–114: `createNxCloudWorkspaceV1` and `createNxCloudWorkspaceV2` are near-identical, so a fix in one is easily missed in the other.
17. Lines 185 and 197/199: the dynamic imports for `debug-logger.js`, `update-manager.js`, and `resolution-helpers.js` use the `.js` extension, while the static imports elsewhere in the file don't, which is inconsistent and can break under some module resolution setups.
