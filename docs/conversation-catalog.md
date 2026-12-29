# Conversation identity, capture snapshots and generated catalog

This is a capture-layer contract. It does **not** replace the six-stage source authority, outline review, user labels, or the downstream article trace.

## identity and versions

- `conversation_key` is `platform:full-original-conversation-id` (e.g. `chatgpt:11111111-1111-4111-8111-111111111111`), only when the platform and full ID are verifiable from an explicit capture row or canonical private-chat URL. A conflicting row/URL or uncertain identity stays unresolved. Never identify a conversation from a short folder suffix or title.
- A snapshot is a physical archive folder with `source/conversation.jsonl`, metadata and available artifacts. A changed re-capture allocates an unoccupied folder (e.g. `discussions/example-r2/`) and starts a separate local workspace where applicable. It does not move, merge, delete, overwrite, or inherit approval from an earlier snapshot.
- New verified captures add immutable capture-time fields in the capture log and `source/snapshot.json`: `conversation_key`, positive `capture_revision` and `content_revision`, `capture_fingerprint`, `content_fingerprint`, `recapture_kind`, `compared_to` (earlier folder and exact commit, actual earlier local `source_revision` if known), and `message_identity_map`. Numbering starts at 1 for the first managed snapshot, even if unnumbered legacy snapshots exist; no invented historical revision. Unknown conversation identity has null numbers.
- The **capture revision** increments for each newly preserved material snapshot. The **content revision** increments for observed message text/path changes or uncertain comparison; equal message text with changed recovered attachment/source/metadata retains the content revision where previously established.
- Both fingerprints are bare lowercase 64-digit SHA-256 values over canonical sorted-key JSON. Content fingerprint covers speaker and ordered message text, removing only an exact boundary marker block reconstructed from the recorded generated attachment markers. Capture fingerprint includes the complete raw message payload (excluding local message IDs / numeric order), consulted sources, actual Git blob SHA for each recovered attachment, material metadata and warnings. Ordinary re-capture time, extension version and diagnostic strategy do not establish a material difference. Known conflicting platform-message IDs are a content-path change even if text is identical. Fingerprints are capture-time observations, not an assertion that an explicitly edited source today still matches them. Fetch source at a pinned commit for article citations.
- Local `source/metadata.yaml.source_revision` and `state.yaml.source.revision` retain their existing AT six-stage authority. Newly captured independent workspace starts at local source revision 1; never equate that with cross-snapshot content or capture revisions.
- `message_identity_map` compares only the previous snapshot specified by `compared_to`. Each mapping carries the new local `message_id`, `prior_message_id`, basis and equality indicators. Unique platform message IDs support identity, not equivalent content; the same ID can have edited text. A unique unchanged-prefix text match is only a candidate, not a confirmed identity. Ambiguous repeated text does not map by guess. Existing IDs remain scoped to their exact source/snapshot; no automatic transfer of labels, outlines, confirmed analysis or corrections.

## re-capture behavior

The manual popup, Agent URL, and selected batch captures use a shared planner. It reads the branch parent and complete tree, compares actual archived payload (including available attachment blob identities), allocates only unoccupied paths, then writes source, capture log, and catalog in one non-force Git commit. A conflicting branch update recomputes from the new parent, not stale path allocation. A path collision with a different/unverified conversation blocks. Incomplete/truncated repository-tree listing blocks safely rather than risk overwriting. Batch still skips known IDs by default; users can explicitly select an already captured row for re-capture comparison.

| Kind | Meaning |
| --- | --- |
| initial | First verified archive known to this catalog |
| identical | Verified material fingerprint matches an existing archived source; return its actual folder with no new source snapshot |
| enriched | Message text unchanged; recovered source/attachment/time/ID material increases and existing recovered attachment bytes are preserved |
| capture_change | Same message text, but capture payload changed or old material is unavailable |
| appended | Complete earlier observed text is an unchanged prefix of a complete longer capture |
| edited_or_branched | Complete observed snapshots differ outside an unchanged prefix; may be edit/insertion/deletion/branch or other difference, no inferred cause |
| uncertain | Unverified identity or missing/incomplete comparison; preserve instead of guessing |

Exact reuse can identify an older snapshot while a newer differing archive exists. Return `matched_older_snapshot` / `latest_folder` explicitly; do not silently retarget history or citations to a different snapshot. If an exact inbox archive is reused by manual/Agent capture, `workspace_pending` means no separate six-stage analysis workspace was created. Promote/create analysis intentionally as a separate operation, not by repeated physical duplication. If old metadata, source declarations or required bytes cannot be verified, do not claim exact equality. Warnings/intentional selection prevent labeling missing captured text as deletion. The existing warning review gate is unchanged.

## generated discovery files

The capture transaction (and explicit retrieval-excerpt backfill) generates `inbox/conversation-catalog.json` and companion `inbox/conversation-catalog.md` from the actual repository tree and `inbox/index.jsonl`. It includes inbox and discussions, custom capture roots and any existing workspace with a regular `source/conversation.jsonl`; older indexed copies are grouped by verified full conversation key. An unindexed archive may use a canonical `source_url` in metadata as evidence. Otherwise it is listed independently under `unresolved_workspaces`. A capture row lacking an existing source is reported under `missing_index_folders`, not as a usable snapshot.

The JSON format is `after-thinking/conversation-catalog` version 1. Groups contain `conversation_key`, `snapshots` and `most_recent_recorded_folder`; the latter is a date/order lookup hint, not a claim that its content is most complete or accepted. Snapshot records include folder, paths, recorded revision/fingerprint fields when available, literal retrieval excerpts (if present in the capture log), and file-presence indicators. The excerpts have origin program_excerpt and are not conclusions. Optional digest.ai.json is indicated by file presence but remains separate, AI-unreviewed, and must be verified against source before use. Legacy values not established remain null. User labels remain in labels.json; file presence is not confirmed analysis or author approval. Do not modify generated catalog files by hand. The old capture log is retained and appended to rather than collapsed.

After changes made outside the capture transaction (manual analysis/marking, migration, other editor), rebuild against the actual local data-repo checkout when needed. This utility does not run as a background daemon:

```sh
# Print JSON, read-only (inspect before writing)
node maintenance/rebuild-conversation-catalog.cjs /path/to/private-data-repo
# Print Markdown
node maintenance/rebuild-conversation-catalog.cjs /path/to/private-data-repo --markdown
# Explicitly generate only the two catalog files
node maintenance/rebuild-conversation-catalog.cjs /path/to/private-data-repo --write
```

Unrecognized pre-existing catalog files are never overwritten. Source files, labels, outlines and state files stay unchanged. The method repository should contain code and synthetic examples only; generated personal catalogs belong in the private data repository.

## Downstream source reference

A consumer may use conversation_key as a discovery/grouping join, never as the sole source citation. Preserve the actual repository, workspace path, commit and local source revision; cite message/analysis object refs within that exact source, and optionally capture-time snapshot descriptors. A legacy archive without verifiable original identity stays repo/path-scoped. Article-to-article references and reverse article indexes belong to the downstream writing system, not to the capture extension.

## Test scope

`node apps/chrome-extension/tests/capture-revisions.test.cjs` exercises synthetic identity, unchanged/enriched/continued/edited/incomplete capture, older exact reuse, actual attachment hash, legacy discovery and safe collisions. `agent-workflow.test.cjs` exercises mocked Agent UI success/reuse, warning and failure behavior. Real signed-in platform capture and GitHub upload still need disposable private-repository browser QA before a release.
