// Non-destructive capture identity, snapshot comparison and generated catalog.
// This does not mutate old source files, annotations, or the six-stage workflow.
const ATCaptureRevision = (() => {
  "use strict";
  const FORMAT = "after-thinking/conversation-catalog";
  const SNAPSHOT_FORMAT = "after-thinking/capture-snapshot";
  const CATALOG_JSON = "inbox/conversation-catalog.json";
  const CATALOG_MD = "inbox/conversation-catalog.md";
  const MARKER = "<!-- generated-by: after-thinking-capture conversation-catalog v1 -->";
  const SOURCE = "source/conversation.jsonl";
  const META = "source/metadata.yaml";
  const CONSULTED = "source/consulted-sources.jsonl";
  const SNAPSHOT = "source/snapshot.json";
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const GEMINI = /^[0-9a-f]{10,}$/i;
  const validId = (platform, id) => typeof id === "string" &&
    (platform === "gemini" ? GEMINI.test(id) : ["chatgpt", "claude", "grok"].includes(platform) && UUID.test(id));
  const key = (platform, id) => validId(platform, id) ? platform + ":" + id.toLowerCase() : null;

  function urlIdentity(value) {
    try {
      const u = new URL(value);
      if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
      let platform, match;
      if (["chatgpt.com", "chat.openai.com"].includes(u.hostname)) {
        platform = "chatgpt"; match = u.pathname.match(/(?:^|\/)c\/([0-9a-f-]{36})\/?$/i);
        if (!/^\/(?:c\/|g\/[^/]+\/c\/)/.test(u.pathname)) return null;
      } else if (u.hostname === "claude.ai") {
        platform = "claude"; match = u.pathname.match(/^\/chat\/([0-9a-f-]{36})\/?$/i);
      } else if (u.hostname === "gemini.google.com") {
        platform = "gemini"; match = u.pathname.match(/^\/(?:u\/\d+\/)?(?:app|gem\/[^/]+)\/([0-9a-f]{10,})\/?$/i);
      } else if (u.hostname === "grok.com") {
        platform = "grok"; match = u.pathname.match(/^\/c\/([0-9a-f-]{36})\/?$/i);
      }
      return match ? key(platform, match[1]) : null;
    } catch (_) { return null; }
  }

  function rowIdentity(row) {
    if (!row) return null;
    const explicit = key(row.platform, row.conversation_id);
    const fromUrl = row.url ? urlIdentity(row.url) : null;
    if (!explicit || (row.url && fromUrl !== explicit)) return null;
    return explicit;
  }

  function safeFolder(value) {
    if (typeof value !== "string" || !value || /[\\\x00-\x1f]/.test(value) || value.startsWith("/")) return null;
    const parts = value.replace(/\/+$/, "").split("/");
    if (parts.some(p => !p || p === "." || p === "..")) return null;
    return parts.join("/") + "/";
  }

  function scalar(raw) {
    if (raw == null) return null;
    const s = raw.trim();
    if (!s || s === "null" || s === "~" || s.startsWith("#")) return null;
    if (s.startsWith('"')) { try { return JSON.parse(s); } catch (_) { return null; } }
    if (s.startsWith("'") && s.endsWith("'")) return s.slice(1, -1).replace(/''/g, "'");
    return s;
  }

  function metadataInfo(raw) {
    if (typeof raw !== "string") return { known: false, conversation_key: null, source_revision: null };
    // Read only well-known scalar fields; no general YAML evaluation, filename inference,
    // or searching arbitrary notes for URLs.
    const value = (name) => {
      const lines = raw.split(/\r?\n/).filter(l => new RegExp("^ *(?:" + name + "):").test(l));
      return lines.length === 1 ? scalar(lines[0].slice(lines[0].indexOf(":") + 1)) : null;
    };
    const url = value("source_url"), fromUrl = urlIdentity(url);
    const platform = value("platform");
    const revision = Number(value("source_revision"));
    const excluded = value("items_excluded_by_user");
    const truncated = value("items_still_truncated");
    const partial = Number(excluded) > 0 || Number(truncated) > 0 ||
      /\btimed_out:\s*true\b|\bgaps:\s*[1-9]\d*/.test(raw) ||
      /source_completeness:\s*(?:partial|incomplete|unknown)/.test(raw);
    const completeEvidence = excluded !== null && truncated !== null ||
      /source_completeness:\s*complete\b/.test(raw);
    return {
      known: true,
      conversation_key: fromUrl && (!platform || fromUrl.startsWith(platform + ":")) ? fromUrl : null,
      source_revision: Number.isInteger(revision) && revision > 0 ? revision : null,
      title: value("page_title") || value("discussion_title"),
      captured_at: value("captured_at"),
      completeEvidence, partial
    };
  }

  function parseJsonl(raw, name, optional = false) {
    if (raw == null && optional) return [];
    if (typeof raw !== "string") throw new Error("Missing " + name);
    return raw.split(/\r?\n/).filter(l => l.trim()).map((line, i) => {
      let x;
      try { x = JSON.parse(line); } catch (_) { throw new Error("Invalid " + name + " line " + (i + 1)); }
      if (!x || typeof x !== "object" || Array.isArray(x)) throw new Error("Invalid " + name + " row");
      return x;
    });
  }

  function parseConversation(raw) {
    const rows = parseJsonl(raw, SOURCE);
    if (!rows.length) throw new Error("Empty conversation");
    const ids = new Set(), orders = new Set();
    for (const r of rows) {
      if (typeof r.message_id !== "string" || !r.message_id || ids.has(r.message_id) ||
          !Number.isFinite(r.order) || orders.has(r.order) ||
          typeof r.content !== "string" || !["author", "assistant", "external"].includes(r.speaker))
        throw new Error("Invalid or duplicate message identity/order");
      ids.add(r.message_id); orders.add(r.order);
    }
    return rows.sort((a, b) => a.order - b.order);
  }

  function sorted(value) {
    if (Array.isArray(value)) return value.map(sorted);
    if (value && typeof value === "object")
      return Object.fromEntries(Object.keys(value).sort().filter(k => value[k] !== undefined).map(k => [k, sorted(value[k])]));
    return value;
  }
  const canonical = value => JSON.stringify(sorted(value));
  const encoder = new TextEncoder();
  async function hash(algorithm, bytes) {
    const digest = await globalThis.crypto.subtle.digest(algorithm, bytes);
    return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
  }
  const sha256 = value => hash("SHA-256", encoder.encode(canonical(value)));
  async function attachmentBlob(base64) {
    const bytes = Uint8Array.from(atob(base64), ch => ch.charCodeAt(0));
    const header = encoder.encode("blob " + bytes.length + "\0");
    const data = new Uint8Array(header.length + bytes.length);
    data.set(header); data.set(bytes, header.length);
    return hash("SHA-1", data);
  }

  // The extension inserts these exact markers at the message boundary. Only
  // remove a complete marker block agreeing with the recorded attachment
  // descriptors. The full unmodified content remains in capture_fingerprint.
  function marker(a) {
    const tail = a.file ? (a.name ? "：" + a.name + " → " + a.file : "：" + a.file)
      : (a.name ? "：" + a.name : "") + (a.missing ? "（未取得原檔）" : "");
    return a.kind === "generated_image" ? "[AI 生成的圖片" + tail + "]"
      : a.kind === "image" ? "[圖片" + tail + "]"
      : "[附件" + (tail || "：未知檔名") + "]";
  }
  function textOnly(row) {
    const attachments = Array.isArray(row.attachments) ? row.attachments : [];
    if (!attachments.length) return row.content;
    const block = attachments.map(marker).join("\n");
    if (row.content === block) return "";
    if (row.speaker === "author" && row.content.startsWith(block + "\n\n"))
      return row.content.slice(block.length + 2);
    if (row.speaker !== "author" && row.content.endsWith("\n\n" + block))
      return row.content.slice(0, -block.length - 2);
    return row.content;
  }

  // Execution diagnostics, local stage revision and capture timestamp are not
  // material differences in the snapshot. Other fields, including warnings,
  // attachment manifests, source links, selected-message and branch info, remain.
  function materialMetadata(raw) {
    if (typeof raw !== "string") return null;
    return raw.split(/\r?\n/).filter(l =>
      !/^\s*(?:source_revision|message_id_counter|captured_at|extension_version|method|mode|strategy|cleaning|api_fallback_reason|auto_scroll|source_probe|visuals):/.test(l))
      .join("\n").trim();
  }

  async function describeSnapshot(raw, metadata, consultedRaw, attachmentHashes, row) {
    const messages = parseConversation(raw);
    const meta = metadataInfo(metadata);
    const consulted = parseJsonl(consultedRaw, CONSULTED, true);
    const msgIndex = new Map(messages.map((m, i) => [m.message_id, i]));
    if (consulted.some(c => !msgIndex.has(c.message_id) || !Array.isArray(c.sources))) throw new Error("Unresolved consulted source message");
    const consultedCounts = new Map();
    for (const c of consulted) {
      if (consultedCounts.has(c.message_id)) throw new Error("Duplicate consulted source record");
      consultedCounts.set(c.message_id,c.sources.length);
    }
    if (messages.some(m => Number.isInteger(m.consulted_sources) &&
        m.consulted_sources !== (consultedCounts.get(m.message_id) || 0)))
      throw new Error("Missing or incomplete declared consulted-source records");
    const attachments = new Map(attachmentHashes);
    for (const m of messages) for (const a of m.attachments || []) {
      if (a.file && !attachments.has(a.file)) throw new Error("Missing declared attachment blob");
    }
    const text = messages.map(m => [m.speaker, textOnly(m)]);
    const payload = messages.map(m => {
      const { message_id, order, ...rest } = m;
      return { ...rest, platform_message_id: m.platform_message_id || null, timestamp: m.timestamp || null };
    });
    const consultedMaterial = consulted.map(c => {
      const { message_id, ...rest } = c;
      return [msgIndex.get(message_id), rest];
    });
    const hasMetadata = typeof metadata === "string";
    const warnings = Array.isArray(row?.warnings) ? row.warnings : [];
    return {
      messages, text, metadataKnown: hasMetadata,
      complete: hasMetadata && meta.completeEvidence && !meta.partial && !warnings.length,
      source_revision: meta.source_revision,
      content_fingerprint: await sha256(text),
      capture_fingerprint: hasMetadata ? await sha256({
        messages: payload,
        consulted: consultedMaterial,
        attachments: [...attachments].sort((a,b) => a[0].localeCompare(b[0])),
        metadata: materialMetadata(metadata),
        warnings: [...warnings].sort()
      }) : null,
      attachments,
      counts: {
        saved: messages.flatMap(m => m.attachments || []).filter(a => a.file).length,
        missing: messages.flatMap(m => m.attachments || []).filter(a => a.missing).length,
        sources: messages.reduce((n,m) => n + (m.sources || []).length, 0),
        consulted: consulted.reduce((n,c) => n + c.sources.length, 0),
        known_times: messages.filter(m => !!m.timestamp).length,
        known_ids: messages.filter(m => !!m.platform_message_id).length
      }
    };
  }

  function equalText(a, b) { return a[0] === b[0] && a[1] === b[1]; }
  function identityConflict(old, next, limit = Math.min(old.messages.length, next.messages.length)) {
    for (let i = 0; i < limit; i++) {
      const a = old.messages[i].platform_message_id, b = next.messages[i].platform_message_id;
      if (a && b && a !== b) return true;
    }
    return false;
  }
  function classify(old, next) {
    if (!old) return { kind: "uncertain", contentChanged: null, reason: "No comparable earlier payload" };
    const sameText = old.content_fingerprint === next.content_fingerprint;
    const conflict = identityConflict(old, next);
    if (old.capture_fingerprint && next.capture_fingerprint && old.capture_fingerprint === next.capture_fingerprint)
      return { kind: "identical", contentChanged: false, reason: "Material capture fingerprints match" };
    if (sameText && !conflict) {
      const c0 = old.counts, c1 = next.counts;
      const noLoss = ["saved", "sources", "consulted", "known_times", "known_ids"].every(k => c1[k] >= c0[k]) && c1.missing <= c0.missing &&
        [...old.attachments].every(([p, blob]) => next.attachments.get(p) === blob);
      const gain = ["saved", "sources", "consulted", "known_times", "known_ids"].some(k => c1[k] > c0[k]) ||
        c1.missing < c0.missing || next.attachments.size > old.attachments.size;
      return noLoss && gain && old.metadataKnown && next.metadataKnown
        ? { kind: "enriched", contentChanged: false, reason: "Unchanged message text; additional recovered capture material" }
        : { kind: "capture_change", contentChanged: false, reason: "Unchanged message text; capture material/metadata differs or is unavailable" };
    }
    // Captures with scroll gaps, intentional message selection, unknown
    // completeness, etc. cannot establish deletion or append semantics.
    if (!old.complete || !next.complete)
      return { kind: "uncertain", contentChanged: true, reason: "Text or known message identities differ, but capture completeness is uncertain" };
    if (next.text.length > old.text.length && !conflict &&
        old.text.every((m, i) => equalText(m, next.text[i])))
      return { kind: "appended", contentChanged: true, reason: "Complete earlier text is an unchanged prefix of the new capture" };
    return { kind: "edited_or_branched", contentChanged: true, reason: "Complete observed snapshots differ outside an unchanged prefix; exact cause not inferred" };
  }

  function messageMap(old, next) {
    if (!old) return [];
    const result = [], used = new Set();
    const unique = (arr, fn) => {
      const m = new Map();
      for (const item of arr) { const k = fn(item); if (k) m.set(k, m.has(k) ? null : item); }
      return m;
    };
    const prior = unique(old.messages, m => m.platform_message_id);
    const current = unique(next.messages, m => m.platform_message_id);
    const priorText = unique(old.messages, m => canonical([m.speaker, textOnly(m)]));
    const nextText = unique(next.messages, m => canonical([m.speaker, textOnly(m)]));
    let prefix = old.complete && next.complete;
    for (let i = 0; i < next.messages.length; i++) {
      const n = next.messages[i], p = old.messages[i];
      if (!p || !equalText(old.text[i], next.text[i]) ||
          (p.platform_message_id && n.platform_message_id && p.platform_message_id !== n.platform_message_id))
        prefix = false;
      const platformOld = n.platform_message_id && current.get(n.platform_message_id) === n
        ? prior.get(n.platform_message_id) : null;
      let match = platformOld && platformOld.speaker === n.speaker ? platformOld : null;
      let basis = "unique_platform_message_id";
      if (!match && prefix && (!n.platform_message_id || !p.platform_message_id)) {
        const t = canonical([n.speaker, textOnly(n)]);
        if (priorText.get(t) === p && nextText.get(t) === n) { match = p; basis = "unique_unchanged_prefix_text_candidate"; }
      }
      if (!match || used.has(match.message_id)) continue;
      used.add(match.message_id);
      result.push({
        message_id: n.message_id,
        prior_message_id: match.message_id,
        basis,
        equal_content: n.content === match.content,
        equal_text_without_attachment_markers: textOnly(n) === textOnly(match)
      });
    }
    return result;
  }

  const regular = e => e && e.type === "blob" && (e.mode === "100644" || e.mode === "100755");
  function isOccupied(tree, folder) {
    return tree.some(e => e.path === folder.slice(0,-1) || e.path.startsWith(folder) ||
      (e.type === "blob" && folder.startsWith(e.path + "/")));
  }
  function flags(tree, folder) {
    const paths = new Set(tree.filter(e => regular(e) && e.path.startsWith(folder)).map(e => e.path.slice(folder.length)));
    return {
      has_outline: paths.has("outline.json"), has_outline_ai: paths.has("outline.ai.json"),
      has_state: paths.has("state.yaml"), has_analysis: [...paths].some(p => p.startsWith("analysis/")),
      has_digest_ai: paths.has("digest.ai.json")
    };
  }
  function sortSnapshots(a, b) {
    const ta = Date.parse(a.captured_at || ""), tb = Date.parse(b.captured_at || "");
    // Unknown timestamps must not outrank explicitly dated captures.
    return (Number.isFinite(ta) ? ta : -Infinity) - (Number.isFinite(tb) ? tb : -Infinity) ||
      (a.capture_revision || 0) - (b.capture_revision || 0) || a.folder.localeCompare(b.folder);
  }
  function recordFor(folder, row, meta, tree, identity) {
    const r = row || {};
    const positive = n => Number.isInteger(n) && n > 0 ? n : null;
    return {
      folder, source_path: folder + SOURCE, metadata_path: folder + META,
      conversation_key: identity,
      title: r.title || meta.title || null,
      ...(r.url && identity ? { url: r.url } : {}),
      captured_at: r.captured_at || meta.captured_at || null,
      messages: Number.isInteger(r.messages) ? r.messages : null,
      capture_revision: positive(r.capture_revision),
      content_revision: positive(r.content_revision),
      content_fingerprint: r.content_fingerprint || null,
      capture_fingerprint: r.capture_fingerprint || null,
      recapture_kind: r.recapture_kind || null,
      source_revision_at_capture: positive(r.source_revision_at_capture),
      snapshot_path: tree.some(e => regular(e) && e.path === folder + SNAPSHOT) ? folder + SNAPSHOT : null,
      ...(r.compared_to ? { compared_to: r.compared_to } : {}),
      ...flags(tree, folder),
      ...(r.retrieval_excerpt_version ? { retrieval_excerpt_version: r.retrieval_excerpt_version, retrieval_excerpt: r.retrieval_excerpt } : {}),
      ...(r.preview_questions ? { preview_questions: r.preview_questions } : {}),
      warnings: Array.isArray(r.warnings) ? r.warnings : [],
      indexed_capture: !!row
    };
  }

  async function collectRecords(rows, tree, read) {
    const byFolder = new Map(), records = [], missing = [];
    const invalidIndexFolders = [];
    for (const row of rows) {
      const path = safeFolder(row.folder);
      if (!path) { invalidIndexFolders.push(row.folder ?? null); continue; }
      if (!byFolder.has(path)) byFolder.set(path, []);
      byFolder.get(path).push(row);
    }
    const folders = new Set(tree.filter(e => regular(e) && e.path.endsWith("/" + SOURCE))
      .map(e => e.path.slice(0, -SOURCE.length)));
    for (const folder of [...folders].sort()) {
      const candidates = byFolder.get(folder) || [];
      let identity = null, meta = {}, row = candidates.at(-1) || null;
      if (row) {
        const ids = candidates.map(rowIdentity);
        if (ids[0] && ids.every(id => id === ids[0])) identity = ids[0];
        // Conflicting or unverified index rows remain unresolved; do not infer
        // identity from folder names, partial IDs, or a competing record.
      } else {
        meta = metadataInfo(await read(folder + META));
        identity = meta.conversation_key;
      }
      records.push(recordFor(folder, row, meta, tree, identity));
    }
    for (const folder of byFolder.keys()) if (!folders.has(folder)) missing.push(folder);
    return { records, missing_index_folders: missing.sort(), invalid_index_folders: invalidIndexFolders };
  }

  function buildCatalog(collection) {
    const groups = new Map(), unresolved = [];
    for (const record of collection.records) {
      if (!record.conversation_key) { unresolved.push(record); continue; }
      if (!groups.has(record.conversation_key)) groups.set(record.conversation_key, []);
      groups.get(record.conversation_key).push(record);
    }
    return {
      format: FORMAT, version: 1, generated: true,
      conversations: [...groups].sort((a,b) => a[0].localeCompare(b[0])).map(([conversation_key, snapshots]) => ({
        conversation_key,
        snapshots: snapshots.sort(sortSnapshots),
        most_recent_recorded_folder: snapshots.at(-1).folder
      })),
      unresolved_workspaces: unresolved.sort((a,b) => a.folder.localeCompare(b.folder)),
      missing_index_folders: collection.missing_index_folders,
      invalid_index_folders: collection.invalid_index_folders
    };
  }
  const escapeMd = s => String(s ?? "").replace(/[\r\n]+/g," ").replace(/\|/g,"\\|").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  function catalogMarkdown(catalog) {
    const lines = [MARKER, "# 對話總索引 · Conversation catalog", "",
      "程式產生的查找入口；不代表使用者確認、分析完成，或哪份擷取一定最完整。舊版本與標記都保留。", "",
      "Generated discovery view, not author approval or a claim of analysis completeness. See conversation-catalog.json.", "",
      "| Conversation key | Snapshot folder | Title | Messages | Capture / content revision | Recorded files |",
      "| --- | --- | --- | --- | --- | --- |"];
    const add = (k,r) => {
      const labels = ["has_outline","has_outline_ai","has_state","has_analysis","has_digest_ai"].filter(f => r[f]).map(f => f.slice(4)).join(", ");
      const folderUrl = "../" + r.folder.split("/").filter(Boolean).map(encodeURIComponent).join("/") + "/";
      lines.push("| " + escapeMd(k) + " | [" + escapeMd(r.folder).replace(/\[/g,"\\[").replace(/\]/g,"\\]") + "](" + folderUrl + ") | " +
        escapeMd(r.title) + " | " + (r.messages ?? "?") + " | " + (r.capture_revision ?? "?") + " / " + (r.content_revision ?? "?") +
        " | " + labels + " |");
    };
    for (const g of catalog.conversations) for (const r of g.snapshots) add(g.conversation_key,r);
    for (const r of catalog.unresolved_workspaces) add("unresolved · 未確認身分",r);
    if (catalog.missing_index_folders.length || catalog.invalid_index_folders.length)
      lines.push("", "捕獲紀錄中有遺失或無效路徑；詳見 JSON。這些項目不是已存在的工作區。");
    return lines.join("\n") + "\n";
  }
  function catalogFiles(catalog) {
    return [
      { path: CATALOG_JSON, content: JSON.stringify(catalog,null,2) + "\n" },
      { path: CATALOG_MD, content: catalogMarkdown(catalog) }
    ];
  }

  async function incomingSnapshot(files, entry) {
    const map = new Map();
    for (const f of files) {
      if (!f || typeof f.path !== "string" || !f.path.startsWith("source/") ||
          !safeFolder(f.path) || map.has(f.path) || f.path === SNAPSHOT)
        throw new Error("Invalid capture source path");
      map.set(f.path,f);
    }
    const attachments = [];
    for (const f of files.filter(f => f.path.startsWith("source/attachments/"))) {
      if (typeof f.base64 !== "string") throw new Error("Attachment requires actual bytes");
      attachments.push([f.path.slice("source/".length), await attachmentBlob(f.base64)]);
    }
    if (typeof map.get(META)?.content !== "string") throw new Error("Capture metadata is required");
    return describeSnapshot(map.get(SOURCE)?.content, map.get(META)?.content, map.get(CONSULTED)?.content,
      attachments, entry);
  }
  async function existingSnapshot(record, tree, read) {
    const folder = record.folder, byPath = new Map(tree.map(e => [e.path,e]));
    const get = async path => regular(byPath.get(folder + path)) ? read(folder + path) : null;
    const attachments = tree.filter(e => regular(e) && e.path.startsWith(folder + "source/attachments/"))
      .map(e => [e.path.slice((folder+"source/").length),e.sha]);
    if (attachments.some(([,sha]) => typeof sha !== "string" || !/^[0-9a-f]{40}$/i.test(sha)))
      throw new Error("Unknown existing attachment bytes");
    return describeSnapshot(await get(SOURCE),await get(META),await get(CONSULTED),attachments,record);
  }

  async function plan({ entry, sourceFiles, workspace, rows, tree, read, parentSha }) {
    const preferred = safeFolder(entry.folder);
    if (!preferred) throw new Error("Invalid capture folder");
    const identity = rowIdentity(entry);
    const incoming = await incomingSnapshot(sourceFiles,entry);
    const collection = await collectRecords(rows,tree,read);
    const group = collection.records.filter(r => identity && r.conversation_key === identity).sort(sortSnapshots);
    const latest = group.at(-1) || null;
    const preferredRecord = collection.records.find(r => r.folder === preferred);
    // An explicitly selected name owned by another/unresolved conversation is
    // not permission to silently rename, or to write below another workspace.
    if (isOccupied(tree,preferred) && (!identity || !preferredRecord || preferredRecord.conversation_key !== identity))
      throw new Error("目標資料夾已存在，但無法確認是同一對話。為保護既有資料，請選不同的討論編號。");
    const snapshots = new Map();
    // Compare actual archived payload at this commit, never trust a legacy count
    // or cached fingerprint as evidence that attachment bytes are identical.
    for (const r of [...group].reverse()) {
      try { snapshots.set(r.folder,await existingSnapshot(r,tree,read)); }
      catch (_) { snapshots.set(r.folder,null); }
    }
    const priorPayload = latest ? snapshots.get(latest.folder) : null;
    const comparison = identity ? (latest ? classify(priorPayload,incoming)
      : {kind:"initial",contentChanged:null,reason:"First verified archive of this identity"})
      : {kind:"uncertain",contentChanged:null,reason:"Conversation identity could not be verified"};

    // Reuse an exact archived snapshot even if it is older than the most
    // recently recorded one. Treat this as a result, not a new capture event.
    // Reusing an inbox snapshot does not manufacture six-stage state: report
    // workspace_pending when the caller requested analysis workspace creation.
    const exact = [...group].reverse().find(r => {
      const p = snapshots.get(r.folder);
      return p?.capture_fingerprint && p.capture_fingerprint === incoming.capture_fingerprint;
    });
    if (exact) {
      return {
        reused: true, folder: exact.folder, entry: [...rows].reverse().find(r => safeFolder(r.folder) === exact.folder) || exact,
        recapture_kind: "identical", matched_older_snapshot: !!latest && latest.folder !== exact.folder,
        latest_folder: latest?.folder || exact.folder, workspace_pending: !!workspace && !exact.has_state,
        files: [], rows, catalog: buildCatalog(collection)
      };
    }

    const prefix = preferred.slice(0,preferred.lastIndexOf("/",preferred.length - 2)+1);
    if (tree.some(e => e.type === "blob" && prefix.startsWith(e.path + "/")))
      throw new Error("Capture path clashes with a file");
    let folder = preferred, suffix = 1;
    while (isOccupied(tree,folder)) folder = preferred.slice(0,-1) + "-r" + (++suffix) + "/";
    const max = field => Math.max(0,...group.map(r => r[field] || 0));
    const captureRevision = identity ? max("capture_revision") + 1 : null;
    const contentRevision = identity ? Math.max(1,max("content_revision") + (comparison.contentChanged === false && max("content_revision") ? 0 : 1)) : null;
    const compared = latest ? {
      folder: latest.folder, commit: parentSha, source_revision: priorPayload?.source_revision ?? null,
      capture_revision: latest.capture_revision, content_revision: latest.content_revision,
      capture_fingerprint: priorPayload?.capture_fingerprint || null,
      content_fingerprint: priorPayload?.content_fingerprint || null
    } : null;
    const snapshot = {
      format: SNAPSHOT_FORMAT, version: 1, conversation_key: identity,
      capture_revision: captureRevision, content_revision: contentRevision,
      capture_fingerprint: incoming.capture_fingerprint, content_fingerprint: incoming.content_fingerprint,
      recapture_kind: comparison.kind,
      comparison_reason: comparison.reason,
      content_changed: comparison.contentChanged,
      compared_to: compared,
      // Map identifies a possible correspondent, not transferable approval or
      // equivalent text. Local IDs and older source files are untouched.
      message_identity_map: priorPayload ? messageMap(priorPayload,incoming) : []
    };
    const newEntry = {
      ...entry, folder, conversation_key: identity,
      capture_revision: captureRevision, content_revision: contentRevision,
      capture_fingerprint: incoming.capture_fingerprint, content_fingerprint: incoming.content_fingerprint,
      recapture_kind: snapshot.recapture_kind, source_revision_at_capture: incoming.source_revision,
      compared_to: compared
    };
    const allFiles = sourceFiles.map(f => ({...f,path:folder + f.path})).concat([
      {path:folder + SNAPSHOT,content:JSON.stringify(snapshot,null,2)+"\n"}
    ]);
    if (workspace) allFiles.push(...workspace(folder));
    const updatedTree = tree.concat(allFiles.map(f => ({path:f.path,type:"blob",mode:"100644"})));
    collection.records.push(recordFor(folder,newEntry,{},updatedTree,identity));
    return {
      reused: false, folder, entry: newEntry, snapshot, recapture_kind: snapshot.recapture_kind,
      matched_older_snapshot: false, latest_folder: folder, workspace_pending: false, files: allFiles,
      rows: rows.concat([newEntry]), catalog: buildCatalog(collection)
    };
  }

  function assertOwnedCatalog(path, raw) {
    if (raw == null) return;
    if (path === CATALOG_MD && raw.startsWith(MARKER)) return;
    if (path === CATALOG_JSON) {
      try { if (JSON.parse(raw).format === FORMAT && JSON.parse(raw).generated === true) return; } catch (_) {}
    }
    throw new Error("Generated index path already contains an unrecognized file: " + path);
  }

  return { CATALOG_JSON,CATALOG_MD,SNAPSHOT,FORMAT,MARKER,rowIdentity,urlIdentity,safeFolder,metadataInfo,
    parseJsonl,parseConversation,textOnly,describeSnapshot,classify,messageMap,collectRecords,buildCatalog,
    catalogFiles,assertOwnedCatalog,plan,attachmentBlob };
})();
if (typeof module !== "undefined" && module.exports) module.exports = ATCaptureRevision;
