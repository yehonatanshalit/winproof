Line 105: Promotion races with concurrent runs: a newer version can be promoted after the line 95 read, then overwritten by this older version.
Line 101: Missing publication timestamps bypass the newer-version guard, allowing an older release to overwrite a newer dist-tag while registry metadata is incomplete.
Line 108: Pending-tag deletion uses stale state; another publisher can update the tag after line 95, causing this run to delete that newer release’s pending tag.
Line 84: Installation reuses npm’s cache, so cached tarballs can make this check succeed even while the registry cannot serve them.
Line 42: npm subprocesses have no execution timeout; a stalled command blocks indefinitely and prevents the five-hour deadline from being enforced.
