'use strict'
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto')
const spec=require('../models/manifest.json')
const {init,eligible}=require('./vision.js')
const dir=path.join(__dirname,'../models/deeplab')
const digest=b=>crypto.createHash('sha256').update(b).digest('hex')
function assets(){
  const [graph,...parts]=spec.map(item=>{
    const data=fs.readFileSync(path.join(dir,item.file))
    if(digest(data)!==item.sha256)throw Error('Model checksum mismatch')
    return data
  })
  return {graph:JSON.parse(graph),weights:Buffer.concat(parts)}
}
let ready
async function detect(input,w,h){
  if(!eligible(w,h))return null
  if(!ready)ready=Promise.resolve().then(()=>{
    const {graph,weights}=assets()
    const tf=require('@tensorflow/tfjs')
    require('@tensorflow/tfjs-backend-wasm')
    return init(tf,graph,weights.buffer.slice(weights.byteOffset,weights.byteOffset+weights.length))
  })
  return (await ready)(input,w,h)
}
module.exports={detect,assets,dir,digest,spec}
