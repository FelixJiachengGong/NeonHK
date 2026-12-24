// File API v1. Sharp handles decoding/encoding, engine.js owns both looks.
'use strict'
const path=require('node:path')
const {openAsBlob}=require('node:fs')
const fs=require('node:fs/promises')
const {inspect,filename}=require('./input.js')
const {open,encode}=require('./export.cjs')
const engine=require('./engine.js')
const version=require('../package.json').version
function error(code,message){return Object.assign(new Error(message),{code})}
const usage=()=>error('OPTIONS','请指定一张照片，可加 --style natural 或 vivid 和 --output 新文件.png。')
function parse(argv){
  const [input,...args]=argv
  if(!input||input.startsWith('--')||args.length%2)throw usage()
  const opts={input}
  for(let i=0;i<args.length;i+=2){
    if(!['--style','--output'].includes(args[i])||!args[i+1]||args[i+1].startsWith('--'))throw usage()
    const k=args[i].slice(2)
    if(Object.hasOwn(opts,k))throw usage()
    opts[k]=args[i+1]
  }
  return opts
}
async function renderFile(options){
  if(!options||Object.keys(options).some(k=>!['input','output','style'].includes(k)))throw usage()
  const {input,style='natural',output}=options
  if(typeof input!=='string'||!input||!['natural','vivid'].includes(style))throw usage()
  if(output!==undefined&&(typeof output!=='string'||path.extname(output).toLowerCase()!=='.png'))
    throw error('OUTPUT','请指定一个新的 PNG 文件。')
  let frame
  try{
    if(!(await fs.stat(input)).isFile())throw error('INPUT','请选择单个照片文件。')
    const blob=await openAsBlob(input)
    await inspect(blob)
    frame=await open(Buffer.from(await blob.arrayBuffer()))
  }catch(e){
    if(['FORMAT','ANIMATED','INPUT','DECODE'].includes(e.code))throw e
    if(['ENOENT','EACCES','EPERM','ENOTDIR'].includes(e.code))throw error('INPUT','找不到照片或没有读取权限。')
    throw error('DECODE','照片无法读取，请检查文件是否完整。')
  }
  const result=engine.select(frame,{style})
  const {buffer,verification}=await encode(result)
  // Exclusive creation handles simultaneous calls and protects originals.
  for(let n=1;n<=1000;n++){
    const destination=path.resolve(output??path.join(path.dirname(input),filename(path.basename(input),style,n)))
    try{
      await fs.writeFile(destination,buffer,{flag:'wx',mode:0o600})
      return {api:1,version,vision:frame.vision,regions:frame.regions,output:destination,style,balance:result.balance,inputSize:frame.inputSize,
        reduced:frame.reduced,verification}
    }catch(e){
      if(e.code!=='EEXIST')throw error('WRITE','无法保存，请检查目标文件夹、写入权限和剩余空间。')
      if(output!==undefined)throw error('EXISTS','目标文件已存在，未覆盖。请指定另一个文件名。')
    }
  }
  throw error('EXISTS','请指定一个未使用的输出文件名。')
}
async function main(argv){
  try{
    const result=await renderFile(parse(argv))
    console.log(JSON.stringify({ok:true,...result}))
  }catch(e){
    console.error(JSON.stringify({ok:false,code:e.code||'RENDER',message:e.message}))
    process.exitCode=1
  }
}
if(require.main===module)main(process.argv.slice(2))
module.exports={renderFile,parse,main}
