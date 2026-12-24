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
    // Average four subpixels when reducing a large source. Bilinear
    // sampling also keeps thin features stable on small images.
    const step=Math.max(0,.25/scale-.125)
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const u=(x-dx)/scale,v=(y-dy)/scale
      if(u<-.5||v<-.5||u>w-.5||v>h-.5)continue
      const i=3*(y*size+x)
      let r=0,g=0,b=0
      const n=step>0?4:1
      for(let j=0;j<n;j++){
        const px=Math.min(w-1,Math.max(0,u+((j&1)?step:-step)))
        const py=Math.min(h-1,Math.max(0,v+((j&2)?step:-step)))
        const x0=Math.floor(px),y0=Math.floor(py),fx=px-x0,fy=py-y0
        for(let q=0;q<4;q++){
          const k=4*((y0+(q>>1))*w+x0+(q&1))
          const a=((q&1)?fx:1-fx)*((q&2)?fy:1-fy)
          if(!a)continue
          if(input[k+3]!==255){r+=128*a;g+=128*a;b+=128*a;continue}
          r+=a*input[k];g+=a*input[k+1];b+=a*input[k+2]
        }
      }
      image[i]=Math.round(r/n);image[i+1]=Math.round(g/n);image[i+2]=Math.round(b/n)
    }
    function predict(){
      return tf.tidy(()=>{
        const tensor=tf.tensor4d(image,[1,size,size,3],'int32')
        const logits=model.execute(tensor,'logits/semantic/BiasAdd')
        if(logits.shape.join()!=='1,129,129,151')throw Error('Unexpected segmentation shape')
        return logits.dataSync().slice()
      })
    }
    const front=predict()
    for(let y=0;y<size;y++)for(let x=0;x<(size>>1);x++){
      const a=3*(y*size+x),b=3*(y*size+size-1-x)
      for(let j=0;j<3;j++){
        const value=image[a+j];image[a+j]=image[b+j];image[b+j]=value
      }
    }
    const mirror=predict()
    const labels=new Uint8Array(side*side),scores=new Uint8Array(side*side)
    for(let i=0;i<labels.length;i++){
      const j=i+side-1-2*(i%side)
      let first=-Infinity,second=-Infinity,label=0
      for(let c=0;c<151;c++){
        const value=(front[i*151+c]+mirror[j*151+c])/2
        if(value>first){second=first;first=value;label=c}
        else if(value>second)second=value
      }
      labels[i]=label
      scores[i]=Math.round(255*Math.min(1,Math.max(0,(first-second-.3)/2.2)))
    }
    return {side,labels,scores,dx:dx/4,dy:dy/4,scale:scale/4}
  }
  // Upsample labels with the ORIGINAL image as a guide. Adjacent predictions
  // vote more if they match this pixel's colour. No RGB is written back.
  function refine(mask,input,w,h){
    const {side,dx,dy,scale}=mask,n=side*2-1
    const labels=new Uint8Array(n*n),scores=new Uint8Array(n*n)
    const rgb=new Uint8Array(n*n*3)
    const left=Math.ceil(dx*2),top=Math.ceil(dy*2)
    for(let y=top;y<n-top;y++)for(let x=left;x<n-left;x++){
      const i=(y*n+x)*3
      const k=4*(Math.round((y/2-dy)/scale)*w+Math.round((x/2-dx)/scale))
      if(input[k+3]!==255){rgb[i]=rgb[i+1]=rgb[i+2]=128;continue}
      rgb[i]=input[k];rgb[i+1]=input[k+1];rgb[i+2]=input[k+2]
    }
    const weights=new Float32Array(151),conf=new Float32Array(151)
    const used=new Uint8Array(25)
    for(let y=top;y<n-top;y++)for(let x=left;x<n-left;x++){
      const p=y*n+x,i=p*3
      let count=0,total=0
      for(let v=Math.ceil(Math.max(top,y-4)/2);v<=Math.min(n-1-top,y+4)/2;v++){
        for(let u=Math.ceil(Math.max(left,x-4)/2);u<=Math.min(n-1-left,x+4)/2;u++){
          const k=v*side+u,j=6*(v*n+u),id=mask.labels[k]
          const colour=(rgb[i]-rgb[j])**2+(rgb[i+1]-rgb[j+1])**2+(rgb[i+2]-rgb[j+2])**2
          const space=(x-2*u)**2+(y-2*v)**2
          const weight=(.28+.72*mask.scores[k]/255)/((1+space*.3)**2*(1+colour/2400))
          if(!weights[id])used[count++]=id
          weights[id]+=weight
          conf[id]+=mask.scores[k]*weight
          total+=weight
        }
      }
      let best=0,id=0,q=0
      for(let u=0;u<count;u++){
        const key=used[u]
        if(weights[key]>best){best=weights[key];id=key;q=conf[key]}
        weights[key]=0;conf[key]=0
      }
      labels[p]=id
      scores[p]=Math.min(255,Math.round(q/total))
    }
    return {side:n,dx:dx*2,dy:dy*2,scale:scale*2,labels,scores}
  }
  async function init(tf,graph,weightData){
    tf.env().set('WASM_HAS_MULTITHREAD_SUPPORT',false)
    if(!await tf.setBackend('wasm'))throw Error('WASM unavailable')
    await tf.ready()
    const model=await tf.loadGraphModel(tf.io.fromMemory({modelTopology:graph.modelTopology,
      weightSpecs:graph.weightsManifest[0].weights,weightData}))
    return (input,w,h)=>refine(infer(tf,model,input,w,h),input,w,h)
  }
  function eligible(w,h){return Math.min(w,h)>=128&&Math.max(w,h)<=Math.min(w,h)*5}
  return {init,eligible,refine}
})
