"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const root=path.resolve(__dirname,"../../..");
const read=(p)=>fs.readFileSync(path.join(root,p),"utf8");
const ext="apps/chrome-extension/",web="apps/mobile-web/";
const R=require("../retrieval.js");
const rows=[
 {message_id:"msg-000011",order:10,speaker:"author",content:"首個提問"},
 {message_id:"msg-000012",order:20,speaker:"assistant",content:"## Old\nOld answer"},
 {message_id:"msg-000013",order:30,speaker:"author",content:"次個提問"},
 {message_id:"msg-000014",order:40,speaker:"author",content:"第三提問"},
 {message_id:"msg-000015",order:50,speaker:"assistant",content:"## Searchable heading\nBody\n~~~md\n## fake heading\n~~~\n## Actual second\n[來源 1]",sources:[{n:1,url:"https://example.org/a",title:"Source"}],consulted_sources:3,attachments:[{name:"a.png",file:"attachments/a.png"}]},
 {message_id:"msg-000016",order:60,speaker:"author",content:"後續未答 😎".repeat(120)}
];
function savedOutline(){return {
  updated_at:"2026-01-01T00:00:00Z",source:{fingerprint:R.sourceFingerprint(rows),message_count:rows.length,first_message_id:rows[0].message_id,last_message_id:rows.at(-1).message_id},
  topics:[{id:"A",name:"A label",name_origin:"ai_unreviewed",messages:["msg-000013"],ai_unreviewed_messages:["msg-000013"]}],
  key_points:[{message_id:"msg-000014",origin:"user"},{message_id:"msg-000015",origin:"ai_unreviewed"}],
  notes:[{message_id:"msg-000011",text:"stored note"}],summary:"DO NOT blindly trust this summary"
};}
test("the independent browser deployments use byte-identical pure retrieval code",()=>{
 assert.equal(read(ext+"retrieval.js"),read(web+"retrieval.js"));
 for(const f of ["agent.html","batch.html","popup.html","tag.html"]){
  const html=read(ext+f);
  assert.ok(html.indexOf('src="retrieval.js"')>=0&&html.indexOf('src="retrieval.js"')<html.indexOf('src="capture.js"'));
 }
 assert.ok(read(web+"index.html").indexOf('src="./retrieval.js"')<read(web+"index.html").indexOf('src="./app.js"'));
});
test("capture fields are deterministic, bounded, structurally separate and searchable",()=>{
 const f=R.excerptFields(rows),e=f.retrieval_excerpt;
 assert.deepEqual(f,R.excerptFields(rows));assert.equal(e.origin,"program_excerpt");
 assert.deepEqual(e.last_author.map(a=>a.i),[2,3,5]);
 assert.equal(Array.from(e.last_author[2].text).length,241);
 assert.equal(e.last_assistant.i,4);
 assert.deepEqual(e.last_assistant.headings.map(h=>h.text),["Searchable heading","Actual second"]);
 assert.ok(R.searchTexts({messages:rows.length,...f}).includes("Searchable heading"));
 assert.deepEqual(R.searchTexts({messages:0,...f}),[]);
 assert.deepEqual(R.searchTexts({retrieval_excerpt_version:1,retrieval_excerpt:{...e,origin:"ai_unreviewed"}}),[]);
 const source=read(ext+"capture.js");
 const part=source.slice(source.indexOf("const PREVIEW_HEAD"),source.indexOf("function defaultDiscussionId"));
 const build=vm.runInNewContext(part+"\nbuildCaptureEntry;",{ATRetrieval:R,VERSION:"test",Date});
 const entry=build("chatgpt","demo","test","https://example.org","inbox/demo/",rows,{items:rows},"batch");
 assert.deepEqual(JSON.parse(JSON.stringify(entry.retrieval_excerpt)),e);
});
test("FNV source text fingerprint matches the existing mobile outline contract and is order-dependent",()=>{
 const window={};vm.runInNewContext(read(web+"core.js"),{window});
 const parsed=window.ATCore.parseJsonl(rows.map(r=>JSON.stringify(r)).join("\n"));
 assert.equal(R.sourceFingerprint(rows),window.ATCore.sourceFingerprint(parsed));
 assert.notEqual(R.sourceFingerprint(rows),R.sourceFingerprint([...rows].reverse()));
 assert.deepEqual(R.parseRows([...rows].reverse().map(r=>JSON.stringify(r)).join("\n")),rows);
 assert.equal(R.parseRows('{"speaker":"author","content":"legacy"}')[0].id,"line-1");
});
test("handoff preserves source roles, IDs, metadata, references and annotations without raw JSON or secret config",()=>{
 const orig=JSON.stringify(rows),outline=savedOutline();
 const md=R.handoff(rows,{title:"Test",platform:"chatgpt",repository:"test/private",branch:"main",token:"secret",url:"https://example.org/c",revision:2},outline);
 assert.equal(JSON.stringify(rows),orig);
 assert.match(md,/source_fingerprint：/);
 assert.match(md,/最後一則 assistant（未必回答最後的 author 訊息）/);
 assert.match(md,/### 006 · msg-000016 · author/);
 assert.ok(md.includes(rows[5].content));assert.ok(md.includes(rows[4].content));
 assert.match(md,/https:\/\/example.org\/a/);assert.match(md,/source\/attachments\/a.png/);assert.match(md,/consulted-sources.jsonl/);
 assert.match(md,/A label（ai_unreviewed）/);assert.match(md,/msg-000014（user）/);assert.match(md,/msg-000015（ai_unreviewed）/);assert.match(md,/stored note/);
 assert.doesNotMatch(md,/DO NOT blindly trust|secret/);
 const stale=R.handoff(rows,{}, {...outline,source:{...outline.source,fingerprint:"bad"}});
 assert.doesNotMatch(stale,/stored note|A label/);assert.match(stale,/無法核對/);
});
test("the desktop GitHub handoff button produces a download from loaded original source only", async ()=>{
 const src=read(ext+"tag.js"),from=src.indexOf('$("download-handoff").addEventListener'),to=src.indexOf('$("save").addEventListener',from),capture={};
 const ctx={kind:"repo",title:"Loaded source",rawSource:rows.map(r=>JSON.stringify(r)).join("\n"),folder:"discussions/test/",savedOutline:savedOutline()};
 let callback, clicked=false, revoked=false;
 const mock={
   $:id=>({addEventListener:(event,fn)=>{assert.equal(id,"download-handoff");callback=fn;}}),ctx,config:{repo:"test/private",token:"never shown"},branch:"main",ATRetrieval:R,
   S:{draft:"unsaved"},Blob,URL:{createObjectURL(blob){capture.blob=blob;return "blob:test"},revokeObjectURL(){revoked=true}},el:(tag,attrs)=>({click(){clicked=true;capture.name=attrs.download},remove(){}}),
   document:{body:{append(){}}},setTimeout(fn){fn()},showStatus(){},T:k=>k
 };
 vm.runInNewContext(src.slice(from,to),mock);callback();
 assert.ok(clicked&&revoked);assert.equal(capture.name,"after-thinking-handoff.md");
 const text=await capture.blob.text();assert.match(text,/Loaded source/);assert.match(text,/stored note/);assert.doesNotMatch(text,/unsaved|never shown/);
});
test("the web handoff button downloads stored data independently of in-memory base/draft",()=>{
 const src=read(web+"app.js"),from=src.indexOf("function downloadHandoff()"),to=src.indexOf("function stripRepoOnly",from);
 let out;
 const mock={S:{repo:true,rawSource:rows.map(r=>JSON.stringify(r)).join("\n"),row:{url:"https://example.org/c"},folder:"discussions/test/",savedOutline:savedOutline()},
   G:{config:()=>({repo:"test/private",branch:"main",token:"secret"})},model:()=>({title:"Loaded",base:{...savedOutline(),notes:[{message_id:"msg-000011",text:"unsaved AI edit"}]}}),
   window:{ATRetrieval:R},downloadText:(name,text)=>{out={name,text}},notify(){}};
 vm.runInNewContext(src.slice(from,to)+"\ndownloadHandoff();",mock);
 assert.equal(out.name,"after-thinking-handoff.md");assert.match(out.text,/stored note/);assert.doesNotMatch(out.text,/unsaved AI edit|secret/);
 assert.match(src,/reader-download-handoff.*downloadHandoff/);
});
test("ZIP generation and GitHub list UI call the common helper; digest is unreviewed and separate",()=>{
 const popup=read(ext+"popup.js"),list=read(ext+"list.js"),schema=JSON.parse(read("docs/digest-ai.schema.json"));
 assert.match(popup,/ATRetrieval\.handoff\(archiveRows/);assert.match(popup,/ATRetrieval\.quickNavigation\(archiveRows/);
 assert.match(list,/ATRetrieval\.searchTexts\(r\)/);assert.match(list,/ATRetrieval\.excerptFields\(items\)/);
 assert.equal(schema.properties.origin.const,"ai_unreviewed");
 assert.match(read(ext+"digest-ai-guide.md"),/不改原文、outline、標籤/);
});

test("backfill uses the pinned commit, updates both generated catalog files and never modifies raw or user files",async()=>{
 const AT=require("../capture-revisions.js"),src=read(ext+"list.js"),code=src.slice(src.indexOf("async function backfill("));
 const row={folder:"discussions/demo/",messages:rows.length,platform:"chatgpt",conversation_id:"11111111-1111-4111-8111-111111111111",captured_at:"2026-01-01T00:00:00Z"};
 const conv=rows.map(r=>JSON.stringify(r)).join("\n");
 const files={"inbox/index.jsonl":JSON.stringify(row)+"\n","discussions/demo/source/conversation.jsonl":conv};
 const updates=[],reads=[];
 const ctx={ATCaptureRevision:AT,ATRetrieval:R,config:{repo:"sample/private"},branch:"main",CAPTURE_INDEX_PATH:"inbox/index.jsonl",parseJsonl:R.parseRows,previewQuestions:()=>({preview_questions:[],preview_version:1}),serializeCaptureIndex:rows=>rows.map(r=>JSON.stringify(r)).join("\n")+"\n",
  async readRawFile(_,ref,file){reads.push([ref,file]);return files[file]??null},
  async readCaptureTree(){return [{path:"discussions/demo/source/conversation.jsonl",type:"blob",mode:"100644"}]},
  async commitFiles(_,__,___,____,_____,______,planner){
   const docs=await planner("pinned-commit","tree");for(const f of docs){updates.push(f.path);files[f.path]=f.content}
  },
  async readCaptureIndex(){return files["inbox/index.jsonl"].trim().split("\n").map(JSON.parse)},L:{items:[row]},T:k=>k,showStatus(){},renderListPage(){}
 };
 const fn=vm.runInNewContext(code+"\nbackfill;",ctx);await fn([row],{});
 assert.ok(reads.every(([ref])=>ref==="pinned-commit"));
 assert.deepEqual(updates.sort(),["inbox/conversation-catalog.json","inbox/conversation-catalog.md","inbox/index.jsonl"]);
 assert.equal(files["discussions/demo/source/conversation.jsonl"],conv);
 const catalog=JSON.parse(files["inbox/conversation-catalog.json"]);
 assert.equal(catalog.conversations[0].snapshots[0].retrieval_excerpt.origin,"program_excerpt");
 assert.equal(catalog.conversations[0].snapshots[0].retrieval_excerpt.source_fingerprint,R.sourceFingerprint(rows));
});

test("missing IDs are line positions, never invented archive IDs; nonmonotonic stored identifiers survive",()=>{
 const raw=[
 {message_id:"msg-000013",order:1,speaker:"author",content:"synthetic A"},
 {message_id:"msg-000014",order:2,speaker:"assistant",content:"synthetic B"},
 {message_id:"msg-000015",order:3,speaker:"author",content:"synthetic C"},
 {message_id:"msg-000001",order:4,speaker:"assistant",content:"synthetic D"},
 {message_id:"msg-000002",order:5,speaker:"author",content:"synthetic E"},
 {id:"platform-legacy",order:6,speaker:"assistant",content:"missing canonical ID"},
 {order:7,speaker:"author",content:"no ID"}
 ];
 const parsed=R.parseRows([...raw].reverse().map(JSON.stringify).join("\n"));
 assert.equal(parsed[5].id,"platform-legacy");
 assert.equal(parsed[6].id,"line-7");
 for(const input of [raw,parsed]){
  const md=R.handoff(input), nav=R.quickNavigation(input);
  const expected=["msg-000013","msg-000014","msg-000015","msg-000001","msg-000002","line-6","line-7"];
  assert.deepEqual([...md.matchAll(/^### \d+ · (\S+) · (author|assistant)$/gm)].map(m=>m[1]),expected);
  assert.deepEqual([...nav.matchAll(/^## \d+ · (\S+) · (author|assistant)$/gm)].map(m=>m[1]),expected);
  assert.match(md,/line-6 · assistant/);
  assert.doesNotMatch(md,/platform-legacy/);
 }
 assert.equal(R.sourceFingerprint(raw),R.sourceFingerprint(parsed));
 const missing=[{speaker:"author",content:"text"}];
 assert.match(R.handoff(missing),/### 001 · line-1 · author/);
 assert.doesNotMatch(R.handoff(missing),/msg-000001/);
});
test("offline ZIP reads the exact serialized archive for generated identifiers",()=>{
 const popup=read(ext+"popup.js");
 assert.match(popup,/const archiveJsonl = buildJsonl\(kept\);/);
 assert.match(popup,/const archiveRows = ATRetrieval.parseRows\(archiveJsonl\);/);
 assert.match(popup,/source\/conversation.jsonl", data: archiveJsonl/);
});
