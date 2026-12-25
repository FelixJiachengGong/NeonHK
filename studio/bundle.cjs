'use strict'
const fs=require('node:fs'),path=require('node:path'),{gzipSync}=require('node:zlib')
const {assets,digest}=require('../src/model.cjs')
function bundle(dir){
  const root=path.dirname(require.resolve('onnxruntime-web/wasm'))
  const read=name=>fs.readFileSync(path.join(root,name))
  const js=name=>read(name).toString().split('//# sourceMappingURL=')[0]
  function pack(name,data){
    const compressed=gzipSync(data)
    const sha=digest(data)
    if(!dir)return {base64:compressed.toString('base64'),sha}
    const file=name+'-'+sha.slice(0,12)+(name==='model'?'.onnx.gz':'.wasm.gz')
    fs.writeFileSync(path.join(dir,file),compressed,{flag:'wx'})
    return {file,sha}
  }
  const files={weights:pack('model',assets()),wasm:pack('runtime',read('ort-wasm-simd-threaded.wasm')),
    loader:js('ort-wasm-simd-threaded.mjs')}
  return js('ort.wasm.min.js')+'\n;self.NeonAssets='+JSON.stringify(files)
}
module.exports={bundle}
