/* A continuous daylight estimate from the ungraded frame. All tiles contribute
   to one scene setting, so there are no tile boundaries in the output. */
(function(root,make){
  if(typeof module!=='undefined'&&module.exports)module.exports=make()
  else root.NeonOutdoor=make()
})(globalThis,()=>{
  'use strict'
  function ramp(lo,hi,v){
    const x=Math.min(1,Math.max(0,(v-lo)/(hi-lo)))
    return x*x*(3-2*x)
  }
  function assess(input,w,h,stats){
    const cols=Math.min(w,32),rows=Math.min(h,24)
    // Sky can be a small opening above a busy street. Require a sustained
    // vertical run of diffuse, cool light rather than a bright billboard.
    const skyColumns=new Float64Array(cols)
    const upperRows=Math.ceil(rows*.27)
    let mass=0,open=0,blue=0,green=0,rose=0,diffuse=0,harsh=0
    for(let ty=0;ty<rows;ty++){
      const y0=Math.floor(ty*h/rows),y1=Math.floor((ty+1)*h/rows)
      const upper=1-ramp(.28,.56,(ty+.5)/rows)
      for(let tx=0;tx<cols;tx++){
        const x0=Math.floor(tx*w/cols),x1=Math.floor((tx+1)*w/cols)
        let r=0,g=0,b=0,sum2=0,n=0
        for(let y=y0;y<y1;y++)for(let i=(y*w+x0)*4,end=(y*w+x1)*4;i<end;i+=4){
          if(input[i+3]!==255)continue
          const R=input[i],G=input[i+1],B=input[i+2]
          const Y=.2126*R+.7152*G+.0722*B
          r+=R;g+=G;b+=B;sum2+=Y*Y;n++
        }
        if(!n)continue
        r/=n;g/=n;b/=n
        const l=.2126*r+.7152*g+.0722*b
        const sd=Math.sqrt(Math.max(0,sum2/n-l*l))
        const soft=1-ramp(13,36,sd)
        const sky=upper*soft*ramp(102,158,l)*(1-ramp(235,254,l))
        if(ty<upperRows){
          const cool=ramp(1,15,b-r)*ramp(-12,0,b-g)*(1-ramp(57,90,b-g))
          const visible=n/((x1-x0)*(y1-y0))
          skyColumns[tx]+=visible*soft*cool*ramp(121,183,l)
        }
        mass+=n
        open+=n*sky
        diffuse+=n*(1-ramp(22,47,sd))*ramp(75,132,l)
        harsh+=n*ramp(35,66,sd)
        // Fields of blue/cyan, vegetation, or pink twilight. A single coloured
        // sign or a small pool of light provides very little support.
        blue+=n*soft*ramp(8,34,b-r)*ramp(-22,3,b-g)*ramp(49,106,l)
        green+=n*ramp(7,29,g-b)*ramp(-15,5,g-r)*ramp(30,67,l)*(1-ramp(150,201,l))
        rose+=n*soft*ramp(6,27,r-g)*ramp(-14,5,b-g)*ramp(64,122,l)
      }
    }
    const total=Math.max(1,mass)
    open/=total;blue/=total;green/=total;rose/=total;diffuse/=total;harsh/=total
    let openings=0
    for(const coverage of skyColumns)openings+=ramp(.60,.90,coverage/upperRows)
    openings/=cols
    const broadSky=ramp(.12,.26,open)
    const landscape=Math.max(ramp(.06,.25,blue),ramp(.09,.32,green),ramp(.07,.24,rose))
    const day=ramp(118,158,stats.p50)*ramp(.10,.31,diffuse)
    const horizon=broadSky*ramp(62,106,stats.p50)*(.46+.54*landscape)
    const nature=landscape*ramp(49,105,stats.p50)*ramp(.035,.18,diffuse)
    const ambient=Math.max(day,horizon,nature)*(1-ramp(.31,.55,harsh))*ramp(12,38,stats.p10)
    const gap=.62*ramp(.015,.10,openings)*ramp(40,79,stats.p50)
    const amount=Math.max(ambient,gap)*ramp(.2,.75,mass/(w*h))
    return {amount,open,blue,green,rose,diffuse,harsh,openings}
  }
  // Pull back only the added colour. Give luminance a smaller correction
  // and keep each channel between the source and the protected night grade.
  function soften(input,pixels,amount,report){
    let changed=0,opaque=0
    if(!amount)return pixels
    for(let i=0;i<pixels.length;i+=4){
      if(input[i+3]!==255)continue
      opaque++
      const r=pixels[i]-input[i],g=pixels[i+1]-input[i+1],b=pixels[i+2]-input[i+2]
      const span=Math.max(r,g,b)-Math.min(r,g,b)
      const luma=.2126*r+.7152*g+.0722*b
      const colour=amount*(.16+.50*span/(span+42))
      const light=amount*.12
      for(let j=i;j<i+3;j++){
        const d=pixels[j]-input[j]
        const reduced=d*(1-colour)+luma*(colour-light)
        const shift=d>0?Math.min(d,Math.max(0,reduced)):Math.max(d,Math.min(0,reduced))
        const prior=pixels[j]
        pixels[j]=input[j]+shift
        changed+=Math.abs(pixels[j]-prior)
      }
    }
    if(report)report.daylightAdjusted=changed>opaque*.045
    return pixels
  }
  return {assess,soften}
})
