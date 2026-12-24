/* Photo-dependent colour policy. The detector locates lights.
   This layer measures their actual pixels and chooses bounded style controls.
   No colour or geometry is read from a reference photo at run time. */
(function(root,make){
  if(typeof module!=='undefined'&&module.exports)module.exports=make()
  else root.NeonRecipe=make()
})(globalThis,()=>{
  'use strict'
  const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v))
  function ramp(a,b,v){
    const u=clamp((v-a)/(b-a))
    return u*u*(3-2*u)
  }
  // Count the union once. A bright letter can belong to a lightbox and a
  // point source. A dark gap inside the box must not count as a light.
  function observe(data,width,height,emitters){
    const region=new Uint8Array(width*height)
    for(const {box:[x,y,w,h]} of emitters){
      const l=Math.max(0,Math.floor(x)),r=Math.min(width,Math.ceil(x+w))
      if(l>=r)continue
      for(let row=Math.max(0,Math.floor(y));row<Math.min(height,y+h);row++)
        region.fill(1,row*width+l,row*width+r)
    }
    let pixels=0,red=0,white=0,gold=0,colour=0,bright=0
    for(let k=0;k<region.length;k++){
      const i=k*4
      if(data[i+3]!==255)continue
      pixels++
      if(!region[k])continue
      const r=data[i],g=data[i+1],b=data[i+2],Y=.2126*r+.7152*g+.0722*b
      const hi=Math.max(r,g,b),lo=Math.min(r,g,b)
      if(hi>=176&&hi-lo>62)colour++
      if(r>182&&r-b>49&&r-g>45)red++
      else if(r>185&&g>115&&r-b>38&&r>=g-5)gold++
      if(lo>188&&hi-lo<57)white++
      if(Y>205)bright++
    }
    const n=Math.max(1,pixels)
    return {red:red/n,white:white/n,gold:gold/n,colour:colour/n,bright:bright/n}
  }

  function decide(stats,metrics){
    // Inputs are shares of visible frame pixels or 8-bit sRGB brightness.
    // These thresholds are style choices, not probabilities or learned scores.
    const dark=1-ramp(26,66,stats.p50)
    const bright=ramp(53,104,stats.p50)
    const reds=ramp(.005,.042,metrics.red)
    const signs=ramp(.012,.055,metrics.colour)
    const whites=Math.max(ramp(.001,.014,metrics.white),ramp(.004,.022,metrics.bright))
    const highlights=Math.max(whites,ramp(180,239,stats.p95))
    const warm=ramp(.002,.011,metrics.gold)
    const cool=ramp(1,17,stats.blueBias)
    const shadow=clamp(1+.16*bright-.14*dark+.11*(cool-.5),.80,1.23)
    const amber=clamp(1+.20*dark+.13*cool-.18*whites-.09*warm,.76,1.32)
    const contrast=clamp(1-.18*dark+.10*bright,.80,1.10)
    const neonGuard=clamp(.05+.66*reds+.12*signs,0,.84)
    const whiteGuard=clamp(.08+.76*highlights,0,.84)
    return {shadow,amber,contrast,neonGuard,whiteGuard,
      lift:2.4*dark,shoulder:3.2*highlights,red:1.16-.47*reds,
      dark,highlightPressure:highlights}
  }

  function tune(look,adjustment){
    const a=adjustment,p=look.params
    return {...look,params:{...p,lift:p.lift+a.lift,depth:p.depth*a.contrast,
      shoulder:p.shoulder+a.shoulder,green:p.green*a.shadow,gold:p.gold*a.amber,
      red:1+(p.red-1)*a.red,neonGuard:a.neonGuard,whiteGuard:a.whiteGuard}}
  }
  return {observe,decide,tune}
})
