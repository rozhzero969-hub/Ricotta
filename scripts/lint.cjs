const fs=require('fs');const cp=require('child_process');
// Every script the page loads, in its own order (read from index.html, so a new file is never skipped),
// checked as one file (they share one page). The joined file is removed afterwards, also when a check
// fails, so no 2 MB copy of the app is left in the project.
const files=[...fs.readFileSync('index.html','utf8').matchAll(/<script defer src="([^"]+\.js)"><\/script>/g)].map(m=>m[1]);
const joined='.lint-all.js';
fs.writeFileSync(joined,files.map(p=>fs.readFileSync(p,'utf8')).join('\n'));
try{
  cp.execFileSync(process.execPath,['node_modules/eslint/bin/eslint.js','--config','scripts/eslint.undef.config.cjs',joined],{stdio:'inherit'});
}catch(e){
  process.exitCode=e.status||1;
}finally{
  fs.rmSync(joined,{force:true});
}
