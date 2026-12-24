'use strict'
const fs=require('node:fs'),path=require('node:path')
const {assets}=require('../src/model.cjs')
function bundle(){
  const {graph,weights}=assets()
  function file(pkg,name){return path.resolve(path.dirname(require.resolve('@tensorflow/'+pkg+'/package.json')),'dist',name)}
  function source(pkg,name){return fs.readFileSync(file(pkg,name),'utf8').split('//# sourceMappingURL=')[0]}
  const paths={}
  for(const variant of ['','-simd','-threaded-simd']){
    const name='tfjs-backend-wasm'+variant+'.wasm'
    paths[name]='data:application/octet-stream;base64,'+fs.readFileSync(file('tfjs-backend-wasm',name)).toString('base64')
  }
  return ['var regeneratorRuntime;',source('tfjs','tf.min.js'),source('tfjs-backend-wasm','tf-backend-wasm.min.js'),
    'self.NeonAssets='+JSON.stringify({graph,weights:weights.toString('base64'),paths})].join('\n;\n')
}
module.exports={bundle}
