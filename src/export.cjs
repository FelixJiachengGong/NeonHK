/* Usage: node src/export.cjs source.jpg result.png --style vivid */
'use strict'
const fs=require('node:fs/promises')
const path=require('node:path')
const sharp=require('sharp')
const engine=require('./engine.js')
const formats=['jpeg','png','webp']

async function open(input){
  const image=sharp(input)
  const meta=await image.metadata()
  if(!formats.includes(meta.format)||meta.pages>1)throw Error('Use a still JPEG, PNG or WebP file')
  const swap=meta.orientation>=5&&meta.orientation<=8
  const width=swap?meta.height:meta.width,height=swap?meta.width:meta.height
  const target=engine.size(width,height)
  image.autoOrient().toColourspace('srgb').ensureAlpha()
  if(target.reduced)image.resize(target.w,target.h,{fit:'fill'})
  const {data,info}=await image.raw().toBuffer({resolveWithObject:true})
  if(info.width!==target.w||info.height!==target.h||info.channels!==4)
    throw Error('Unexpected decoded layout')
  let mask=null
  try{mask=await require('./model.cjs').detect(data,info.width,info.height)}catch(e){
    if(process.env.NEONHK_REQUIRE_MODEL==='1')throw e
  }
  return {...engine.prepare(data,info.width,info.height,mask),inputSize:[width,height],reduced:target.reduced}
}

async function encode(selected){
  const {width,height,pixels}=selected
  const buffer=await sharp(Buffer.from(pixels.buffer,pixels.byteOffset,pixels.byteLength),
    {raw:{width,height,channels:4}}).png().toBuffer()
  const {data,info}=await sharp(buffer).ensureAlpha().raw().toBuffer({resolveWithObject:true})
  const verification=engine.verify(selected,{width:info.width,height:info.height,pixels:data})
  return {buffer,verification}
}

async function save(frame,output,options={}){
  if(path.extname(output||'').toLowerCase()!=='.png')throw Error('Choose a new PNG filename')
  const chosen=engine.select(frame,options)
  const {buffer,verification}=await encode(chosen)
  await fs.writeFile(output,buffer,{flag:'wx'})
  return {vision:frame.vision,regions:frame.regions,inputSize:frame.inputSize,reduced:frame.reduced,style:chosen.style,balance:chosen.balance,daylightRestraint:frame.analysis.daylight.amount,verification}
}
function parse(argv){
  const [input,output,...args]=argv
  if(!input||!output||args.length%2)throw Error('Expected two files and option-value pairs')
  const options={}
  for(let i=0;i<args.length;i+=2){
    const key=args[i]
    if(key!=='--style'||key.slice(2) in options)throw Error('Unexpected option '+key)
    options[key.slice(2)]=args[i+1]
  }
  if(!['natural','vivid'].includes(options.style??'natural'))throw Error('Unknown style')
  return {input,output,options}
}
async function main(argv){
  const {input,output,options}=parse(argv)
  return save(await open(input),output,options)
}
if(require.main===module)main(process.argv.slice(2))
  .then(result=>console.log(JSON.stringify(result,null,2)))
  .catch(error=>{
    console.error(error.message)
    console.error('Usage: node src/export.cjs input.jpg new.png [--style natural|vivid]')
    process.exitCode=1
  })
module.exports={open,encode,save,parse,main}
