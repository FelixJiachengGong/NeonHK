/* Spatial protection for the two grades. Build confidence weights from the
   ungraded RGBA frame once. Only weights are smoothed, never image pixels. */
(function(root,make){
  if(typeof module!=='undefined'&&module.exports)module.exports=make()
  else root.NeonProtect=make()
})(globalThis,()=>{
  'use strict'
  const clamp=x=>Math.min(1,Math.max(0,x))
  function step(a,b,v){
    const t=clamp((v-a)/(b-a))
    return t*t*(3-2*t)
  }
  // Separable sliding sum. Clip at the image boundary, excluding hidden colours.
  function mean(source,alpha,w,h,r){
    const horizontal=new Uint16Array(w*h),counts=new Uint16Array(w*h)
    for(let y=0;y<h;y++){
      let sum=0,n=0
      for(let x=-r;x<w;x++){
        const right=y*w+x+r,left=y*w+x-r-1
        if(x+r<w&&alpha[4*right+3]===255){sum+=source[right];n++}
        if(x>r&&alpha[4*left+3]===255){sum-=source[left];n--}
        if(x>=0){horizontal[y*w+x]=sum;counts[y*w+x]=n}
      }
    }
    const result=new Uint8Array(w*h)
    for(let x=0;x<w;x++){
      let sum=0,n=0
      for(let y=-r;y<h;y++){
        const bottom=(y+r)*w+x,top=(y-r-1)*w+x
        if(y+r<h){sum+=horizontal[bottom];n+=counts[bottom]}
        if(y>r){sum-=horizontal[top];n-=counts[top]}
        if(y>=0)result[y*w+x]=Math.round(sum/Math.max(1,n))
      }
    }
    return result
  }
  function warmScore(r,g,b,y){
    const range=r-b
    if(range<8||r<=g||y<22)return 0
    // Normalised hue and saturation. Reject the pure reds of tail lamps
    // and the yellows of light boxes even when their brightness matches skin.
    const hue=(g-b)/range, saturation=range/r
    return step(-.04,.20,hue)*(1-step(.53,.73,hue))*
      step(.135,.36,saturation)*(1-step(.65,.87,saturation))*
      step(22,52,y)*(1-step(203,244,y))*step(8,23,range)
  }
  function maps(data,w,h){
    const n=w*h
    if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||
      data.length!==n*4)throw RangeError('Expected a complete RGBA frame')
    const skin=new Uint8Array(n),luma=new Uint8Array(n)
    for(let k=0,i=0;k<n;k++,i+=4){
      if(data[i+3]!==255)continue
      const r=data[i],g=data[i+1],b=data[i+2]
      const y=luma[k]=(54*r+183*g+19*b+128)>>8
      skin[k]=Math.round(255*warmScore(r,g,b,y))
    }
    const rad=Math.max(2,Math.min(14,Math.round(Math.min(w,h)/150)))
    const support=mean(skin,data,w,h,rad),local=mean(luma,data,w,h,rad)
    const bright=new Uint8Array(n),shadow=new Uint8Array(n)
    for(let k=0,i=0;k<n;k++,i+=4){
      if(data[i+3]!==255)continue
      const r=data[i],g=data[i+1],b=data[i+2],y=luma[k]
      const hi=Math.max(r,g,b),span=hi-Math.min(r,g,b)
      const rise=y-local[k],edge=Math.abs(rise)
      // Support and centre colour are both required. A tiny orange specular
      // highlight does not get the same treatment as a continuous midtone.
      skin[k]=Math.round(skin[k]*step(20,170,support[k])*(1-.8*step(30,84,edge)))
      const neutral=1-step(24,76,span)
      const paint=neutral*step(92,165,y)*step(10,37,rise)
      const whites=neutral*step(162,225,y)
      const colour=step(171,242,hi)*step(48,134,span)
      const letter=step(9,54,edge)*step(120,216,hi)
      bright[k]=Math.round(255*Math.max(paint*.74,whites*.76,
        colour*(.35+.39*step(185,246,hi)),letter*.54))
      // Keep near-black variations and the dark side of high-contrast edges.
      shadow[k]=Math.round(255*(1-step(19,61,y))*(.13+.46*step(2,19,edge)))
    }
    return {w,h,skin,bright,shadow}
  }
  function blend(data,graded,m){
    if(data.length!==graded.length||data.length!==m.w*m.h*4)throw RangeError('Protection geometry mismatch')
    for(let k=0,i=0;i<data.length;k++,i+=4){
      if(data[i+3]!==255)continue
      const warm=m.skin[k]/255,light=m.bright[k]/255,dark=m.shadow[k]/255
      const chroma=Math.max(.84*warm,light,.50*dark)
      const luminance=Math.max(.32*warm,.88*light,dark)
      if(!chroma&&!luminance)continue
      const dr=graded[i]-data[i],dg=graded[i+1]-data[i+1],db=graded[i+2]-data[i+2]
      const keepY=(chroma-luminance)*(.2126*dr+.7152*dg+.0722*db)
      // Remove only a part of the added cast. Do not neutralise the
      // original light, replace texture, or copy neighbouring colours.
      graded[i]=data[i]+dr*(1-chroma)+keepY
      graded[i+1]=data[i+1]+dg*(1-chroma)+keepY
      graded[i+2]=data[i+2]+db*(1-chroma)+keepY
    }
    return graded
  }
  return {maps,blend}
})
