#!/usr/bin/env node
// Read-only by default. Pass --write explicitly to update only the two generated
// catalog files in a local data repository. Never rewrite source/ or labels.
const fs = require("node:fs");
const path = require("node:path");
const AT = require("../apps/chrome-extension/capture-revisions.js");
async function main() {
  const args=process.argv.slice(2);
  const write=args.includes("--write"), markdown=args.includes("--markdown");
  const roots=args.filter(a=>!a.startsWith("--"));
  if (roots.length!==1 || args.some(a=>a.startsWith("--")&&!["--write","--markdown"].includes(a))) {
    throw new Error("Usage: node maintenance/rebuild-conversation-catalog.cjs PATH_TO_LOCAL_DATA_REPO [--markdown|--write]");
  }
  const root=fs.realpathSync(roots[0]);
  if(!fs.statSync(root).isDirectory())throw new Error("Repository path must be a directory");
  const tree=[];
  function walk(dir,rel="") {
    for(const item of fs.readdirSync(dir,{withFileTypes:true})) {
      if(item.name===".git"||item.name==="node_modules")continue;
      const p=rel+item.name;
      if(item.isDirectory()) {tree.push({path:p,type:"tree",mode:"040000"});walk(path.join(dir,item.name),p+"/");}
      else if(item.isFile())tree.push({path:p,type:"blob",mode:"100644"});
    }
  }
  walk(root);
  const regular=new Set(tree.filter(e=>e.type==="blob").map(e=>e.path));
  const read=async filename=>regular.has(filename) ? fs.readFileSync(path.join(root,filename),"utf8") : null;
  const rows=AT.parseJsonl(await read("inbox/index.jsonl"),"inbox/index.jsonl",true);
  const catalog=AT.buildCatalog(await AT.collectRecords(rows,tree,read));
  const files=AT.catalogFiles(catalog);
  if(!write){process.stdout.write(files[markdown?1:0].content);return;}
  const inbox=path.join(root,"inbox");
  // Check ownership and symlinks before writing either generated view.
  if(fs.existsSync(inbox)&&(!fs.lstatSync(inbox).isDirectory()||fs.lstatSync(inbox).isSymbolicLink()))
    throw new Error("Unsafe inbox path");
  for(const f of files){
    const dest=path.join(root,f.path);
    try{if(!fs.lstatSync(dest).isFile())throw new Error("Unsafe index path: "+f.path);}
    catch(e){if(e.code!=="ENOENT")throw e;}
    AT.assertOwnedCatalog(f.path,await read(f.path));
  }
  fs.mkdirSync(inbox,{recursive:true});
  for(const f of files){
    const dest=path.join(root,f.path),temp=dest+".tmp-"+process.pid;
    try{fs.writeFileSync(temp,f.content,{flag:"wx"});fs.renameSync(temp,dest);}
    finally{if(fs.existsSync(temp))fs.unlinkSync(temp);}
  }
  console.log("Generated "+files.map(f=>f.path).join(", ")+"; all source files and annotations retained.");
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
