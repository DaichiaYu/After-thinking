'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'capture.js'), 'utf8');
const helpers = vm.runInNewContext(src.match(/\/\/ <source-links>([\s\S]*?)\/\/ <\/source-links>/)[1] +
  '\n({ makeSources, sourceUrlKey, chatgptRefIndex });', { URL });
const plain = (x) => JSON.parse(JSON.stringify(x));
const entry = (url, ref = 'turn0search0') => ({ url, title: url, ref_id: ref });
const node = (id, role, text = '', metadata = {}) => ({ id, message: {
  id, author: { role }, content: { content_type: 'text', parts: [text] }, metadata
} });
const search = (id, entries) => node(id, 'tool', '', { search_result_groups: [{ entries }] });
const answer = (id, text, entries) => node(id, 'assistant', text,
  entries ? { content_references: [{ type: 'grouped_webpages', items: entries }] } : {});
async function capture(nodes, extra = []) {
  const mapping = {};
  nodes.forEach((n, i) => { mapping[n.id] = { ...n, parent: i ? nodes[i - 1].id : null, children: nodes[i + 1] ? [nodes[i + 1].id] : [] }; });
  extra.forEach((n) => { mapping[n.id] = n; });
  const conv = { mapping, current_node: nodes.at(-1).id };
  const api = vm.runInNewContext(src + '\n({ captureViaApi, buildJsonl, buildConsultedJsonl, countSources, readableSourceLines, buildMetadata });', {
    URL, document: { title: 'Synthetic citation regression' },
    location: { pathname: '/c/00000000-0000-0000-0000-000000000000', href: 'https://chatgpt.com/c/00000000-0000-0000-0000-000000000000' },
    fetch: async (url) => ({ ok: true, status: 200, json: async () => url === '/api/auth/session' ? { accessToken: 'fixture' } : plain(conv) })
  });
  const page = await api.captureViaApi('chatgpt');
  assert.equal(page.api.ok, true, JSON.stringify(page.api));
  return { page: plain(page), api };
}

test('same-turn answers resolve their own metadata before merging; later search cannot rewrite earlier citations', async () => {
  const { page } = await capture([
    node('u', 'user', 'Compare'), search('t1', [entry('https://a.example/')]),
    answer('a1', 'First<Cite ref="turn0search0"/>'),
    search('t2', [entry('https://b.example/')]),
    answer('a2', 'Second<Cite ref="turn0search0"/>', [entry('https://b.example/')])
  ]);
  assert.equal(page.items.length, 2);
  assert.equal(page.items[1].content, 'First[來源 1]\n\nSecond[來源 2]');
  assert.deepEqual(page.items[1].sources.map((s) => s.url), ['https://a.example/', 'https://b.example/']);
  assert.equal(page.api.source_refs.unresolved, 0);
  assert.equal(page.items[1].consulted, undefined);
});

test('same-turn collision is ambiguous, retains provenance in JSONL and cannot report unresolved=0', async () => {
  const { page, api } = await capture([
    node('u', 'user', 'Compare'), search('t1', [entry('https://a.example/')]), search('t2', [entry('https://b.example/')]),
    answer('a', 'Result<Cite ref="turn0search0"/>')
  ]);
  const a = page.items[1];
  assert.equal(a.content, 'Result[來源：對應有歧義]');
  assert.equal(a.sources, undefined);
  assert.equal(a.consulted.length, 2);
  assert.equal(page.api.source_refs.ambiguous, 1);
  assert.equal(page.api.source_refs.unresolved, 1);
  assert.equal(api.countSources(page.items).unresolved, 1);
  const issue = JSON.parse(api.buildJsonl(page.items).trim().split('\n')[1]).source_issues[0];
  assert.equal(issue.ref_id, 'turn0search0');
  assert.equal(issue.platform_message_id, 'a');
  assert.deepEqual(issue.candidates.map((x) => x.node_id), ['t1', 't2']);
  assert.ok(issue.candidates.every((x) => x.path === 'metadata.search_result_groups[0].entries[0]'));
  assert.match(api.readableSourceLines(a).join('\n'), /source_issues/);
});

test('conflicting explicit answer metadata is not resolved by picking first or last', async () => {
  const { page } = await capture([node('u', 'user', 'Compare'),
    answer('a', '<Cite ref="turn0search0"/>', [entry('https://a.example/'), entry('https://b.example/')])]);
  assert.equal(page.items[1].sources, undefined);
  assert.equal(page.items[1].source_issues[0].reason, 'ambiguous');
});

test('matched_text can explicitly bind a Cite tag to its URL', async () => {
  const tag = '<Cite ref="turn0search0"/>';
  const { page } = await capture([node('u', 'user', 'Compare'), search('t', [entry('https://wrong.example/')]),
    node('a', 'assistant', 'Bound' + tag, { content_references: [{ type: 'webpage', matched_text: tag, url: 'https://bound.example/' }] })]);
  assert.equal(page.items[1].sources[0].url, 'https://bound.example/');
  assert.equal(page.items[1].content, 'Bound[來源 1]');
});

