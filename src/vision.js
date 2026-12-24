/* DeepLab MobileNetV2 ADE20K. Run the frozen graph to its low-resolution
   logits, avoiding a 513x513x151 tensor. Codes follow TFJS DeepLab. */
(function(root,make){
  if(typeof module!=='undefined'&&module.exports)module.exports=make()
  else root.NeonVision=make()
})(globalThis,()=>{
  'use strict'
  const size=513,side=129
  function infer(tf,model,input,w,h){
    const scale=512/Math.max(w-1,h-1)
    const dx=(512-(w-1)*scale)/2,dy=(512-(h-1)*scale)/2
    const image=new Int32Array(size*size*3).fill(128)
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const u=Math.round((x-dx)/scale),v=Math.round((y-dy)/scale)
      if(u<0||v<0||u>=w||v>=h)continue
      const k=4*(v*w+u),i=3*(y*size+x)
      if(input[k+3]!==255)continue
      image[i]=input[k];image[i+1]=input[k+1];image[i+2]=input[k+2]
    }
    return tf.tidy(()=>{
      const tensor=tf.tensor4d(image,[1,size,size,3],'int32')
      const logits=model.execute(tensor,'logits/semantic/BiasAdd')
      if(logits.shape.join()!=='1,129,129,151')throw Error('Unexpected segmentation shape')
      const data=logits.dataSync(),labels=new Uint8Array(side*side),scores=new Uint8Array(side*side)
      for(let i=0;i<labels.length;i++){
        let a=-Infinity,b=-Infinity,label=0
        for(let c=0;c<151;c++){
          const value=data[i*151+c]
          if(value>a){b=a;a=value;label=c}
          else if(value>b)b=value
        }
        labels[i]=label
        // Margin is a heuristic, not a calibrated probability.
        scores[i]=Math.round(255*Math.min(1,Math.max(0,(a-b-.3)/2.2)))
      }
      return {side,labels,scores,dx:dx/4,dy:dy/4,scale:scale/4}
    })
  }
  async function init(tf,graph,weightData){
    tf.env().set('WASM_HAS_MULTITHREAD_SUPPORT',false)
    if(!await tf.setBackend('wasm'))throw Error('WASM unavailable')
    await tf.ready()
    const model=await tf.loadGraphModel(tf.io.fromMemory({modelTopology:graph.modelTopology,
      weightSpecs:graph.weightsManifest[0].weights,weightData}))
    return (input,w,h)=>infer(tf,model,input,w,h)
  }
  function eligible(w,h){return Math.min(w,h)>=128&&Math.max(w,h)<=Math.min(w,h)*5}
  return {init,eligible}
})
