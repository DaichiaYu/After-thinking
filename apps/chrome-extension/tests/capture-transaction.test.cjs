// Mock the Git data API and deliberately advance the branch between planning and
// ref update. Production planner and commitFiles run unmodified in a VM.
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),assert=require("node:assert/strict");
const AT=require("../capture-revisions.js");
const code=fs.readFileSync(path.join(__dirname,"../github.js"),"utf8");
const id="44444444-4444-4444-8444-444444444444",url="https://chatgpt.com/c/"+id,folder="discussions/collision/";
const config={repo:"fixture/private",token:"dummy",root:"discussions/"};
const baseTime="2026-12-22T00:00:00Z";
const msg=(n,text)=>({message_id:"msg-"+n,order:n*10,speaker:n%2?"author":"assistant",content:text,timestamp:null,platform_message_id:"p"+n});
const convo=msgs=>msgs.map(r=>JSON.stringify(r)).join("\n")+"\n";
const source=(msgs)=>[
 {path:"source/conversation.jsonl",content:convo(msgs)},
 {path:"source/metadata.yaml",content:"source_revision: 1\ncapture:\n  platform: chatgpt\n  source_url: "+JSON.stringify(url)+"\n  items_excluded_by_user: 0\n  items_still_truncated: 0\n"}
];
const rows=(f,time,count)=>({folder:f,platform:"chatgpt",conversation_id:id,url,title:"Synthetic",captured_at:time,messages:count,warnings:[]});
const snapshots=new Map();
function putSource(map,f,msgs){for(const s of source(msgs))map.set(f+s.path,s.content);}
const initial=new Map();
putSource(initial,folder,[msg(1,"one")]);initial.set(folder+"outline.json","original outline");
initial.set("inbox/index.jsonl",JSON.stringify(rows(folder,baseTime,1))+"\n");
snapshots.set("head0",initial);
let head="head0", attempt=0, commitN=0;
const trees=new Map(), commits=new Map();
const ok=json=>({ok:true,status:200,json});
const env={ATCaptureRevision:AT,console, setTimeout:(r)=>r(), chrome:{}, fetch:()=>{throw new Error("unstubbed fetch");}};
vm.createContext(env);vm.runInContext(code,env);
env.checkRepo=async()=>({ok:true,branch:"main"});
env.repoGuideFiles=async()=>[];
env.readRawFile=async(_config,ref,p)=>snapshots.get(ref)?.get(p)??null;
env.readCaptureTree=async(_config,treeSha)=>{
 const map=snapshots.get(treeSha.replace(/^tree-/,""));if(!map)throw new Error("unknown tree "+treeSha);
 return [...map.keys()].map(p=>({path:p,type:"blob",mode:"100644",sha:"0".repeat(40)}));
};
env.gh=async(_token,method,p,body)=>{
 if(method==="GET"&&p.includes("/git/ref/heads/"))return ok({object:{sha:head}});
 if(method==="GET"&&p.includes("/git/commits/"))return ok({tree:{sha:"tree-"+p.split("/").at(-1)}});
 if(method==="POST"&&p.endsWith("/git/trees")){
   const base=body.base_tree.replace(/^tree-/,""),m=new Map(snapshots.get(base));
   for(const f of body.tree) {
     if(f.path.includes("/source/")||f.path.endsWith("/state.yaml")||f.path.endsWith("/corrections.yaml"))
       assert.ok(!m.has(f.path),"No previous archive/source overwrite at "+f.path);
     m.set(f.path,f.content);
   }
   const sha="pending-tree-"+(++attempt);trees.set(sha,m);return ok({sha});
 }
 if(method==="POST"&&p.endsWith("/git/commits")){
   const sha="commit"+(++commitN);commits.set(sha,{map:trees.get(body.tree),parent:body.parents[0]});return ok({sha});
 }
 if(method==="PATCH"){
   assert.equal(body.force,false,"Do not force ref update");
   if(head==="head0"){
     // Concurrent capture chooses the same -r2 folder. The retry must recalculate
     // allocation and preserve this newly visible source and original outline.
     const raced=new Map(initial),r2="discussions/collision-r2/";
     putSource(raced,r2,[msg(1,"one"),msg(2,"another concurrent answer")]);
     raced.set(r2+"outline.json","concurrent outline");
     raced.set("inbox/index.jsonl",initial.get("inbox/index.jsonl")+JSON.stringify(rows(r2,"2026-12-22T01:00:00Z",2))+"\n");
     snapshots.set("head1",raced);head="head1";return {ok:false,status:422,json:{}};
   }
   const c=commits.get(body.sha);assert.equal(c.parent,head);
   snapshots.set(body.sha,c.map);head=body.sha;return ok({});
 }
 throw new Error("Unexpected fake API "+method+" "+p);
};
(async()=>{
 const result=await env.commitCapturedSnapshot(config,"main",{entry:rows(folder,"2026-12-22T02:00:00Z",3),
   sourceFiles:source([msg(1,"one"),msg(2,"wanted response"),msg(3,"continue")]),
   workspace:f=>[{path:f+"state.yaml",content:"state revision 1"}],message:"test"});
 assert.equal(attempt,2);
 assert.equal(result.folder,"discussions/collision-r3/");
 const final=snapshots.get(head);
 assert.equal(final.get(folder+"outline.json"),"original outline");
 assert.equal(final.get("discussions/collision-r2/outline.json"),"concurrent outline");
 assert.equal(AT.parseJsonl(final.get("inbox/index.jsonl"),"index").length,3);
 assert.ok(JSON.parse(final.get(AT.CATALOG_JSON)).conversations[0].snapshots.some(s=>s.folder===result.folder));
 console.log("Capture transaction: branch-head conflict re-plans without overwriting concurrent workspace.");
})().catch(e=>{console.error(e);process.exitCode=1;});