test('future search results do not backfill an earlier answer', async () => {
  const { page } = await capture([node('u', 'user', 'Compare'), answer('a1', 'Early<Cite ref="turn0search0"/>'),
    search('later', [entry('https://later.example/')]), answer('a2', 'Later<Cite ref="turn0search0"/>')]);
  assert.equal(page.items[1].content, 'Early[來源：未取得網址]\n\nLater[來源 1]');
  assert.equal(page.items[1].source_issues[0].platform_message_id, 'a1');
  assert.equal(page.api.source_refs.other_turn, 0);
});

test('other turns and abandoned branches never supply a missing citation', async () => {
  const { page } = await capture([node('u1', 'user', 'One'), search('t1', [entry('https://old.example/')]),
    answer('a1', 'One<Cite ref="turn0search0"/>'), node('u2', 'user', 'Two'),
    answer('a2', 'Two<Cite refs={["turn0search0","turn0search9"]}/>')],
    [search('abandoned', [entry('https://abandoned.example/', 'turn0search9')])]);
  assert.equal(page.items[3].sources, undefined);
  assert.equal(page.api.source_refs.other_turn, 1);
  assert.equal(page.api.source_refs.unresolved, 2);
  assert.equal(JSON.stringify(page).includes('abandoned.example'), false);
});

test('mixed successful, ambiguous and missing refs each remain visible', async () => {
  const { page } = await capture([node('u', 'user', 'Compare'),
    search('t', [entry('https://a.example/'), entry('https://b.example/'), entry('https://ok.example/', 'turn0search1')]),
    answer('a', '<Cite refs={["turn0search1","turn0search0","turn0search9"]}/>')]);
  assert.equal(page.items[1].content, '[來源 1][來源：對應有歧義][來源：未取得網址]');
  assert.equal(page.api.source_refs.unresolved, 2);
});

test('the three tracked citations are excluded from consulted while More results survive', async () => {
  const cited = ['https://www.langchain.com/blog/knowledge-factory?from=bd_signal', 'https://arxiv.org/abs/2604.15877', 'https://arxiv.org/abs/2605.12978'];
  const more = ['https://www.langchain.com/blog/from-tasks-to-goals?from=bd_signal', 'https://www.langchain.com/blog/series-c', 'https://www.blog.langchain.com/content/files/camel.pdf'];
  const entries = cited.map((url, i) => entry(url + (url.includes('?') ? '&' : '?') + 'utm_source=chatgpt.com', 'turn0search' + i))
    .concat(more.map((url, i) => entry(url, 'turn0search' + (i + 3))));
  const { page, api } = await capture([node('u', 'user', 'Search'), search('t', entries),
    answer('a', '<Cite refs={["turn0search0","turn0search1","turn0search2"]}/>', cited.map((url, i) => entry(url, 'turn0search' + i)))]);
  assert.deepEqual(page.items[1].sources.map((s) => s.url), cited);
  assert.deepEqual(page.items[1].consulted.map((s) => s.url), more);
  assert.equal(JSON.parse(api.buildConsultedJsonl(page.items)).sources.length, 3);
  assert.equal(page.api.source_refs.unresolved, 0);
  assert.match(api.buildMetadata(2, 2, 'chatgpt', page, 'manual_click'), /extension_version: "0.9.4"/);
});

test('registry deduplicates in either insertion order and promotes consulted sources without losing titles', () => {
  for (const trackedFirst of [false, true]) {
    const base = 'https://example.com/p?from=bd_signal#section';
    const tracked = 'https://example.com/p?utm_source=chatgpt.com&from=bd_signal#section';
    const reg = helpers.makeSources();
    reg.add(trackedFirst ? tracked : base, 'Saved title', false);
    reg.add(trackedFirst ? base : tracked, null, false);
    assert.equal(reg.extra.length, 1);
    assert.equal(reg.add(base, null, true), 1);
    assert.equal(reg.list[0].title, 'Saved title');
    assert.equal(reg.extra.length, 0);
    assert.equal(reg.add(tracked, null, true), 1);
    assert.equal(reg.list.length, 1);
  }
});

test('deduplication preserves meaningful queries, fragments and non-ChatGPT campaign values', () => {
  const reg = helpers.makeSources();
  ['https://example.com/?id=1', 'https://example.com/?id=2', 'https://example.com/?id=1#part',
    'https://example.com/?id=1&utm_source=newsletter'].forEach((url) => reg.add(url, null, true));
  assert.equal(reg.list.length, 4);
  assert.equal(helpers.sourceUrlKey('javascript:alert(1)'), null);
  const idx = helpers.chatgptRefIndex({}, [search('t', [entry('https://example.com/?id=1'), entry('https://example.com/?id=1&utm_source=chatgpt.com')])]);
  assert.equal(idx.conflicts.size, 0);
  assert.equal(idx.map.turn0search0.url, 'https://example.com/?id=1');
});
