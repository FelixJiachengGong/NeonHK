// Build the public static site. Only this directory needs to be hosted.
'use strict'
const fs=require('node:fs/promises'),path=require('node:path')
const {build}=require('./build.cjs')
async function main(){
  const repo=process.env.NEONHK_REPO||''
  if(repo&&!/^https:\/\/github\.com\/[\w-]+\/[\w.-]+$/.test(repo))throw Error('Expected a GitHub project URL')
  const dir=path.resolve(process.argv[2]||'dist')
  await fs.mkdir(dir,{recursive:true})
  const doc=path.join(dir,'index.html')
  await build(path.resolve(__dirname,'../demo/photos.json'),doc,{web:true,repo})
  await fs.copyFile(path.resolve(__dirname,'../THIRD_PARTY.txt'),path.join(dir,'THIRD_PARTY.txt'))
  await fs.writeFile(path.join(dir,'.nojekyll'),'')
  console.log('Static site ready in '+dir)
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
