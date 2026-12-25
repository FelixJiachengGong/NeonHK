'use strict'
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto')
const {Reader}=require('protobufjs/minimal')
const spec=require('../models/manifest.json')
const {init,eligible}=require('./vision.js')
const dir=path.join(__dirname,'../models/pp-mobileseg')
const digest=b=>crypto.createHash('sha256').update(b).digest('hex')

// Walk only length-delimited fields in the pinned ONNX file. Reader.bytes()
// returns a view so graph structure and all other constants stay intact.
function* fields(buf,id){
  const r=Reader.create(buf)
  while(r.pos<r.len){
    const key=r.uint32()
    if(key===id*8+2)yield r.bytes()
    else r.skipType(key&7)
  }
}
function assets(){
  const data=fs.readFileSync(path.join(dir,spec[0].file))
  if(digest(data)!==spec[0].sha256)throw Error('Model checksum mismatch')
  // Reduce the last linear Resize to 256² to avoid allocating 150 x 512²
  // float logits on phones. The network input and feature maps are unchanged.
  for(const graph of fields(data,7))for(const node of fields(graph,1)){
    const name=fields(node,2).next().value?.toString()
    if(fields(node,4).next().value?.toString()!=='Constant')continue
    for(const attr of fields(node,5))for(const tensor of fields(attr,5))for(const raw of fields(tensor,9)){
      if(name==='helper.constant.369'){
        if(raw.toString('hex')!=='00020000000000000002000000000000')throw Error('Unexpected output size')
        raw.writeUInt32LE(256,0);raw.writeUInt32LE(256,8)
      }
      // Round large float weights to bfloat16 precision. Retain float32
      // storage so the entire graph runs on single-threaded WASM.
      if(raw.length>=4096&&/\.w_\d+$/.test(name)){
        for(let k=0;k<raw.length;k+=4){
          const v=raw.readUInt32LE(k)
          raw.writeUInt32LE(((v+32767+((v>>>16)&1))&0xffff0000)>>>0,k)
        }
      }
    }
  }
  const shape=Buffer.from('0a030896010a030880040a03088004','hex')
  const pos=data.lastIndexOf(shape)
  if(pos<0)throw Error('Unexpected output metadata')
  Buffer.from('0a030896010a030880020a03088002','hex').copy(data,pos)
  return data
}
let ready
async function detect(input,w,h){
  if(!eligible(w,h))return null
  ready??=init(require('onnxruntime-web/wasm'),assets())
  return (await ready)(input,w,h)
}
module.exports={detect,assets,dir,digest,spec}
