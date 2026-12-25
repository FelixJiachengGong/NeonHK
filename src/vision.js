/* PP-MobileSeg ADE20K. Convert the 150 zero-based model classes to the
   one-based labels used by the grading engine and evaluation code. */
(function(root,make){
  if(typeof module!=='undefined'&&module.exports)module.exports=make()
  else root.NeonVision=make()
})(globalThis,()=>{
  'use strict'
  const size=512,side=256
  async function infer(ort,model,input,w,h){
    const image=new Float32Array(size*size*3)
    const scale=(size-1)/(w-1),scaleY=(size-1)/(h-1)
    const step=Math.max(0,.25/scale-.125),stepY=Math.max(0,.25/scaleY-.125)
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const u=x/scale,v=y/scaleY,i=y*size+x
      let r=0,g=0,b=0
      const n=step>0||stepY>0?4:1
      for(let j=0;j<n;j++){
        const px=Math.min(w-1,Math.max(0,u+((j&1)?step:-step)))
        const py=Math.min(h-1,Math.max(0,v+((j&2)?stepY:-stepY)))
        const x0=Math.floor(px),y0=Math.floor(py),fx=px-x0,fy=py-y0
        for(let q=0;q<4;q++){
          const k=4*((y0+(q>>1))*w+x0+(q&1))
          const a=((q&1)?fx:1-fx)*((q&2)?fy:1-fy)
          if(!a)continue
          if(input[k+3]!==255){r+=128*a;g+=128*a;b+=128*a;continue}
          r+=a*input[k];g+=a*input[k+1];b+=a*input[k+2]
        }
      }
      image[i]=(r/n/255-.485)/.229
      image[size*size+i]=(g/n/255-.456)/.224
      image[2*size*size+i]=(b/n/255-.406)/.225
    }
    const tensor=new ort.Tensor('float32',image,[1,3,size,size])
    const result=await model.run({[model.inputNames[0]]:tensor})
    const out=result[model.outputNames[0]]
    if(out.dims.join()!=='1,150,256,256')throw Error('Unexpected segmentation shape')
    const n=side*side,labels=new Uint8Array(n),scores=new Uint8Array(n)
    const best=new Float32Array(n).fill(-Infinity),next=best.slice()
    const data=out.data
    for(let c=0;c<150;c++)for(let i=0;i<n;i++){
      const value=data[c*n+i]
      if(value>best[i]){next[i]=best[i];best[i]=value;labels[i]=c+1}
      else if(value>next[i])next[i]=value
    }
    out.dispose()
    for(let i=0;i<n;i++)scores[i]=Math.round(255*Math.min(1,(best[i]-next[i])/2))
    return {side,labels,scores,dx:0,dy:0,scale:(side-1)/(w-1),scaleY:(side-1)/(h-1)}
  }
  // Upsample labels with the ORIGINAL image as a guide. Adjacent predictions
  // vote more if they match this pixel's colour. No RGB is written back.
  function refine(mask,input,w,h){
    const {side,dx,dy,scale,scaleY=scale}=mask,n=side*2-1
    const labels=new Uint8Array(n*n),scores=new Uint8Array(n*n)
    const rgb=new Uint8Array(n*n*3)
    const left=Math.ceil(dx*2),top=Math.ceil(dy*2)
    for(let y=top;y<n-top;y++)for(let x=left;x<n-left;x++){
      const i=(y*n+x)*3
      const k=4*(Math.round((y/2-dy)/scaleY)*w+Math.round((x/2-dx)/scale))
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
    return {side:n,dx:dx*2,dy:dy*2,scale:scale*2,scaleY:scaleY*2,labels,scores}
  }
  async function init(ort,weights){
    ort.env.wasm.numThreads=1
    const model=await ort.InferenceSession.create(weights,{executionProviders:['wasm']})
    return async(input,w,h)=>refine(await infer(ort,model,input,w,h),input,w,h)
  }
  function eligible(w,h){return Math.min(w,h)>=128&&Math.max(w,h)<=Math.min(w,h)*5}
  return {init,eligible,refine}
})
