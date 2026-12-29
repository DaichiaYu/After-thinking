const assert = require("node:assert/strict");
const AT = require("../capture-revisions.js");
const id = "11111111-1111-4111-8111-111111111111";
const url = "https://chatgpt.com/c/" + id;
const key = "chatgpt:" + id;
const folder = "discussions/example/";
let revisionTime = 0;
const row = (i,speaker,content,extra={}) => ({
  message_id: "msg-" + String(i).padStart(6,"0"), order:i*10, speaker, content,
  timestamp:null, platform_message_id:"p-" + i,...extra
});
const base = [row(1,"author","Question"),row(2,"assistant","Answer")];
const meta = (opts={}) => [
  "source_revision: 1","source_type: conversation","capture:","  method: extension",
  "  mode: "+(opts.mode || "manual_click"),
  "  platform: chatgpt","  captured_at: "+JSON.stringify(opts.time || "2026-12-23T01:00:00Z"),
  "  extension_version: "+JSON.stringify(opts.version || "0.9.3"),
  "  source_url: "+JSON.stringify(url),"  page_title: "+JSON.stringify("Fixture"),
  "  items_excluded_by_user: "+(opts.partial ? 1 : 0),"  items_still_truncated: 0",
  "  auto_scroll: "+(opts.partial ? "{down_steps: 1, gaps: 1, timed_out: false}" : "null")
].join("\n")+"\n";
const source = (messages,opts={},attachments=[],consulted=null) => [
  {path:"source/conversation.jsonl",content:messages.map(m=>JSON.stringify(m)).join("\n")+"\n"},
  {path:"source/metadata.yaml",content:meta(opts)},...attachments,
  ...(consulted == null ? [] : [{path:"source/consulted-sources.jsonl",content:consulted}])
];
const workspace = f => [{path:f+"state.yaml",content:"source:\n  revision: 1\n"},{path:f+"corrections.yaml",content:"corrections: []"}];
function entry(overrides={}) {return {
  platform:"chatgpt", conversation_id:id, url, folder, title:"Fixture",
  captured_at:new Date(Date.UTC(2026,11,23,0,revisionTime++)).toISOString(),
  messages:2,warnings:[],...overrides
};}
const store = new Map(), index = [];
async function tree() {
  return Promise.all([...store].map(async ([path,f]) => ({
    path,type:"blob",mode:"100644",sha:f.base64 !== undefined ? await AT.attachmentBlob(f.base64) : "0".repeat(40)
  })));
}
async function plan(e,files,ws=workspace,rows=index) {
  return AT.plan({entry:e,sourceFiles:files,workspace:ws,rows,tree:await tree(),
    read:async path=>store.get(path)?.content ?? null,parentSha:"head-test"});
}
function commit(p) {
  for(const f of p.files) {
    assert.ok(!store.has(f.path),"Unexpected overwrite: "+f.path);
    store.set(f.path,f);
  }
  index.splice(0,index.length,...p.rows);
}
(async()=>{
  assert.equal(AT.rowIdentity({platform:"chatgpt",conversation_id:id,url}),key);
  assert.equal(AT.rowIdentity({platform:"chatgpt",conversation_id:id,url:"https://evil.example/c/"+id}),null);
  assert.equal(AT.rowIdentity({platform:"chatgpt",conversation_id:id.slice(0,8)}),null);
  assert.equal(AT.urlIdentity("https://chatgpt.com/g/g-p-project/c/"+id),key);
  assert.equal(AT.urlIdentity("https://chatgpt.com/share/"+id),null);
  assert.equal(AT.safeFolder("discussions/../elsewhere/"),null);
  assert.equal(AT.safeFolder("a\\b/"),null);

  // Existing hand-made workspace lacks platform identity; an indexed legacy
  // copy with canonical URL and ID is represented without invented revisions.
  store.set("discussions/old-manual/source/conversation.jsonl",{content:"{}"});
  store.set("discussions/old-manual/source/metadata.yaml",{content:"discussion_title: Old Manual\nsource_revision: 2\n"});
  store.set("discussions/old-manual/outline.json",{content:"keep manual outline"});
  const first = await plan(entry(),source(base));
  assert.equal(first.recapture_kind,"initial");
  assert.equal(first.entry.conversation_key,key);
  assert.equal(first.entry.capture_revision,1);
  assert.equal(first.entry.content_revision,1);
  assert.equal(first.snapshot.source_revision,undefined,"Local source_revision remains independent");
  assert.equal(first.catalog.unresolved_workspaces[0].folder,"discussions/old-manual/");
  commit(first);
  store.set(folder+"outline.json",{content:"preserve original"});
  const oldFiles = [...store.keys()];
  // A changed timestamp/extension version but identical material is a no-op.
  const same = await plan(entry(),source(base,{time:"2026-12-24",version:"0.9.5"}));
  assert.equal(same.reused,true); assert.equal(same.folder,folder);
  assert.equal(same.files.length,0);
  assert.equal(same.catalog.conversations[0].snapshots[0].has_outline,true);
  for(const path of oldFiles) assert.ok(store.has(path));

  const appendedMsgs = [...base,row(3,"author","Follow-up")];
  const appended = await plan(entry({messages:3}),source(appendedMsgs));
  assert.equal(appended.recapture_kind,"appended");
  assert.equal(appended.folder,"discussions/example-r2/");
  assert.equal(appended.entry.capture_revision,2);
  assert.equal(appended.entry.content_revision,2);
  assert.equal(appended.snapshot.message_identity_map.length,2);
  assert.ok(appended.snapshot.message_identity_map.every(m=>m.basis==="unique_platform_message_id"));
  commit(appended);
  const oldAgain = await plan(entry(),source(base));
  assert.equal(oldAgain.matched_older_snapshot,true);
  assert.equal(oldAgain.folder,folder);
  assert.equal(oldAgain.latest_folder,appended.folder);
  assert.equal(store.get(folder+"outline.json").content,"preserve original");

  const edited = await plan(entry({messages:3}),source([base[0],row(2,"assistant","Edited"),appendedMsgs[2]]));
  assert.equal(edited.recapture_kind,"edited_or_branched");
  assert.equal(edited.entry.content_revision,3);
  assert.equal(edited.snapshot.message_identity_map.find(m=>m.message_id==="msg-000002").equal_content,false);
  commit(edited);
  const partial = await plan(entry({messages:1,warnings:["possible_gaps"]}),source([base[0]],{partial:true}));
  assert.equal(partial.recapture_kind,"uncertain");
  commit(partial);
  // Matching a prior complete capture after an incomplete capture never
  // silently treats the incomplete capture as the latest full version.
  const fullAgain = await plan(entry({messages:3}),source(appendedMsgs));
  assert.equal(fullAgain.reused,true);
  assert.equal(fullAgain.matched_older_snapshot,true);
  assert.equal(fullAgain.folder,appended.folder);

  // Isolated second identity for recovered attachment/metadata enrichment.
  const id2="22222222-2222-4222-8222-222222222222";
  const url2="https://chatgpt.com/c/"+id2, folder2="discussions/attachments/";
  const e2=()=>entry({conversation_id:id2,url:url2,folder:folder2});
  const src2=(msgs,opts,att,consulted)=>source(msgs,opts,att,consulted).map(f=>f.path.endsWith("metadata.yaml")
    ? {...f,content:f.content.replace(url,url2)}:f);
  const oldAtt=row(1,"author","[附件：report.pdf（未取得原檔）]\n\nRead it",{attachments:[{kind:"file",name:"report.pdf",missing:"not_found"}]});
  const newAtt=row(1,"author","[附件：report.pdf → attachments/01.pdf]\n\nRead it",{attachments:[{kind:"file",name:"report.pdf",file:"attachments/01.pdf"}]});
  const storedMissing=await plan(e2(),src2([oldAtt,base[1]]));commit(storedMissing);
  const attachment=[{path:"source/attachments/01.pdf",base64:Buffer.from("test bytes").toString("base64")}];
  const enriched=await plan(e2(),src2([newAtt,base[1]],{version:"0.9.5"},attachment));
  assert.equal(enriched.recapture_kind,"enriched");
  assert.equal(enriched.entry.capture_revision,2);
  assert.equal(enriched.entry.content_revision,1);
  assert.equal(enriched.snapshot.message_identity_map[0].equal_content,false);
  assert.equal(enriched.snapshot.message_identity_map[0].equal_text_without_attachment_markers,true);
  commit(enriched);
  const differentBytes=await plan(e2(),src2([newAtt,base[1]],{},[{...attachment[0],base64:Buffer.from("changed").toString("base64")}]));
  assert.equal(differentBytes.reused,false);
  assert.equal(differentBytes.recapture_kind,"capture_change");
  assert.equal(differentBytes.entry.content_revision,1);
  assert.notEqual(differentBytes.entry.capture_fingerprint,enriched.entry.capture_fingerprint);

  // Legacy partial/unknown source cannot be called exact from its row count.
  const orphanFolder="inbox/undated/chatgpt-partial/";
  const id3="33333333-3333-4333-8333-333333333333",url3="https://chatgpt.com/c/"+id3;
  store.set(orphanFolder+"source/conversation.jsonl",{content:source(base)[0].content});
  index.push(entry({conversation_id:id3,url:url3,folder:orphanFolder}));
  const unknown=await plan(entry({conversation_id:id3,url:url3,folder:orphanFolder}),source(base).map(f=>f.path.endsWith("metadata.yaml")?{...f,content:f.content.replace(url,url3)}:f));
  assert.equal(unknown.reused,false,"Missing old metadata cannot prove identical capture");
  assert.equal(unknown.recapture_kind,"capture_change");
  assert.equal(unknown.folder,"inbox/undated/chatgpt-partial-r2/");

  // Explicitly different conversation at existing name => block, never rename
  // around an unrelated workspace or overwrite its source/annotation.
  await assert.rejects(plan(entry({conversation_id:id2,url:url2,folder}),src2(base)),/目標資料夾已存在/);
  await assert.rejects(plan(entry({folder:"discussions/old-manual/"}),source(base)),/目標資料夾已存在/);
  // Unindexed legacy with direct canonical source_url is discoverable, not
  // falsely merged by title or old 8-character folder prefix.
  store.set("discussions/old-manual-2/source/conversation.jsonl",{content:source(base)[0].content});
  store.set("discussions/old-manual-2/source/metadata.yaml",{content:meta()});
  const collection=await AT.collectRecords(index,await tree(),async path=>store.get(path)?.content??null);
  const catalog=AT.buildCatalog(collection);
  assert.ok(catalog.conversations.find(g=>g.conversation_key===key).snapshots.some(r=>r.folder==="discussions/old-manual-2/"&&!r.indexed_capture));
  assert.ok(catalog.unresolved_workspaces.some(r=>r.folder==="discussions/old-manual/"));
  const rendered=AT.catalogFiles(catalog);
  assert.ok(rendered[1].content.includes("old-manual/"));
  assert.throws(()=>AT.assertOwnedCatalog(AT.CATALOG_MD,"My private handcrafted index"),/unrecognized/);
  assert.throws(()=>AT.parseJsonl("{invalid","index"),/Invalid/);
  console.log("Capture revision planner: identity, append/edit/partial, exact older reuse, true attachment bytes, legacy and non-destructive writes passed.");
})().catch(e=>{console.error(e);process.exitCode=1;});
