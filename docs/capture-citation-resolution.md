# Citation resolution — Capture 0.9.2

This change continues `fix/chatgpt-visual-widgets` and addresses issues #45 and #47.

## Resolution order

ChatGPT markup citations are resolved for each original assistant message before
adjacent assistant messages are merged. Sources share one numbering registry in
the merged answer, but each original message retains its own resolution context.

1. Use explicit reference-ID/URL bindings in that message's `content_references`
   or `citations`. A `content_references` record may also bind a URL through a
   citation marker in `matched_text`.
2. Otherwise inspect candidates on the active conversation path, within the
   current user turn, only up to and including that assistant message.
3. Accept a reference only when the applicable candidates identify one URL.
   Never choose the first or last of conflicting URLs. Never backfill from a
   later message, another user turn, or an unselected branch.

Explicit bindings outrank accumulated search results. An explicit binding that
itself has conflicting URLs remains ambiguous. This does not infer a source from
nearby prose, a product name, or a search result's position.

## URL identity

The source registry and conflict checks use the same URL comparison key. The
known tracking parameter `utm_source=chatgpt.com` is omitted from this key.
Original URLs are retained in exported records; all other query parameters and
fragments remain significant. A consulted URL promoted to an inline citation
keeps its title when the citation supplies none.

This applies to cited/cited, consulted/consulted, and cited/consulted duplicates.
Uncited search results remain in `source/consulted-sources.jsonl`.

## Uncertain references

- Missing references render as `[來源：未取得網址]`.
- Conflicting references render as `[來源：對應有歧義]`.
- A citation containing both resolved and unresolved IDs retains both kinds of
  marker. A successful ID does not hide its unresolved siblings.
- `source/conversation.jsonl` includes `source_issues` on affected messages.
  Each issue records `ref_id`, `reason`, `platform_message_id`, and candidate
  URLs with their original message/node IDs and metadata/content paths.
- `source_probe.ambiguous` counts ambiguous reference occurrences and is a
  subset of `source_probe.unresolved`. These counters describe markup refs;
  `source_links.unresolved` counts visible unresolved markers, including
  ambiguity markers, so the two totals need not match for grouped citations.
- `other_turn` counts missing references that have candidates outside the
  current user turn. A zero value is not evidence that all URLs are correct.

## Validation

Run:

```sh
node --test apps/chrome-extension/tests/source-links.test.cjs apps/chrome-extension/tests/chatgpt-visuals.test.cjs apps/chrome-extension/tests/chatgpt-citation-scope.test.cjs
```

The new tests mock the conversation API and execute the complete capture
function, including message merging and JSONL export. They cover same-turn
conflicts, per-message metadata, future/other-turn/branch isolation, partial
resolution, URL tracking variants and source promotion. Existing source-link
and visual-markup tests remain in place.

Real-conversation acceptance remains necessary for #45: compare each reported
incorrect citation with the original UI/API binding. An ambiguity marker is
an honest unresolved result, not a successful correction of that citation.
For #47, ensure tracked variants of cited URLs disappear from consulted sources
while the uncited More entries remain. Do not require a fixed consulted total:
additional duplicates or corrected source classifications can change it.

---

## 中文摘要

0.9.2 改成先解析每段原始助手訊息，再合併回答。優先採用該訊息明確的
引用對應，否則只查目前分支、本輪、截至該訊息的來源。同編號若仍對到多個
不同網址，就標為「來源：對應有歧義」，並在 `source_issues` 留下候選與出處。

網址比對統一忽略 `utm_source=chatgpt.com`，保留原始網址、其他查詢參數與
片段。這同時修正來源去重及追蹤參數造成的假衝突。

真實對話的 6 筆錯配仍須逐筆驗收；標出歧義只代表停止錯配，不能當成已找回
正確網址。More 來源應持續保留，參考來源總數不應寫死為驗收條件。
