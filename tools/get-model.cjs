// Explicit setup only. The renderer never downloads a model or uploads a photo.
'use strict'
const {dir,digest,spec}=require('../src/model.cjs')
const fs=require('node:fs/promises'),path=require('node:path')
async function main(){
  await fs.mkdir(dir,{recursive:true})
  for(const {url,sha256,file} of spec){
    const dest=path.join(dir,file)
    const existing=await fs.readFile(dest).catch(e=>{if(e.code!=='ENOENT')throw e})
    if(existing){if(digest(existing)!==sha256)throw Error('Unexpected local file: '+file);continue}
    const response=await fetch(url,{signal:AbortSignal.timeout(120000)})
    if(!response.ok)throw Error('Download failed: HTTP '+response.status)
    const bytes=Buffer.from(await response.arrayBuffer())
    if(digest(bytes)!==sha256)throw Error('Unexpected download: '+file)
    await fs.writeFile(dest,bytes,{flag:'wx'})
  }
  console.log('Verified PP-MobileSeg ADE20K assets')
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
