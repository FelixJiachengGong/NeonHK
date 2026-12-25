globalThis.NeonProfile={"id":"B2.1","revision":"0.2.1","label":"墨绿夜色 · 暖红霓虹","mode":"color-only","scope":"sRGB8","adaptation":{"medianRange":[31,80],"midtoneDepth":[4.5,16.5],"highlightStart":172,"highlightLimit":245},"palette":{"greenShadow":14,"goldLight":28,"redNeon":1.11},"constraints":{"allowSyntheticContent":false,"preserveGeometry":true,"preserveAlpha":true,"allowSpatialOperations":true},"extends":"b2"}
;
/* NeonHK. Shared sRGB pixel kernel. No file, network, or canvas access here. */
(function (root, make) {
  if (typeof module !== 'undefined' && module.exports) module.exports = make()
  else root.NeonHK = make()
})(globalThis, () => {
  'use strict'
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi,v))
  const mix = (a,b,t) => a+(b-a)*t
  function ramp(a,b,v) {
    const t=clamp((v-a)/(b-a),0,1)
    return t*t*(3-2*t)
  }
  function validate(data,channels){
    if (!(data instanceof Uint8Array || data instanceof Uint8ClampedArray)
        || ![3,4].includes(channels) || data.length===0 || data.length%channels!==0)
      throw new TypeError("Expected a nonempty RGB or RGBA byte buffer")
  }
  // All adaptation comes from unordered histograms. No x/y or object labels.
  function analyze(data, channels=4) {
    validate(data,channels)
    const hist = new Float64Array(256), neutral = new Float64Array(511)
    let n=0, neutrals=0
    for(let i=0;i<data.length;i+=channels){
      if(channels===4 && !data[i+3]) continue
      const r=data[i],g=data[i+1],b=data[i+2]
      const y=Math.round(.2126*r+.7152*g+.0722*b)
      hist[y]++; n++
      if(y>=12 && y<=155 && Math.max(r,g,b)-Math.min(r,g,b)<34) {
        neutral[b-g+255]++; neutrals++
      }
    }
    function q(array,count,fallback,p) {
      if(!count) return fallback
      const k=count*p
      let s=0
      for(let i=0;i<array.length;i++){ s+=array[i]; if(s>=k) return i }
      return array.length-1
    }
    return {p10:q(hist,n,0,.10),p50:q(hist,n,0,.5),p95:q(hist,n,0,.95),
      blueBias:q(neutral,neutrals,255,.5)-255}
  }
  function plan(stats,profile){
    const a=profile.adaptation
    const darkLift=1-ramp(10,29,stats.p10)
    const mid=ramp(...a.medianRange,stats.p50)
    const blue=ramp(-4,17,stats.blueBias)
    const spec=ramp(a.highlightStart,a.highlightLimit,stats.p95)
    return {lift:mix(4.7,8.3,darkLift),depth:mix(...a.midtoneDepth,mid),
      blue,shoulder:mix(3,8,spec),green:profile.palette.greenShadow,
      gold:profile.palette.goldLight,red:profile.palette.redNeon}
  }
  // Compress excursions rather than hard-clipping neon cores.
  function soft(v){
    if(v>241) return 241+14*(1-Math.exp((241-v)/14))
    if(v<9) return 2+7*Math.exp((v-9)/7)
    return v
  }
  function draw(data,channels,p,amount=1) {
    validate(data,channels)
    if(!Number.isFinite(amount)||amount<0||amount>1.35) throw new RangeError("Invalid amount")
    const out=new Uint8ClampedArray(data)
    if(amount===0)return out
    const protectRed=p.neonGuard||0,protectWhite=p.whiteGuard||0
    for(let i=0;i<data.length;i+=channels){
      if(channels===4 && data[i+3]===0) continue
      const r=data[i],g=data[i+1],b=data[i+2]
      const y=.2126*r+.7152*g+.0722*b
      const hi=Math.max(r,g,b), span=hi-Math.min(r,g,b)
      const sat=ramp(14,116,span)
      const light=ramp(60,210,y)
      const warm=ramp(-3,45,r-b)
      const neon=ramp(28,128,r-g)*ramp(0,92,r-b)
      const shadow=(1-ramp(28,95,y))*(1-ramp(23,96,span))
      const target=y + p.lift*Math.exp(-y/30) - p.depth*ramp(7,60,y)*(1-ramp(87,221,y))
          + 3*light - p.shoulder*ramp(193,254,y)
      const color=1.10+.055*sat-.64*shadow
      const cool=ramp(11,68,b-r)
      const gold=p.gold*ramp(34,162,y)*(1-.77*sat)*(1-.38*warm)*(1-.84*cool)
      const teal=p.green*shadow*ramp(-7,19,y)
      const blueCut=(4+11*p.blue)*(1-.87*sat)*ramp(0,50,y)*(1-.47*shadow)*(1-.48*cool)
      const amber=ramp(5,51,r-b)*ramp(38,134,y)*(1-.80*neon)
      const charcoal=ramp(.50,.93,p.blue)*shadow*ramp(15,55,y)
      const lamp=ramp(135,210,y)*(1-ramp(45,115,span))
      const dr=(r-y)*color-teal+gold*.93+neon*3+amber*7+charcoal*9+lamp*(4+p.blue*8)
      const dg=(g-y)*color+teal*.21+gold*.02+cool*(23-6*lamp)-neon*5
      const db=(b-y)*color-teal*.1-gold*.95-blueCut-cool*5-neon*9-(p.red-1)*Math.max(0,r-g)*neon-amber*4+shadow*(1-p.blue)*5+lamp*5
      // Anchor output brightness to the tone curve. Leave room for saturated lights.
      const offset=.2126*dr+.7152*dg+.0722*db
      const correction=target-offset+sat*3+amber*5
      // Ease back toward the original channel relationships in saturated
      // signage and near-neutral whites. No spatial blend or new pixels.
      const edge=protectRed*neon*ramp(158,245,r)
      const white=protectWhite*lamp*ramp(148,231,y)
      const strength=amount*(1-Math.max(edge,white))
      out[i]=mix(r,soft(dr+correction),strength)
      out[i+1]=mix(g,soft(dg+correction),strength)
      out[i+2]=mix(b,soft(db+correction),strength)
    }
    return out
  }
  function grade(data, channels, profile, amount=1){
    const stats=analyze(data,channels), params=plan(stats,profile)
    return {pixels:draw(data,channels,params,amount),stats,params}
  }
  return {analyze,plan,draw,grade}
})

;
/* Full-frame luminous candidates for adaptive grading.
   Shapes describe light geometry only, never OCR or object identities. */
(function(root,make){
  if(typeof module!=='undefined'&&module.exports)module.exports=make()
  else root.NeonEmitters=make()
})(globalThis,()=>{
  'use strict'
  const hues=['white','red','gold','green','blue','pink']
  function channel(r,g,b){
    if(Math.min(r,g,b)>213 && (r+2*g+b)>917)return 0
    if(r>=205&&r-g>56&&r-b>57)return 1
    if(r>=208&&g>=136&&r>=g-18&&g-b>34&&r-b>51)return 2
    if(g>=157&&g-r>48&&g-b>24)return 3
    if(b>=223&&b-r>49&&b-g>-16)return 4
    if(r>=205&&b>=130&&r-g>48&&b-g>28)return 5
    return -1
  }
  // Connect the interrupted strokes of coloured lettering. For white cores
  // a tighter radius preserves individual lamps along an awning.
  function regions(plane,lum,w,h,tone){
    const seen=new Uint8Array(w*h),groups=[]
    const gap=tone===0?1:3
    for(let i=0;i<w*h;i++){
      if(!plane[i]||seen[i])continue
      const cells=[i]
      seen[i]=1
      let l=w,t=h,r=0,b=0,peak=0,sum=0,sx=0,sy=0
      for(let j=0;j<cells.length;j++){
        const k=cells[j],x=k%w,y=Math.floor(k/w)
        l=Math.min(x,l);r=Math.max(x,r);t=Math.min(y,t);b=Math.max(y,b)
        peak=Math.max(peak,plane[k]);sum+=plane[k];sx+=x;sy+=y
        for(let a=Math.max(0,y-gap);a<=Math.min(h-1,y+gap);a++)
          for(let u=Math.max(0,x-gap);u<=Math.min(w-1,x+gap);u++){
            const q=a*w+u
            if(seen[q]||!plane[q])continue
            seen[q]=1;cells.push(q)
          }
      }
      const width=r-l+1,height=b-t+1,long=Math.max(width,height),short=Math.min(width,height)
      const area=width*height,n=cells.length,fill=n/area
      if(n<3||area>w*h*.16||long>Math.max(w,h)*.6||fill<.055)continue
      const kind=long>=15||long>=12&&long>=2.8*short?'panel':'point'
      if(kind==='panel'&&(n<13||short<2))continue
      if(tone===0&&(peak<248||sum/n<250))continue
      if(tone===4&&(long>Math.max(w,h)*.16||sum/n<241))continue
      if(tone===1&&(sum/n<225||long>7*short))continue
      if(tone!==0&&(peak<230||sum/n<204))continue
      if(kind==='point'&&tone!==0&&(n<4||peak<228))continue
      let bg=0,count=0
      for(let a=Math.max(0,t-4);a<=Math.min(h-1,b+4);a++)
        for(let u=Math.max(0,l-4);u<=Math.min(w-1,r+4);u++){
          if(a>=t&&a<=b&&u>=l&&u<=r)continue
          count++;bg+=lum[a*w+u]
        }
      const contrast=sum/n-bg/Math.max(1,count)
      if(contrast<(tone===0?49:45))continue
      const score=Math.log2(n+1)*Math.sqrt(contrast)*(tone===4?.78:1)
      groups.push({kind,hue:hues[tone],box:[l,t,width,height],
        at:[sx/n+.5,sy/n+.5],score})
    }
    return groups
  }
  // Join neighbouring letters of comparable height or width in the same band.
  function lettering(groups){
    for(const axis of [0,1]){
      const cross=1-axis
      groups.sort((a,b)=>a.box[axis]-b.box[axis])
      for(let i=0;i<groups.length;i++){
        const a=groups[i],u=a.box
        if(a.hue==='white'||Math.min(u[2],u[3])<5)continue
        for(let j=i+1;j<groups.length;j++){
          const b=groups[j],v=b.box
          if(a.hue!==b.hue||Math.min(v[2],v[3])<5)continue
          if(axis===1&&a.hue==='red'&&u[2]>u[3]&&v[2]>v[3])continue
          const gap=v[axis]-u[axis]-u[axis+2]
          const span=Math.min(u[cross+2],v[cross+2])
          const delta=Math.abs(u[cross]+u[cross+2]/2-v[cross]-v[cross+2]/2)
          if(gap>Math.min(17,span*(a.hue==='gold'&&axis===1?1.35:.85))||gap< -2||delta>.38*span||
            Math.max(u[cross+2],v[cross+2])>1.9*span)continue
          for(let d=0;d<2;d++){
            const start=Math.min(u[d],v[d])
            u[d+2]=Math.max(u[d]+u[d+2],v[d]+v[d+2])-start
            u[d]=start;a.at[d]=start+u[d+2]/2
          }
          a.kind='panel';a.score=Math.max(a.score,b.score)+6
          groups.splice(j--,1)
        }
      }
    }
    return groups
  }
  function distinct(candidates){
    const kept=[]
    // Keep the strongest enclosure of a lit sign instead of many rings on its text.
    for(const a of candidates.sort((a,b)=>Number(b.kind==='panel')-Number(a.kind==='panel')||b.score-a.score)){
      const [x,y,w,h]=a.box
      if(kept.some(b=>{
        const [l,t,u,v]=b.box
        const overlap=Math.max(0,Math.min(x+w,l+u)-Math.max(x,l))*Math.max(0,Math.min(y+h,t+v)-Math.max(y,t))
        if(overlap>.58*Math.min(w*h,u*v))return true
        if(b.kind==='panel')return false
        return Math.hypot(a.at[0]-b.at[0],a.at[1]-b.at[1])<9
      }))continue
      kept.push(a)
    }
    return kept
  }
  function find(data,width,height){
    const s=Math.max(1,Math.round(Math.max(width,height)/512))
    const w=Math.ceil(width/s),h=Math.ceil(height/s)
    const planes=hues.map(()=>new Uint8Array(w*h)),lum=new Uint8Array(w*h)
    const votes=new Uint16Array(hues.length),value=new Uint8Array(hues.length)
    for(let v=0;v<h;v++)for(let u=0;u<w;u++){
      const key=v*w+u
      let sum=0,n=0
      votes.fill(0);value.fill(0)
      for(let y=v*s;y<Math.min(height,(v+1)*s);y++)
        for(let x=u*s;x<Math.min(width,(u+1)*s);x++){
          const i=(y*width+x)*4
          if(data[i+3]<250)continue
          const r=data[i],g=data[i+1],b=data[i+2],c=channel(r,g,b)
          sum+=(54*r+183*g+19*b)/256;n++
          if(c<0)continue
          votes[c]++
          value[c]=Math.max(value[c],r,g,b)
        }
      if(!n)continue
      lum[key]=sum/n
      for(let c=0;c<planes.length;c++)if(votes[c]>=.15*n)planes[c][key]=value[c]
    }
    const groups=lettering(planes.flatMap((p,j)=>regions(p,lum,w,h,j)))
    const selected=groups.filter(({kind,score,hue,box:[,,bw,bh]})=>{
      if(kind==='panel')return Math.min(bw,bh)>=4&&score>=(hue==='blue'?76:74)
      if(hue==='white')return score>=38
      if(hue==='red')return score>=53||score>=43&&Math.max(bw,bh)<=7
      return score>=(hue==='gold'?53:68)
    })
    return distinct(selected).map(item=>{
      const [x,y,bw,bh]=item.box
      return {...item,box:[x*s,y*s,Math.min(width-x*s,bw*s),Math.min(height-y*s,bh*s)],
        at:item.at.map((z,j)=>Math.min(j?height-1:width-1,Math.round(z*s)))}
    })
  }
  return {find}
})

;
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

;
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

;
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

;
/* Measure repeated straight edges and broad fields of landscape colour.
   Use a small analysis grid only. The output is always at the source coordinates. */
(function(root,make){
  if(typeof module!=='undefined'&&module.exports)module.exports=make()
  else root.NeonBalance=make()
})(globalThis,()=>{
  'use strict'
  function ramp(a,b,value){
    const u=Math.max(0,Math.min(1,(value-a)/(b-a)))
    return u*u*(3-2*u)
  }
  function assess(input,w,h,stats,day){
    const scale=Math.min(1,240/Math.max(w,h))
    const width=Math.max(1,Math.round(w*scale)),height=Math.max(1,Math.round(h*scale))
    const luma=new Float32Array(width*height)
    let visible=0
    for(let y=0;y<height;y++){
      const y0=Math.floor(y*h/height),y1=Math.floor((y+1)*h/height)
      for(let x=0;x<width;x++){
        const x0=Math.floor(x*w/width),x1=Math.floor((x+1)*w/width)
        let n=0,s=0
        for(let yy=y0;yy<y1;yy++)for(let i=4*(yy*w+x0),end=4*(yy*w+x1);i<end;i+=4){
          if(input[i+3]!==255)continue
          s+=54*input[i]+183*input[i+1]+19*input[i+2];n++
        }
        visible+=n
        luma[y*width+x]=n? s/(256*n):NaN
      }
    }
    // Directional contrast must persist across neighbouring rows / columns.
    // A single horizon or a few light points cannot establish a building.
    const gx=new Float32Array(luma.length),gy=new Float32Array(luma.length)
    const dx=new Float32Array(luma.length),dy=new Float32Array(luma.length)
    for(let y=1;y<height-1;y++)for(let x=1;x<width-1;x++){
      const i=y*width+x
      const a=luma[i+1]-luma[i-1],b=luma[i+width]-luma[i-width]
      if(!Number.isFinite(luma[i]+a+b))continue
      dx[i]=a;dy[i]=b
      gx[i]=Math.sign(a)*ramp(10,46,Math.abs(a)-1.5*Math.abs(b))
      gy[i]=Math.sign(b)*ramp(10,46,Math.abs(b)-1.5*Math.abs(a))
    }
    const line=(g,i,s)=>ramp(2.3,4.6,Math.abs(g[i-2*s]+g[i-s]+g[i]+g[i+s]+g[i+2*s]))
    // Receding window rows and rooflines can run diagonally in perspective.
    // Measure signed contrast across a line and reject variation along it.
    function oblique(i,sx,sy){
      let sum=0
      for(let t=-3;t<=3;t++){
        const j=i+Math.round(t*sy)*width+Math.round(t*sx)
        const cross=dy[j]*sx-dx[j]*sy
        const along=dx[j]*sx+dy[j]*sy
        sum+=Math.sign(cross)*ramp(18,62,Math.abs(cross)-Math.abs(along))
      }
      return ramp(3.9,6.1,Math.abs(sum))
    }
    const cols=12,rows=12
    const local=new Float32Array(cols*rows)
    let v=0,u=0
    for(let y=2;y<height-2;y++)for(let x=2;x<width-2;x++){
      const i=y*width+x
      let a=line(gx,i,width),b=line(gy,i,1)
      if(x>=3&&x<width-3&&y>=3&&y<height-3&&Math.abs(dx[i])+Math.abs(dy[i])>16){
        const diag=.5*Math.max(oblique(i,1,1),oblique(i,1,-1))
        a=Math.max(a,diag,oblique(i,.5,1),oblique(i,-.5,1))
        b=Math.max(b,diag,oblique(i,1,.5),oblique(i,1,-.5))
      }
      v+=a;u+=b
      local[Math.floor(y*rows/height)*cols+Math.floor(x*cols/width)]+=a+b
    }
    const vertical=v/luma.length,horizontal=u/luma.length
    const coverage=ramp(.25,.75,visible/(w*h))
    const structure=Math.sqrt(vertical*horizontal)
    const urban=ramp(.011,.046,structure)*coverage*ramp(24,64,Math.min(width,height))
    const landscape=Math.max(ramp(.05,.26,day.blue),ramp(.05,.24,day.green),ramp(.06,.24,day.rose))
    const nature=day.amount*(.45+.55*landscape)
    // Mix evidence over overlapping neighbourhoods. An open stretch of sky
    // above a facade should not get the same gain as the windows below it.
    const grid=new Float32Array(cols*rows)
    for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
      let count=0,sum=0
      for(let v=Math.max(0,y-1);v<=Math.min(y+1,rows-1);v++)
        for(let u=Math.max(0,x-1);u<=Math.min(x+1,cols-1);u++){
          const weight=(u===x?2:1)*(v===y?2:1)
          sum+=weight*local[v*cols+u];count+=weight
        }
      const built=ramp(.008,.09,sum*cols*rows/(count*luma.length))
      const city=urban*(.50+.50*built)*(1-nature*(1-built))
      const open=nature*(1-.25*urban)*(1-.95*built*ramp(0,.30,urban))
      grid[y*cols+x]=.22*city-.095*open
    }
    return {vertical,horizontal,urban,nature,cols,rows,grid,daylight:ramp(68,133,stats.p50)}
  }
  // Hold both sides of sharp strokes, including dark ink next to a bright sign.
  function edge(input,i,x,y,w,h,luma){
    const diff=j=>input[j+3]===255?Math.abs(luma-(.2126*input[j]+.7152*input[j+1]+.0722*input[j+2])):0
    return Math.max(x?diff(i-4):0,x+1<w?diff(i+4):0,y?diff(i-w*4):0,y+1<h?diff(i+w*4):0)
  }
  function adjust(input,pixels,w,h,guards,field){
    if(!field||(!field.urban&&!field.nature))return 'standard'
    const {grid,cols,rows,daylight}=field
    // Interpolate weights, never RGB samples. Work on the signed change
    // relative to the source and cap added city colour before the gamut edge.
    let plus=0,minus=0,count=0
    const row=new Float32Array(cols)
    for(let y=0;y<h;y++){
      const gy=Math.min(rows-1,Math.max(0,(y+.5)*rows/h-.5)),y0=Math.floor(gy),ty=gy-y0
      const top=y0*cols,bot=Math.min(rows-1,y0+1)*cols
      for(let j=0;j<cols;j++)row[j]=grid[top+j]*(1-ty)+grid[bot+j]*ty
      for(let x=0;x<w;x++){
        const k=y*w+x,i=k*4
        if(input[i+3]!==255)continue
        count++
        const gx=Math.min(cols-1,Math.max(0,(x+.5)*cols/w-.5)),x0=Math.floor(gx),tx=gx-x0
        const strength=row[x0]*(1-tx)+row[Math.min(cols-1,x0+1)]*tx
        if(Math.abs(strength)<.001)continue
        let weight=strength
        if(strength>0){
          const a=input[i],b=input[i+1],c=input[i+2]
          const span=Math.max(a,b,c)-Math.min(a,b,c)
          const luma=.2126*a+.7152*b+.0722*c
          const hue=(b-c)/Math.max(1,a-c)
          const warmth=ramp(8,32,a-c)*ramp(.05,.21,hue)*(1-ramp(.53,.70,hue))
          // Diffuse daylight on painted surfaces often produces moderate
          // highlight scores. Keep the strong protection for actual lights.
          const paint=daylight*ramp(28,70,span)
          const shield=Math.max(.82*(1-daylight)*warmth,ramp(0,70,guards.skin[k]),ramp(110*paint,160,guards.bright[k]),
            ramp(15,24,edge(input,i,x,y,w,h,luma)),
            ramp(0,130,guards.shadow[k]),1-ramp(14,53,luma),ramp(176+22*paint,229,luma))
          // Keep daytime greys neutral and preserve existing coloured light.
          const neutral=daylight*(1-ramp(22,41,span))*ramp(25,62,luma)
          weight=strength*(1-shield)*(1-neutral)*(1+.40*paint)
        }
        for(let j=i;j<i+3;j++){
          const d=pixels[j]-input[j]
          if(!d)continue
          const room=d>0?255-pixels[j]:pixels[j]
          const by=weight<0?-Math.min(7,Math.round(-weight*Math.abs(d))):
            Math.min(4,Math.max(0,room-1),Math.round(weight*Math.abs(d)*ramp(1,22,room)))
          if(!by)continue
          pixels[j]+=Math.sign(d)*by
          if(by>0)plus+=by
          else minus-=by
        }
      }
    }
    if(plus+minus<=count*.045)return 'standard'
    if(plus>2*minus)return 'urban'
    if(minus>2*plus&&field.nature>field.urban)return 'landscape'
    return 'mixed'
  }
  return {assess,adjust}
})

;
/* Shared whole-image looks. Only the original pixel at each position is graded. */
(function(root, make) {
  if (typeof module!=='undefined' && module.exports) {
    module.exports=make(require('./grade.js'),{
      ...require('../profiles/b2.json'),...require('../profiles/b21.json')
    },require('./recipe.js'),require('./emitters.js'),require('./protect.js'),require('./outdoor.js'),require('./balance.js'))
  } else root.NeonLooks=make(root.NeonHK,root.NeonProfile,root.NeonRecipe,root.NeonEmitters,root.NeonProtect,root.NeonOutdoor,root.NeonBalance)
})(globalThis,(tone,profile,recipe,detector,protect,outdoor,balance)=>{
  'use strict'
  const options=Object.freeze([
    Object.freeze({id:'natural',title:'自然',amount:.74,green:12.5,gold:24,red:1.07,depth:.89}),
    Object.freeze({id:'vivid',title:'明显',amount:1,green:16.5,gold:33,red:1.13,depth:1.08})
  ])
  function plan(input,width,height,{emitters}={}){
    if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||
       width*height*4!==input.length)throw Error('Expected an RGBA frame')
    const stats=tone.analyze(input,4)
    const baseline=tone.plan(stats,profile)
    const reference=options.map(({id,title,amount,green,gold,red,depth})=>({
      id,title,amount,params:{...baseline,green,gold,red,depth:baseline.depth*depth}
    }))
    const lights=emitters??(stats.p50<125&&Math.min(width,height)>=96?
      detector.find(input,width,height):[])
    const metrics=recipe.observe(input,width,height,lights)
    const adjustments=recipe.decide(stats,metrics)
    const daylight=outdoor.assess(input,width,height,stats)
    const field=balance.assess(input,width,height,stats,daylight)
    const looks=reference.map(look=>({...recipe.tune(look,adjustments),restraint:daylight.amount,field}))
    return {stats,looks,metrics,adjustments,reference,daylight,emitters:lights}
  }
  function renderLook(input,look,guards){
    const pixels=tone.draw(input,4,look.params,look.amount)
    if(guards)protect.blend(input,pixels,guards)
    return {...look,pixels}
  }
  // Scale the protected grade's difference from the original in one pass.
  // Recompute from the source for each preset, never from an earlier output.
  const boost=.16
  function strengthen(input,choice,guards,gain,limit){
    const {pixels}=choice
    for(let k=0,i=0;i<pixels.length;k++,i+=4){
      if(input[i+3]!==255)continue
      const protectedShare=Math.max(guards.skin[k],guards.bright[k],guards.shadow[k])/255
      const weight=gain*(1-protectedShare)
      if(!weight)continue
      for(let j=i;j<i+3;j++){
        const d=pixels[j]-input[j]
        const room=d>0?255-pixels[j]:pixels[j]
        const amount=Math.min(limit,Math.round(Math.abs(d)*weight*Math.min(1,room/20)),Math.max(0,room-1))
        if(!amount)continue
        const shift=d>0?amount:-amount
        pixels[j]+=shift
      }
    }
    return choice
  }
  function grade073(input,width,height,look,guards=protect.maps(input,width,height)){
    return strengthen(input,renderLook(input,look,guards),guards,boost,6)
  }
  function grade080(input,width,height,look,guards=protect.maps(input,width,height)){
    const choice=grade073(input,width,height,look,guards)
    choice.daylightAdjusted=false
    outdoor.soften(input,choice.pixels,look.restraint,choice)
    return choice
  }
  function apply(input,width,height,look,guards=protect.maps(input,width,height)){
    const choice=grade080(input,width,height,look,guards)
    choice.balance=balance.adjust(input,choice.pixels,width,height,guards,look.field)
    if(choice.balance==='standard'&&choice.daylightAdjusted)choice.balance='daylight'
    return choice
  }
  // Diagnostics only. Reproduce v0.7.2 for comparisons on the same source.
  function previous(input,width,height,look,guards=protect.maps(input,width,height)){
    return strengthen(input,renderLook(input,look,guards),guards,.06,3)
  }
  function protectedOnly(input,width,height,look,guards=protect.maps(input,width,height)){
    return renderLook(input,look,guards)
  }
  function withoutProtection(input,width,height,look){
    return renderLook(input,look,null)
  }
  function twoLevels(input,width,height,context){
    const analysis=plan(input,width,height,context)
    const guards=protect.maps(input,width,height)
    const choices=analysis.looks.map(p=>apply(input,width,height,p,guards))
    return {stats:analysis.stats,analysis,guards,choices,selected:choices[0].pixels}
  }
  return {twoLevels,options,plan,apply,grade080,grade073,previous,protectedOnly,withoutProtection,boost}
})

;
/* Smooth semantic weights only. Every RGB adjustment uses the signed shift
   at that same pixel, referenced to the original 0.8.1 look. */
(function(root,make){
  if(typeof module!=='undefined'&&module.exports)module.exports=make()
  else root.NeonFinish=make()
})(globalThis,()=>{
  'use strict'
  const groups={
    architecture:[1,2,9,15,26,33,39,43,49,62,85],
    sign:[37,44,83,88],person:[13],sky:[3],water:[22,27,61,109,129],
    sand:[47],land:[5,10,17,18,30,35,67,69,73],surface:[4,7,12,14,53],
    vehicle:[21,81,84,103]
  }
  const names=new Array(151).fill('other')
  for(const [name,ids] of Object.entries(groups))for(const id of ids)names[id]=name
  const anchor={architecture:.14,sign:.18,person:-.34,sky:-.12,water:-.12,sand:-.10,land:-.10,surface:-.13,vehicle:.025,other:0}
  function ramp(a,b,v){return Math.min(1,Math.max(0,(v-a)/(b-a)))}
  function map(mask){
    const {side,labels,scores}=mask
    const field=new Float32Array(side*side),counts={}
    for(let y=0;y<side;y++)for(let x=0;x<side;x++){
      const i=y*side+x,name=names[labels[i]]
      field[i]=anchor[name]*scores[i]/255
      if(scores[i]>90&&x>=mask.dx&&y>=mask.dy&&x<side-mask.dx&&y<side-mask.dy)
        counts[name]=(counts[name]||0)+1
    }
    const regions=Object.keys(counts).filter(k=>k!=='other'&&counts[k]>.035*(side-2*mask.dx)*(side-2*mask.dy))
      .sort((a,b)=>counts[b]-counts[a]).slice(0,3)
    const smooth=new Float32Array(field.length)
    for(let y=0;y<side;y++)for(let x=0;x<side;x++){
      let total=0
      for(let v=-1;v<=1;v++)for(let u=-1;u<=1;u++){
        const i=Math.min(side-1,Math.max(0,y+v))*side+Math.min(side-1,Math.max(0,x+u))
        total+=field[i]*(u?1:2)*(v?1:2)
      }
      smooth[y*side+x]=total/16
    }
    return {...mask,regions,field:smooth}
  }
  function contrast(p,i,y){
    return p[i+3]===255?Math.abs((54*p[i]+183*p[i+1]+19*p[i+2])/256-y):0
  }
  function finish(frame,mask){
    const {input,w,h,choices,guards}=frame
    const m=mask?map(mask):null
    const nature=choices[0].field.nature,day=choices[0].field.daylight
    const row=m?new Float32Array(m.side):null
    for(let y=0;y<h;y++){
      if(m){
        const fy=Math.min(m.side-1,m.dy+y*(m.scaleY??m.scale)),iy=Math.floor(fy),t=fy-iy
        const a=iy*m.side,b=Math.min(iy+1,m.side-1)*m.side
        for(let i=0;i<m.side;i++)row[i]=m.field[a+i]*(1-t)+m.field[b+i]*t
      }
      for(let x=0;x<w;x++){
        const k=y*w+x,i=k*4
        if(input[i+3]!==255)continue
        let semantic=0
        if(m){
          const fx=Math.min(m.side-1,m.dx+x*m.scale),ix=Math.floor(fx),t=fx-ix
          semantic=row[ix]*(1-t)+row[Math.min(ix+1,m.side-1)]*t
        }
        const r=input[i],g=input[i+1],b=input[i+2],Y=(54*r+183*g+19*b)/256
        const span=Math.max(r,g,b)-Math.min(r,g,b)
        const neutral=day*(1-ramp(12,37,span))*ramp(32,90,Y)
        const protect=Math.max(ramp(0,115,guards.skin[k]),ramp(0,180,guards.bright[k]),
          ramp(0,130,guards.shadow[k]),1-ramp(5,42,Y),ramp(175,225,Y),neutral*.92)
        const red=ramp(38,105,r-g)*ramp(45,115,r-b)
        // Respect both sides of fine high-contrast strokes.
        const edge=Math.max(x?contrast(input,i-4,Y):0,x+1<w?contrast(input,i+4,Y):0,
          y?contrast(input,i-4*w,Y):0,y+1<h?contrast(input,i+4*w,Y):0)
        const gain=(.395-.14*nature+semantic+.075*red)*(1-protect)*(1-ramp(14,23,edge))
        const blue=ramp(3,19,b-r)*ramp(-26,1,b-g)*ramp(.15,.55,nature)
        if(gain<=0)continue
        for(let s=0;s<2;s++){
          const p=choices[s].pixels
          // In strongly coloured sky and water, spend the additional
          // strength on light/dark contrast instead of more cyan.
          const dr=p[i]-r,dg=p[i+1]-g,db=p[i+2]-b
          const limit=blue*ramp(6,13,Math.max(dr,dg,db)-Math.min(dr,dg,db))
          const mid=dr+dg+db-Math.max(dr,dg,db)-Math.min(dr,dg,db)
          const light=limit*gain*Math.max(-16,Math.min(16,mid*2))
          for(let j=i;j<i+3;j++){
            const d=p[j]-input[j]
            if(p[j]===0||p[j]===255)continue
            const step=d*gain*(s?1.1:1)*(1-limit)+light
            const room=step>0?255-p[j]:p[j]
            p[j]+=Math.sign(step)*Math.min(s?9:7,room-1,Math.round(Math.abs(step)*ramp(1,22,room)))
          }
        }
      }
    }
    frame.vision=m?'pp-mobileseg':'local'
    frame.regions=m?.regions||[]
    return frame
  }
  return {finish,groups}
})

;
/* Shared deterministic entry point. Image decoding and PNG encoding belong
   to the host. Comparison, zoom and annotations never enter this API. */
(function(root,make){
  if(typeof module!=='undefined'&&module.exports)module.exports=make(require('./atmosphere.js'),require('./finish.js'))
  else root.NeonEngine=make(root.NeonLooks,root.NeonFinish)
})(globalThis,(looks,finish)=>{
  'use strict'
  function size(width,height){
    if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1)
      throw RangeError('Expected positive integer dimensions')
    const factor=Math.min(1,Math.sqrt(3400000/(width*height)),5000/Math.max(width,height))
    const w=Math.max(1,Math.round(width*factor)),h=Math.max(1,Math.round(height*factor))
    return {w,h,reduced:w!==width||h!==height}
  }
  function baseline(input,w,h){
    size(w,h)
    if(!(input instanceof Uint8Array||input instanceof Uint8ClampedArray)||input.length!==w*h*4)
      throw TypeError('Expected one RGBA frame')
    return {input,w,h,...looks.twoLevels(input,w,h)}
  }
  function prepare(input,w,h,mask=null){return finish.finish(baseline(input,w,h),mask)}
  // The full-frame buffer backs both the preview and the PNG.
  function select(frame,options={}){
    const {style='natural'}=options
    if(Object.keys(options).some(key=>key!=='style'))throw RangeError('Only style is supported')
    const choice=frame.choices.find(item=>item.id===style)
    if(!choice)throw RangeError('Style must be natural or vivid')
    return Object.freeze({pixels:choice.pixels,width:frame.w,height:frame.h,style,title:choice.title,balance:choice.balance,
      filename:'NeonHK-'+style+'.png'})
  }
  function render(input,w,h,options){
    return select(prepare(input,w,h),options)
  }
  // Compare decoded bytes and geometry, not the container or screen size.
  function verify(expected,actual){
    const {width,height,pixels}=expected
    if(width!==actual.width||height!==actual.height||
        pixels.length!==width*height*4||actual.pixels.length!==pixels.length)
      throw Error('PNG dimensions or RGBA length changed')
    let mismatches=0,maxDifference=0
    for(let i=0;i<pixels.length;i+=4){
      let delta=0
      for(let c=0;c<4;c++)delta=Math.max(delta,Math.abs(pixels[i+c]-actual.pixels[i+c]))
      if(delta>0)mismatches++
      maxDifference=Math.max(maxDifference,delta)
    }
    if(mismatches)throw Error('PNG round trip changed '+mismatches+' pixels (max channel delta '+maxDifference+')')
    return {width,height,checkedPixels:width*height,mismatches,maxDifference}
  }
  return {size,baseline,prepare,select,render,verify}
})

;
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

;
// Shared admission checks for the studio and the local tool. Read only
// chunk headers here. The host decoder must still validate the image.
(function(root,make){
  if(typeof module!=='undefined'&&module.exports)module.exports=make()
  else root.NeonInput=make()
})(globalThis,()=>{
  'use strict'
  function fail(code,message){throw Object.assign(new Error(message),{code})}
  const invalid=()=>fail('DECODE','照片无法读取，请检查文件是否完整。')
  const animation=()=>fail('ANIMATED','暂不支持动图，请选择一张静态照片。')
  async function inspect(blob){
    if(!blob.size)invalid()
    async function view(offset,length){
      return new DataView(await blob.slice(offset,offset+length).arrayBuffer())
    }
    const head=await view(0,32)
    if(head.byteLength>=3&&head.getUint16(0)===0xffd8&&head.getUint8(2)===255)return 'jpeg'
    if(head.byteLength>=8&&head.getUint32(0)===0x89504e47&&head.getUint32(4)===0x0d0a1a0a){
      // A valid APNG contains acTL before the first IDAT.
      for(let offset=8;offset+12<=blob.size;){
        const chunk=await view(offset,8),kind=chunk.getUint32(4)
        const next=offset+12+chunk.getUint32(0)
        if(next>blob.size)invalid()
        if(kind===0x6163544c)animation()
        if(kind===0x49444154)return 'png'
        offset=next
      }
      invalid()
    }
    if(head.byteLength>=21&&head.getUint32(0)===0x52494646&&head.getUint32(8)===0x57454250){
      if(head.getUint32(12)===0x56503858&&(head.getUint8(20)&2))animation()
      return 'webp'
    }
    fail('FORMAT','请选择 JPG、PNG 或 WebP 静态照片。')
  }
  function filename(name,style,n=1){
    const base=String(name).replace(/\.[^.]+$/,'').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').trim()
    const prefix=Array.from(base).slice(0,48).join('')||'Photo'
    return prefix+'-NeonHK-'+style+(n>1?'-'+n:'')+'.png'
  }
  return {inspect,filename}
})

;/*!
 * ONNX Runtime Web v1.22.0
 * Copyright (c) Microsoft Corporation. All rights reserved.
 * Licensed under the MIT License.
 */
"use strict";var ort=(()=>{var je=Object.defineProperty;var An=Object.getOwnPropertyDescriptor;var On=Object.getOwnPropertyNames;var In=Object.prototype.hasOwnProperty;var Ve=(e=>typeof require<"u"?require:typeof Proxy<"u"?new Proxy(e,{get:(t,n)=>(typeof require<"u"?require:t)[n]}):e)(function(e){if(typeof require<"u")return require.apply(this,arguments);throw Error('Dynamic require of "'+e+'" is not supported')});var E=(e,t)=>()=>(e&&(t=e(e=0)),t);var be=(e,t)=>{for(var n in t)je(e,n,{get:t[n],enumerable:!0})},Pn=(e,t,n,o)=>{if(t&&typeof t=="object"||typeof t=="function")for(let r of On(t))!In.call(e,r)&&r!==n&&je(e,r,{get:()=>t[r],enumerable:!(o=An(t,r))||o.enumerable});return e};var Ye=e=>Pn(je({},"__esModule",{value:!0}),e);var ge,J,re,Ln,mt,qe=E(()=>{"use strict";ge=new Map,J=[],re=(e,t,n)=>{if(t&&typeof t.init=="function"&&typeof t.createInferenceSessionHandler=="function"){let o=ge.get(e);if(o===void 0)ge.set(e,{backend:t,priority:n});else{if(o.priority>n)return;if(o.priority===n&&o.backend!==t)throw new Error(`cannot register backend "${e}" using priority ${n}`)}if(n>=0){let r=J.indexOf(e);r!==-1&&J.splice(r,1);for(let i=0;i<J.length;i++)if(ge.get(J[i]).priority<=n){J.splice(i,0,e);return}J.push(e)}return}throw new TypeError("not a valid backend")},Ln=async e=>{let t=ge.get(e);if(!t)return"backend not found.";if(t.initialized)return t.backend;if(t.aborted)return t.error;{let n=!!t.initPromise;try{return n||(t.initPromise=t.backend.init(e)),await t.initPromise,t.initialized=!0,t.backend}catch(o){return n||(t.error=`${o}`,t.aborted=!0),t.error}finally{delete t.initPromise}}},mt=async e=>{let t=e.executionProviders||[],n=t.map(u=>typeof u=="string"?u:u.name),o=n.length===0?J:n,r,i=[],a=new Set;for(let u of o){let f=await Ln(u);typeof f=="string"?i.push({name:u,err:f}):(r||(r=f),r===f&&a.add(u))}if(!r)throw new Error(`no available backend found. ERR: ${i.map(u=>`[${u.name}] ${u.err}`).join(", ")}`);for(let{name:u,err:f}of i)n.includes(u)&&console.warn(`removing requested execution provider "${u}" from session options because it is not available: ${f}`);let s=t.filter(u=>a.has(typeof u=="string"?u:u.name));return[r,new Proxy(e,{get:(u,f)=>f==="executionProviders"?s:Reflect.get(u,f)})]}});var wt=E(()=>{"use strict";qe()});var ht,yt=E(()=>{"use strict";ht="1.22.0"});var bt,C,Je=E(()=>{"use strict";yt();bt="warning",C={wasm:{},webgl:{},webgpu:{},versions:{common:ht},set logLevel(e){if(e!==void 0){if(typeof e!="string"||["verbose","info","warning","error","fatal"].indexOf(e)===-1)throw new Error(`Unsupported logging level: ${e}`);bt=e}},get logLevel(){return bt}};Object.defineProperty(C,"logLevel",{enumerable:!0})});var O,gt=E(()=>{"use strict";Je();O=C});var Et,Tt,St=E(()=>{"use strict";Et=(e,t)=>{let n=typeof document<"u"?document.createElement("canvas"):new OffscreenCanvas(1,1);n.width=e.dims[3],n.height=e.dims[2];let o=n.getContext("2d");if(o!=null){let r,i;t?.tensorLayout!==void 0&&t.tensorLayout==="NHWC"?(r=e.dims[2],i=e.dims[3]):(r=e.dims[3],i=e.dims[2]);let a=t?.format!==void 0?t.format:"RGB",s=t?.norm,u,f;s===void 0||s.mean===void 0?u=[255,255,255,255]:typeof s.mean=="number"?u=[s.mean,s.mean,s.mean,s.mean]:(u=[s.mean[0],s.mean[1],s.mean[2],0],s.mean[3]!==void 0&&(u[3]=s.mean[3])),s===void 0||s.bias===void 0?f=[0,0,0,0]:typeof s.bias=="number"?f=[s.bias,s.bias,s.bias,s.bias]:(f=[s.bias[0],s.bias[1],s.bias[2],0],s.bias[3]!==void 0&&(f[3]=s.bias[3]));let c=i*r,l=0,d=c,p=c*2,w=-1;a==="RGBA"?(l=0,d=c,p=c*2,w=c*3):a==="RGB"?(l=0,d=c,p=c*2):a==="RBG"&&(l=0,p=c,d=c*2);for(let b=0;b<i;b++)for(let I=0;I<r;I++){let m=(e.data[l++]-f[0])*u[0],h=(e.data[d++]-f[1])*u[1],P=(e.data[p++]-f[2])*u[2],g=w===-1?255:(e.data[w++]-f[3])*u[3];o.fillStyle="rgba("+m+","+h+","+P+","+g+")",o.fillRect(I,b,1,1)}if("toDataURL"in n)return n.toDataURL();throw new Error("toDataURL is not supported")}else throw new Error("Can not access image data")},Tt=(e,t)=>{let n=typeof document<"u"?document.createElement("canvas").getContext("2d"):new OffscreenCanvas(1,1).getContext("2d"),o;if(n!=null){let r,i,a;t?.tensorLayout!==void 0&&t.tensorLayout==="NHWC"?(r=e.dims[2],i=e.dims[1],a=e.dims[3]):(r=e.dims[3],i=e.dims[2],a=e.dims[1]);let s=t!==void 0&&t.format!==void 0?t.format:"RGB",u=t?.norm,f,c;u===void 0||u.mean===void 0?f=[255,255,255,255]:typeof u.mean=="number"?f=[u.mean,u.mean,u.mean,u.mean]:(f=[u.mean[0],u.mean[1],u.mean[2],255],u.mean[3]!==void 0&&(f[3]=u.mean[3])),u===void 0||u.bias===void 0?c=[0,0,0,0]:typeof u.bias=="number"?c=[u.bias,u.bias,u.bias,u.bias]:(c=[u.bias[0],u.bias[1],u.bias[2],0],u.bias[3]!==void 0&&(c[3]=u.bias[3]));let l=i*r;if(t!==void 0&&(t.format!==void 0&&a===4&&t.format!=="RGBA"||a===3&&t.format!=="RGB"&&t.format!=="BGR"))throw new Error("Tensor format doesn't match input tensor dims");let d=4,p=0,w=1,b=2,I=3,m=0,h=l,P=l*2,g=-1;s==="RGBA"?(m=0,h=l,P=l*2,g=l*3):s==="RGB"?(m=0,h=l,P=l*2):s==="RBG"&&(m=0,P=l,h=l*2),o=n.createImageData(r,i);for(let S=0;S<i*r;p+=d,w+=d,b+=d,I+=d,S++)o.data[p]=(e.data[m++]-c[0])*f[0],o.data[w]=(e.data[h++]-c[1])*f[1],o.data[b]=(e.data[P++]-c[2])*f[2],o.data[I]=g===-1?255:(e.data[g++]-c[3])*f[3]}else throw new Error("Can not access image data");return o}});var Ze,At,Ot,It,Pt,Lt,xt=E(()=>{"use strict";Ee();Ze=(e,t)=>{if(e===void 0)throw new Error("Image buffer must be defined");if(t.height===void 0||t.width===void 0)throw new Error("Image height and width must be defined");if(t.tensorLayout==="NHWC")throw new Error("NHWC Tensor layout is not supported yet");let{height:n,width:o}=t,r=t.norm??{mean:255,bias:0},i,a;typeof r.mean=="number"?i=[r.mean,r.mean,r.mean,r.mean]:i=[r.mean[0],r.mean[1],r.mean[2],r.mean[3]??255],typeof r.bias=="number"?a=[r.bias,r.bias,r.bias,r.bias]:a=[r.bias[0],r.bias[1],r.bias[2],r.bias[3]??0];let s=t.format!==void 0?t.format:"RGBA",u=t.tensorFormat!==void 0&&t.tensorFormat!==void 0?t.tensorFormat:"RGB",f=n*o,c=u==="RGBA"?new Float32Array(f*4):new Float32Array(f*3),l=4,d=0,p=1,w=2,b=3,I=0,m=f,h=f*2,P=-1;s==="RGB"&&(l=3,d=0,p=1,w=2,b=-1),u==="RGBA"?P=f*3:u==="RBG"?(I=0,h=f,m=f*2):u==="BGR"&&(h=0,m=f,I=f*2);for(let S=0;S<f;S++,d+=l,w+=l,p+=l,b+=l)c[I++]=(e[d]+a[0])/i[0],c[m++]=(e[p]+a[1])/i[1],c[h++]=(e[w]+a[2])/i[2],P!==-1&&b!==-1&&(c[P++]=(e[b]+a[3])/i[3]);return u==="RGBA"?new U("float32",c,[1,4,n,o]):new U("float32",c,[1,3,n,o])},At=async(e,t)=>{let n=typeof HTMLImageElement<"u"&&e instanceof HTMLImageElement,o=typeof ImageData<"u"&&e instanceof ImageData,r=typeof ImageBitmap<"u"&&e instanceof ImageBitmap,i=typeof e=="string",a,s=t??{},u=()=>{if(typeof document<"u")return document.createElement("canvas");if(typeof OffscreenCanvas<"u")return new OffscreenCanvas(1,1);throw new Error("Canvas is not supported")},f=c=>typeof HTMLCanvasElement<"u"&&c instanceof HTMLCanvasElement||c instanceof OffscreenCanvas?c.getContext("2d"):null;if(n){let c=u();c.width=e.width,c.height=e.height;let l=f(c);if(l!=null){let d=e.height,p=e.width;if(t!==void 0&&t.resizedHeight!==void 0&&t.resizedWidth!==void 0&&(d=t.resizedHeight,p=t.resizedWidth),t!==void 0){if(s=t,t.tensorFormat!==void 0)throw new Error("Image input config format must be RGBA for HTMLImageElement");s.tensorFormat="RGBA",s.height=d,s.width=p}else s.tensorFormat="RGBA",s.height=d,s.width=p;l.drawImage(e,0,0),a=l.getImageData(0,0,p,d).data}else throw new Error("Can not access image data")}else if(o){let c,l;if(t!==void 0&&t.resizedWidth!==void 0&&t.resizedHeight!==void 0?(c=t.resizedHeight,l=t.resizedWidth):(c=e.height,l=e.width),t!==void 0&&(s=t),s.format="RGBA",s.height=c,s.width=l,t!==void 0){let d=u();d.width=l,d.height=c;let p=f(d);if(p!=null)p.putImageData(e,0,0),a=p.getImageData(0,0,l,c).data;else throw new Error("Can not access image data")}else a=e.data}else if(r){if(t===void 0)throw new Error("Please provide image config with format for Imagebitmap");let c=u();c.width=e.width,c.height=e.height;let l=f(c);if(l!=null){let d=e.height,p=e.width;return l.drawImage(e,0,0,p,d),a=l.getImageData(0,0,p,d).data,s.height=d,s.width=p,Ze(a,s)}else throw new Error("Can not access image data")}else{if(i)return new Promise((c,l)=>{let d=u(),p=f(d);if(!e||!p)return l();let w=new Image;w.crossOrigin="Anonymous",w.src=e,w.onload=()=>{d.width=w.width,d.height=w.height,p.drawImage(w,0,0,d.width,d.height);let b=p.getImageData(0,0,d.width,d.height);s.height=d.height,s.width=d.width,c(Ze(b.data,s))}});throw new Error("Input data provided is not supported - aborted tensor creation")}if(a!==void 0)return Ze(a,s);throw new Error("Input data provided is not supported - aborted tensor creation")},Ot=(e,t)=>{let{width:n,height:o,download:r,dispose:i}=t,a=[1,o,n,4];return new U({location:"texture",type:"float32",texture:e,dims:a,download:r,dispose:i})},It=(e,t)=>{let{dataType:n,dims:o,download:r,dispose:i}=t;return new U({location:"gpu-buffer",type:n??"float32",gpuBuffer:e,dims:o,download:r,dispose:i})},Pt=(e,t)=>{let{dataType:n,dims:o,download:r,dispose:i}=t;return new U({location:"ml-tensor",type:n??"float32",mlTensor:e,dims:o,download:r,dispose:i})},Lt=(e,t,n)=>new U({location:"cpu-pinned",type:e,data:t,dims:n??[t.length]})});var Z,de,vt,Bt,Ut=E(()=>{"use strict";Z=new Map([["float32",Float32Array],["uint8",Uint8Array],["int8",Int8Array],["uint16",Uint16Array],["int16",Int16Array],["int32",Int32Array],["bool",Uint8Array],["float64",Float64Array],["uint32",Uint32Array],["int4",Uint8Array],["uint4",Uint8Array]]),de=new Map([[Float32Array,"float32"],[Uint8Array,"uint8"],[Int8Array,"int8"],[Uint16Array,"uint16"],[Int16Array,"int16"],[Int32Array,"int32"],[Float64Array,"float64"],[Uint32Array,"uint32"]]),vt=!1,Bt=()=>{if(!vt){vt=!0;let e=typeof BigInt64Array<"u"&&BigInt64Array.from,t=typeof BigUint64Array<"u"&&BigUint64Array.from,n=globalThis.Float16Array,o=typeof n<"u"&&n.from;e&&(Z.set("int64",BigInt64Array),de.set(BigInt64Array,"int64")),t&&(Z.set("uint64",BigUint64Array),de.set(BigUint64Array,"uint64")),o?(Z.set("float16",n),de.set(n,"float16")):Z.set("float16",Uint16Array)}}});var _t,Mt,Dt=E(()=>{"use strict";Ee();_t=e=>{let t=1;for(let n=0;n<e.length;n++){let o=e[n];if(typeof o!="number"||!Number.isSafeInteger(o))throw new TypeError(`dims[${n}] must be an integer, got: ${o}`);if(o<0)throw new RangeError(`dims[${n}] must be a non-negative integer, got: ${o}`);t*=o}return t},Mt=(e,t)=>{switch(e.location){case"cpu":return new U(e.type,e.data,t);case"cpu-pinned":return new U({location:"cpu-pinned",data:e.data,type:e.type,dims:t});case"texture":return new U({location:"texture",texture:e.texture,type:e.type,dims:t});case"gpu-buffer":return new U({location:"gpu-buffer",gpuBuffer:e.gpuBuffer,type:e.type,dims:t});case"ml-tensor":return new U({location:"ml-tensor",mlTensor:e.mlTensor,type:e.type,dims:t});default:throw new Error(`tensorReshape: tensor location ${e.location} is not supported`)}}});var U,Ee=E(()=>{"use strict";St();xt();Ut();Dt();U=class{constructor(t,n,o){Bt();let r,i;if(typeof t=="object"&&"location"in t)switch(this.dataLocation=t.location,r=t.type,i=t.dims,t.location){case"cpu-pinned":{let s=Z.get(r);if(!s)throw new TypeError(`unsupported type "${r}" to create tensor from pinned buffer`);if(!(t.data instanceof s))throw new TypeError(`buffer should be of type ${s.name}`);this.cpuData=t.data;break}case"texture":{if(r!=="float32")throw new TypeError(`unsupported type "${r}" to create tensor from texture`);this.gpuTextureData=t.texture,this.downloader=t.download,this.disposer=t.dispose;break}case"gpu-buffer":{if(r!=="float32"&&r!=="float16"&&r!=="int32"&&r!=="int64"&&r!=="uint32"&&r!=="uint8"&&r!=="bool"&&r!=="uint4"&&r!=="int4")throw new TypeError(`unsupported type "${r}" to create tensor from gpu buffer`);this.gpuBufferData=t.gpuBuffer,this.downloader=t.download,this.disposer=t.dispose;break}case"ml-tensor":{if(r!=="float32"&&r!=="float16"&&r!=="int32"&&r!=="int64"&&r!=="uint32"&&r!=="uint64"&&r!=="int8"&&r!=="uint8"&&r!=="bool"&&r!=="uint4"&&r!=="int4")throw new TypeError(`unsupported type "${r}" to create tensor from MLTensor`);this.mlTensorData=t.mlTensor,this.downloader=t.download,this.disposer=t.dispose;break}default:throw new Error(`Tensor constructor: unsupported location '${this.dataLocation}'`)}else{let s,u;if(typeof t=="string")if(r=t,u=o,t==="string"){if(!Array.isArray(n))throw new TypeError("A string tensor's data must be a string array.");s=n}else{let f=Z.get(t);if(f===void 0)throw new TypeError(`Unsupported tensor type: ${t}.`);if(Array.isArray(n)){if(t==="float16"&&f===Uint16Array||t==="uint4"||t==="int4")throw new TypeError(`Creating a ${t} tensor from number array is not supported. Please use ${f.name} as data.`);t==="uint64"||t==="int64"?s=f.from(n,BigInt):s=f.from(n)}else if(n instanceof f)s=n;else if(n instanceof Uint8ClampedArray)if(t==="uint8")s=Uint8Array.from(n);else throw new TypeError("A Uint8ClampedArray tensor's data must be type of uint8");else if(t==="float16"&&n instanceof Uint16Array&&f!==Uint16Array)s=new globalThis.Float16Array(n.buffer,n.byteOffset,n.length);else throw new TypeError(`A ${r} tensor's data must be type of ${f}`)}else if(u=n,Array.isArray(t)){if(t.length===0)throw new TypeError("Tensor type cannot be inferred from an empty array.");let f=typeof t[0];if(f==="string")r="string",s=t;else if(f==="boolean")r="bool",s=Uint8Array.from(t);else throw new TypeError(`Invalid element type of data array: ${f}.`)}else if(t instanceof Uint8ClampedArray)r="uint8",s=Uint8Array.from(t);else{let f=de.get(t.constructor);if(f===void 0)throw new TypeError(`Unsupported type for tensor data: ${t.constructor}.`);r=f,s=t}if(u===void 0)u=[s.length];else if(!Array.isArray(u))throw new TypeError("A tensor's dims must be a number array");i=u,this.cpuData=s,this.dataLocation="cpu"}let a=_t(i);if(this.cpuData&&a!==this.cpuData.length&&!((r==="uint4"||r==="int4")&&Math.ceil(a/2)===this.cpuData.length))throw new Error(`Tensor's size(${a}) does not match data length(${this.cpuData.length}).`);this.type=r,this.dims=i,this.size=a}static async fromImage(t,n){return At(t,n)}static fromTexture(t,n){return Ot(t,n)}static fromGpuBuffer(t,n){return It(t,n)}static fromMLTensor(t,n){return Pt(t,n)}static fromPinnedBuffer(t,n,o){return Lt(t,n,o)}toDataURL(t){return Et(this,t)}toImageData(t){return Tt(this,t)}get data(){if(this.ensureValid(),!this.cpuData)throw new Error("The data is not on CPU. Use `getData()` to download GPU data to CPU, or use `texture` or `gpuBuffer` property to access the GPU data directly.");return this.cpuData}get location(){return this.dataLocation}get texture(){if(this.ensureValid(),!this.gpuTextureData)throw new Error("The data is not stored as a WebGL texture.");return this.gpuTextureData}get gpuBuffer(){if(this.ensureValid(),!this.gpuBufferData)throw new Error("The data is not stored as a WebGPU buffer.");return this.gpuBufferData}get mlTensor(){if(this.ensureValid(),!this.mlTensorData)throw new Error("The data is not stored as a WebNN MLTensor.");return this.mlTensorData}async getData(t){switch(this.ensureValid(),this.dataLocation){case"cpu":case"cpu-pinned":return this.data;case"texture":case"gpu-buffer":case"ml-tensor":{if(!this.downloader)throw new Error("The current tensor is not created with a specified data downloader.");if(this.isDownloading)throw new Error("The current tensor is being downloaded.");try{this.isDownloading=!0;let n=await this.downloader();return this.downloader=void 0,this.dataLocation="cpu",this.cpuData=n,t&&this.disposer&&(this.disposer(),this.disposer=void 0),n}finally{this.isDownloading=!1}}default:throw new Error(`cannot get data from location: ${this.dataLocation}`)}}dispose(){if(this.isDownloading)throw new Error("The current tensor is being downloaded.");this.disposer&&(this.disposer(),this.disposer=void 0),this.cpuData=void 0,this.gpuTextureData=void 0,this.gpuBufferData=void 0,this.mlTensorData=void 0,this.downloader=void 0,this.isDownloading=void 0,this.dataLocation="none"}ensureValid(){if(this.dataLocation==="none")throw new Error("The tensor is disposed.")}reshape(t){if(this.ensureValid(),this.downloader||this.disposer)throw new Error("Cannot reshape a tensor that owns GPU resource.");return Mt(this,t)}}});var N,Xe=E(()=>{"use strict";Ee();N=U});var Ke,Ct,Y,q,Qe=E(()=>{"use strict";Je();Ke=(e,t)=>{(typeof C.trace>"u"?!C.wasm.trace:!C.trace)||console.timeStamp(`${e}::ORT::${t}`)},Ct=(e,t)=>{let n=new Error().stack?.split(/\r\n|\r|\n/g)||[],o=!1;for(let r=0;r<n.length;r++){if(o&&!n[r].includes("TRACE_FUNC")){let i=`FUNC_${e}::${n[r].trim().split(" ")[1]}`;t&&(i+=`::${t}`),Ke("CPU",i);return}n[r].includes("TRACE_FUNC")&&(o=!0)}},Y=e=>{(typeof C.trace>"u"?!C.wasm.trace:!C.trace)||Ct("BEGIN",e)},q=e=>{(typeof C.trace>"u"?!C.wasm.trace:!C.trace)||Ct("END",e)}});var Te,Rt=E(()=>{"use strict";qe();Xe();Qe();Te=class e{constructor(t){this.handler=t}async run(t,n,o){Y();let r={},i={};if(typeof t!="object"||t===null||t instanceof N||Array.isArray(t))throw new TypeError("'feeds' must be an object that use input names as keys and OnnxValue as corresponding values.");let a=!0;if(typeof n=="object"){if(n===null)throw new TypeError("Unexpected argument[1]: cannot be null.");if(n instanceof N)throw new TypeError("'fetches' cannot be a Tensor");if(Array.isArray(n)){if(n.length===0)throw new TypeError("'fetches' cannot be an empty array.");a=!1;for(let f of n){if(typeof f!="string")throw new TypeError("'fetches' must be a string array or an object.");if(this.outputNames.indexOf(f)===-1)throw new RangeError(`'fetches' contains invalid output name: ${f}.`);r[f]=null}if(typeof o=="object"&&o!==null)i=o;else if(typeof o<"u")throw new TypeError("'options' must be an object.")}else{let f=!1,c=Object.getOwnPropertyNames(n);for(let l of this.outputNames)if(c.indexOf(l)!==-1){let d=n[l];(d===null||d instanceof N)&&(f=!0,a=!1,r[l]=d)}if(f){if(typeof o=="object"&&o!==null)i=o;else if(typeof o<"u")throw new TypeError("'options' must be an object.")}else i=n}}else if(typeof n<"u")throw new TypeError("Unexpected argument[1]: must be 'fetches' or 'options'.");for(let f of this.inputNames)if(typeof t[f]>"u")throw new Error(`input '${f}' is missing in 'feeds'.`);if(a)for(let f of this.outputNames)r[f]=null;let s=await this.handler.run(t,r,i),u={};for(let f in s)if(Object.hasOwnProperty.call(s,f)){let c=s[f];c instanceof N?u[f]=c:u[f]=new N(c.type,c.data,c.dims)}return q(),u}async release(){return this.handler.dispose()}static async create(t,n,o,r){Y();let i,a={};if(typeof t=="string"){if(i=t,typeof n=="object"&&n!==null)a=n;else if(typeof n<"u")throw new TypeError("'options' must be an object.")}else if(t instanceof Uint8Array){if(i=t,typeof n=="object"&&n!==null)a=n;else if(typeof n<"u")throw new TypeError("'options' must be an object.")}else if(t instanceof ArrayBuffer||typeof SharedArrayBuffer<"u"&&t instanceof SharedArrayBuffer){let c=t,l=0,d=t.byteLength;if(typeof n=="object"&&n!==null)a=n;else if(typeof n=="number"){if(l=n,!Number.isSafeInteger(l))throw new RangeError("'byteOffset' must be an integer.");if(l<0||l>=c.byteLength)throw new RangeError(`'byteOffset' is out of range [0, ${c.byteLength}).`);if(d=t.byteLength-l,typeof o=="number"){if(d=o,!Number.isSafeInteger(d))throw new RangeError("'byteLength' must be an integer.");if(d<=0||l+d>c.byteLength)throw new RangeError(`'byteLength' is out of range (0, ${c.byteLength-l}].`);if(typeof r=="object"&&r!==null)a=r;else if(typeof r<"u")throw new TypeError("'options' must be an object.")}else if(typeof o<"u")throw new TypeError("'byteLength' must be a number.")}else if(typeof n<"u")throw new TypeError("'options' must be an object.");i=new Uint8Array(c,l,d)}else throw new TypeError("Unexpected argument[0]: must be 'path' or 'buffer'.");let[s,u]=await mt(a),f=await s.createInferenceSessionHandler(i,u);return q(),new e(f)}startProfiling(){this.handler.startProfiling()}endProfiling(){this.handler.endProfiling()}get inputNames(){return this.handler.inputNames}get outputNames(){return this.handler.outputNames}get inputMetadata(){return this.handler.inputMetadata}get outputMetadata(){return this.handler.outputMetadata}}});var Ft,kt=E(()=>{"use strict";Rt();Ft=Te});var Nt=E(()=>{"use strict"});var Wt=E(()=>{"use strict"});var Gt=E(()=>{"use strict"});var $t=E(()=>{"use strict"});var et={};be(et,{InferenceSession:()=>Ft,TRACE:()=>Ke,TRACE_FUNC_BEGIN:()=>Y,TRACE_FUNC_END:()=>q,Tensor:()=>N,env:()=>O,registerBackend:()=>re});var X=E(()=>{"use strict";wt();gt();kt();Xe();Nt();Wt();Qe();Gt();$t()});var Se=E(()=>{"use strict"});var Vt={};be(Vt,{default:()=>xn});var Ht,jt,xn,Yt=E(()=>{"use strict";tt();K();Ae();Ht="ort-wasm-proxy-worker",jt=globalThis.self?.name===Ht;jt&&(self.onmessage=e=>{let{type:t,in:n}=e.data;try{switch(t){case"init-wasm":Oe(n.wasm).then(()=>{Ie(n).then(()=>{postMessage({type:t})},o=>{postMessage({type:t,err:o})})},o=>{postMessage({type:t,err:o})});break;case"init-ep":{let{epName:o,env:r}=n;Pe(r,o).then(()=>{postMessage({type:t})},i=>{postMessage({type:t,err:i})});break}case"copy-from":{let{buffer:o}=n,r=le(o);postMessage({type:t,out:r});break}case"create":{let{model:o,options:r}=n;Le(o,r).then(i=>{postMessage({type:t,out:i})},i=>{postMessage({type:t,err:i})});break}case"release":xe(n),postMessage({type:t});break;case"run":{let{sessionId:o,inputIndices:r,inputs:i,outputIndices:a,options:s}=n;ve(o,r,i,a,new Array(a.length).fill(null),s).then(u=>{u.some(f=>f[3]!=="cpu")?postMessage({type:t,err:"Proxy does not support non-cpu tensor location."}):postMessage({type:t,out:u},Ue([...i,...u]))},u=>{postMessage({type:t,err:u})});break}case"end-profiling":Be(n),postMessage({type:t});break;default:}}catch(o){postMessage({type:t,err:o})}});xn=jt?null:e=>new Worker(e??R,{type:"classic",name:Ht})});var vn,Bn,R,_e,nt,Un,_n,Zt,Mn,qt,Xt,Jt,Kt,Ae=E(()=>{"use strict";Se();vn=typeof location>"u"?void 0:location.origin,Bn=()=>{if(!!1)return typeof document<"u"?document.currentScript?.src:typeof self<"u"?self.location?.href:void 0},R=Bn(),_e=()=>{if(R&&!R.startsWith("blob:"))return R.substring(0,R.lastIndexOf("/")+1)},nt=(e,t)=>{try{let n=t??R;return(n?new URL(e,n):new URL(e)).origin===vn}catch{return!1}},Un=(e,t)=>{let n=t??R;try{return(n?new URL(e,n):new URL(e)).href}catch{return}},_n=(e,t)=>`${t??"./"}${e}`,Zt=async e=>{let n=await(await fetch(e,{credentials:"same-origin"})).blob();return URL.createObjectURL(n)},Mn=async e=>(await import(/*webpackIgnore:true*/e)).default,qt=(Yt(),Ye(Vt)).default,Xt=async()=>{if(!R)throw new Error("Failed to load proxy worker: cannot determine the script source URL.");if(nt(R))return[void 0,qt()];let e=await Zt(R);return[e,qt(e)]},Jt=void 0,Kt=async(e,t,n)=>{if(!e&&!t&&Jt&&R&&nt(R))return[void 0,Jt];{let o="ort-wasm-simd-threaded.mjs",r=e??Un(o,t),i=!!1&&n&&r&&!nt(r,t),a=i?await Zt(r):r??_n(o,t);return[i?a:void 0,await Mn(a)]}}});var rt,ot,Me,Qt,Dn,Cn,Rn,Oe,A,K=E(()=>{"use strict";Ae();ot=!1,Me=!1,Qt=!1,Dn=()=>{if(typeof SharedArrayBuffer>"u")return!1;try{return typeof MessageChannel<"u"&&new MessageChannel().port1.postMessage(new SharedArrayBuffer(1)),WebAssembly.validate(new Uint8Array([0,97,115,109,1,0,0,0,1,4,1,96,0,0,3,2,1,0,5,4,1,3,1,1,10,11,1,9,0,65,0,254,16,2,0,26,11]))}catch{return!1}},Cn=()=>{try{return WebAssembly.validate(new Uint8Array([0,97,115,109,1,0,0,0,1,4,1,96,0,0,3,2,1,0,10,30,1,28,0,65,0,253,15,253,12,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,253,186,1,26,11]))}catch{return!1}},Rn=()=>{try{return WebAssembly.validate(new Uint8Array([0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,19,1,17,0,65,1,253,15,65,2,253,15,65,3,253,15,253,147,2,11]))}catch{return!1}},Oe=async e=>{if(ot)return Promise.resolve();if(Me)throw new Error("multiple calls to 'initializeWebAssembly()' detected.");if(Qt)throw new Error("previous call to 'initializeWebAssembly()' failed.");Me=!0;let t=e.initTimeout,n=e.numThreads;if(e.simd!==!1){if(e.simd==="relaxed"){if(!Rn())throw new Error("Relaxed WebAssembly SIMD is not supported in the current environment.")}else if(!Cn())throw new Error("WebAssembly SIMD is not supported in the current environment.")}let o=Dn();n>1&&!o&&(typeof self<"u"&&!self.crossOriginIsolated&&console.warn("env.wasm.numThreads is set to "+n+", but this will not work unless you enable crossOriginIsolated mode. See https://web.dev/cross-origin-isolation-guide/ for more info."),console.warn("WebAssembly multi-threading is not supported in the current environment. Falling back to single-threading."),e.numThreads=n=1);let r=e.wasmPaths,i=typeof r=="string"?r:void 0,a=r?.mjs,s=a?.href??a,u=r?.wasm,f=u?.href??u,c=e.wasmBinary,[l,d]=await Kt(s,i,n>1),p=!1,w=[];if(t>0&&w.push(new Promise(b=>{setTimeout(()=>{p=!0,b()},t)})),w.push(new Promise((b,I)=>{let m={numThreads:n};if(c)m.wasmBinary=c;else if(f||i)m.locateFile=h=>f??i+h;else if(s&&s.indexOf("blob:")!==0)m.locateFile=h=>new URL(h,s).href;else if(l){let h=_e();h&&(m.locateFile=P=>h+P)}d(m).then(h=>{Me=!1,ot=!0,rt=h,b(),l&&URL.revokeObjectURL(l)},h=>{Me=!1,Qt=!0,I(h)})})),await Promise.race(w),p)throw new Error(`WebAssembly backend initializing failed due to timeout: ${t}ms`)},A=()=>{if(ot&&rt)return rt;throw new Error("WebAssembly is not initialized yet.")}});var F,pe,T,De=E(()=>{"use strict";K();F=(e,t)=>{let n=A(),o=n.lengthBytesUTF8(e)+1,r=n._malloc(o);return n.stringToUTF8(e,r,o),t.push(r),r},pe=(e,t,n,o)=>{if(typeof e=="object"&&e!==null){if(n.has(e))throw new Error("Circular reference in options");n.add(e)}Object.entries(e).forEach(([r,i])=>{let a=t?t+r:r;if(typeof i=="object")pe(i,a+".",n,o);else if(typeof i=="string"||typeof i=="number")o(a,i.toString());else if(typeof i=="boolean")o(a,i?"1":"0");else throw new Error(`Can't handle extra config type: ${typeof i}`)})},T=e=>{let t=A(),n=t.stackSave();try{let o=t.PTR_SIZE,r=t.stackAlloc(2*o);t._OrtGetLastError(r,r+o);let i=Number(t.getValue(r,o===4?"i32":"i64")),a=t.getValue(r+o,"*"),s=a?t.UTF8ToString(a):"";throw new Error(`${e} ERROR_CODE: ${i}, ERROR_MESSAGE: ${s}`)}finally{t.stackRestore(n)}}});var en,tn=E(()=>{"use strict";K();De();en=e=>{let t=A(),n=0,o=[],r=e||{};try{if(e?.logSeverityLevel===void 0)r.logSeverityLevel=2;else if(typeof e.logSeverityLevel!="number"||!Number.isInteger(e.logSeverityLevel)||e.logSeverityLevel<0||e.logSeverityLevel>4)throw new Error(`log serverity level is not valid: ${e.logSeverityLevel}`);if(e?.logVerbosityLevel===void 0)r.logVerbosityLevel=0;else if(typeof e.logVerbosityLevel!="number"||!Number.isInteger(e.logVerbosityLevel))throw new Error(`log verbosity level is not valid: ${e.logVerbosityLevel}`);e?.terminate===void 0&&(r.terminate=!1);let i=0;return e?.tag!==void 0&&(i=F(e.tag,o)),n=t._OrtCreateRunOptions(r.logSeverityLevel,r.logVerbosityLevel,!!r.terminate,i),n===0&&T("Can't create run options."),e?.extra!==void 0&&pe(e.extra,"",new WeakSet,(a,s)=>{let u=F(a,o),f=F(s,o);t._OrtAddRunConfigEntry(n,u,f)!==0&&T(`Can't set a run config entry: ${a} - ${s}.`)}),[n,o]}catch(i){throw n!==0&&t._OrtReleaseRunOptions(n),o.forEach(a=>t._free(a)),i}}});var Fn,kn,Nn,Ce,Wn,nn,rn=E(()=>{"use strict";K();De();Fn=e=>{switch(e){case"disabled":return 0;case"basic":return 1;case"extended":return 2;case"all":return 99;default:throw new Error(`unsupported graph optimization level: ${e}`)}},kn=e=>{switch(e){case"sequential":return 0;case"parallel":return 1;default:throw new Error(`unsupported execution mode: ${e}`)}},Nn=e=>{e.extra||(e.extra={}),e.extra.session||(e.extra.session={});let t=e.extra.session;t.use_ort_model_bytes_directly||(t.use_ort_model_bytes_directly="1"),e.executionProviders&&e.executionProviders.some(n=>(typeof n=="string"?n:n.name)==="webgpu")&&(e.enableMemPattern=!1)},Ce=(e,t,n,o)=>{let r=F(t,o),i=F(n,o);A()._OrtAddSessionConfigEntry(e,r,i)!==0&&T(`Can't set a session config entry: ${t} - ${n}.`)},Wn=async(e,t,n)=>{for(let o of t){let r=typeof o=="string"?o:o.name,i=[];switch(r){case"webnn":if(r="WEBNN",typeof o!="string"){let l=o?.deviceType;l&&Ce(e,"deviceType",l,n)}break;case"webgpu":if(r="JS",typeof o!="string"){let c=o;if(c?.preferredLayout){if(c.preferredLayout!=="NCHW"&&c.preferredLayout!=="NHWC")throw new Error(`preferredLayout must be either 'NCHW' or 'NHWC': ${c.preferredLayout}`);Ce(e,"preferredLayout",c.preferredLayout,n)}}break;case"wasm":case"cpu":continue;default:throw new Error(`not supported execution provider: ${r}`)}let a=F(r,n),s=i.length,u=0,f=0;if(s>0){u=A()._malloc(s*A().PTR_SIZE),n.push(u),f=A()._malloc(s*A().PTR_SIZE),n.push(f);for(let c=0;c<s;c++)A().setValue(u+c*A().PTR_SIZE,i[c][0],"*"),A().setValue(f+c*A().PTR_SIZE,i[c][1],"*")}await A()._OrtAppendExecutionProvider(e,a,u,f,s)!==0&&T(`Can't append execution provider: ${r}.`)}},nn=async e=>{let t=A(),n=0,o=[],r=e||{};Nn(r);try{let i=Fn(r.graphOptimizationLevel??"all"),a=kn(r.executionMode??"sequential"),s=typeof r.logId=="string"?F(r.logId,o):0,u=r.logSeverityLevel??2;if(!Number.isInteger(u)||u<0||u>4)throw new Error(`log serverity level is not valid: ${u}`);let f=r.logVerbosityLevel??0;if(!Number.isInteger(f)||f<0||f>4)throw new Error(`log verbosity level is not valid: ${f}`);let c=typeof r.optimizedModelFilePath=="string"?F(r.optimizedModelFilePath,o):0;if(n=t._OrtCreateSessionOptions(i,!!r.enableCpuMemArena,!!r.enableMemPattern,a,!!r.enableProfiling,0,s,u,f,c),n===0&&T("Can't create session options."),r.executionProviders&&await Wn(n,r.executionProviders,o),r.enableGraphCapture!==void 0){if(typeof r.enableGraphCapture!="boolean")throw new Error(`enableGraphCapture must be a boolean value: ${r.enableGraphCapture}`);Ce(n,"enableGraphCapture",r.enableGraphCapture.toString(),o)}if(r.freeDimensionOverrides)for(let[l,d]of Object.entries(r.freeDimensionOverrides)){if(typeof l!="string")throw new Error(`free dimension override name must be a string: ${l}`);if(typeof d!="number"||!Number.isInteger(d)||d<0)throw new Error(`free dimension override value must be a non-negative integer: ${d}`);let p=F(l,o);t._OrtAddFreeDimensionOverride(n,p,d)!==0&&T(`Can't set a free dimension override: ${l} - ${d}.`)}return r.extra!==void 0&&pe(r.extra,"",new WeakSet,(l,d)=>{Ce(n,l,d,o)}),[n,o]}catch(i){throw n!==0&&t._OrtReleaseSessionOptions(n)!==0&&T("Can't release session options."),o.forEach(a=>t._free(a)),i}}});var oe,Re,se,on,sn,Fe,ke,an,st=E(()=>{"use strict";oe=e=>{switch(e){case"int8":return 3;case"uint8":return 2;case"bool":return 9;case"int16":return 5;case"uint16":return 4;case"int32":return 6;case"uint32":return 12;case"float16":return 10;case"float32":return 1;case"float64":return 11;case"string":return 8;case"int64":return 7;case"uint64":return 13;case"int4":return 22;case"uint4":return 21;default:throw new Error(`unsupported data type: ${e}`)}},Re=e=>{switch(e){case 3:return"int8";case 2:return"uint8";case 9:return"bool";case 5:return"int16";case 4:return"uint16";case 6:return"int32";case 12:return"uint32";case 10:return"float16";case 1:return"float32";case 11:return"float64";case 8:return"string";case 7:return"int64";case 13:return"uint64";case 22:return"int4";case 21:return"uint4";default:throw new Error(`unsupported data type: ${e}`)}},se=(e,t)=>{let n=[-1,4,1,1,2,2,4,8,-1,1,2,8,4,8,-1,-1,-1,-1,-1,-1,-1,.5,.5][e],o=typeof t=="number"?t:t.reduce((r,i)=>r*i,1);return n>0?Math.ceil(o*n):void 0},on=e=>{switch(e){case"float16":return typeof Float16Array<"u"&&Float16Array.from?Float16Array:Uint16Array;case"float32":return Float32Array;case"uint8":return Uint8Array;case"int8":return Int8Array;case"uint16":return Uint16Array;case"int16":return Int16Array;case"int32":return Int32Array;case"bool":return Uint8Array;case"float64":return Float64Array;case"uint32":return Uint32Array;case"int64":return BigInt64Array;case"uint64":return BigUint64Array;default:throw new Error(`unsupported type: ${e}`)}},sn=e=>{switch(e){case"verbose":return 0;case"info":return 1;case"warning":return 2;case"error":return 3;case"fatal":return 4;default:throw new Error(`unsupported logging level: ${e}`)}},Fe=e=>e==="float32"||e==="float16"||e==="int32"||e==="int64"||e==="uint32"||e==="uint8"||e==="bool"||e==="uint4"||e==="int4",ke=e=>e==="float32"||e==="float16"||e==="int32"||e==="int64"||e==="uint32"||e==="uint64"||e==="int8"||e==="uint8"||e==="bool"||e==="uint4"||e==="int4",an=e=>{switch(e){case"none":return 0;case"cpu":return 1;case"cpu-pinned":return 2;case"texture":return 3;case"gpu-buffer":return 4;case"ml-tensor":return 5;default:throw new Error(`unsupported data location: ${e}`)}}});var me,at=E(()=>{"use strict";Se();me=async e=>{if(typeof e=="string")if(!1)try{let{readFile:t}=Ve("node:fs/promises");return new Uint8Array(await t(e))}catch(t){if(t.code==="ERR_FS_FILE_TOO_LARGE"){let{createReadStream:n}=Ve("node:fs"),o=n(e),r=[];for await(let i of o)r.push(i);return new Uint8Array(Buffer.concat(r))}throw t}else{let t=await fetch(e);if(!t.ok)throw new Error(`failed to load external data file: ${e}`);let n=t.headers.get("Content-Length"),o=n?parseInt(n,10):0;if(o<1073741824)return new Uint8Array(await t.arrayBuffer());{if(!t.body)throw new Error(`failed to load external data file: ${e}, no response body.`);let r=t.body.getReader(),i;try{i=new ArrayBuffer(o)}catch(s){if(s instanceof RangeError){let u=Math.ceil(o/65536);i=new WebAssembly.Memory({initial:u,maximum:u}).buffer}else throw s}let a=0;for(;;){let{done:s,value:u}=await r.read();if(s)break;let f=u.byteLength;new Uint8Array(i,a,f).set(u),a+=f}return new Uint8Array(i,0,o)}}else return e instanceof Blob?new Uint8Array(await e.arrayBuffer()):e instanceof Uint8Array?e:new Uint8Array(e)}});var Gn,Ie,Pe,ae,$n,un,le,Le,xe,fn,ve,Be,Ue,tt=E(()=>{"use strict";tn();rn();st();K();De();at();Gn=(e,t)=>{A()._OrtInit(e,t)!==0&&T("Can't initialize onnxruntime.")},Ie=async e=>{Gn(e.wasm.numThreads,sn(e.logLevel))},Pe=async(e,t)=>{A().asyncInit?.()},ae=new Map,$n=e=>{let t=A(),n=t.stackSave();try{let o=t.PTR_SIZE,r=t.stackAlloc(2*o);t._OrtGetInputOutputCount(e,r,r+o)!==0&&T("Can't get session input/output count.");let a=o===4?"i32":"i64";return[Number(t.getValue(r,a)),Number(t.getValue(r+o,a))]}finally{t.stackRestore(n)}},un=(e,t)=>{let n=A(),o=n.stackSave(),r=0;try{let i=n.PTR_SIZE,a=n.stackAlloc(2*i);n._OrtGetInputOutputMetadata(e,t,a,a+i)!==0&&T("Can't get session input/output metadata.");let u=Number(n.getValue(a,"*"));r=Number(n.getValue(a+i,"*"));let f=n.HEAP32[r/4];if(f===0)return[u,0];let c=n.HEAPU32[r/4+1],l=[];for(let d=0;d<c;d++){let p=Number(n.getValue(r+8+d*i,"*"));l.push(p!==0?n.UTF8ToString(p):Number(n.getValue(r+8+(d+c)*i,"*")))}return[u,f,l]}finally{n.stackRestore(o),r!==0&&n._OrtFree(r)}},le=e=>{let t=A(),n=t._malloc(e.byteLength);if(n===0)throw new Error(`Can't create a session. failed to allocate a buffer of size ${e.byteLength}.`);return t.HEAPU8.set(e,n),[n,e.byteLength]},Le=async(e,t)=>{let n,o,r=A();Array.isArray(e)?[n,o]=e:e.buffer===r.HEAPU8.buffer?[n,o]=[e.byteOffset,e.byteLength]:[n,o]=le(e);let i=0,a=0,s=0,u=[],f=[],c=[];try{if([a,u]=await nn(t),t?.externalData&&r.mountExternalData){let g=[];for(let S of t.externalData){let B=typeof S=="string"?S:S.path;g.push(me(typeof S=="string"?S:S.data).then(D=>{r.mountExternalData(B,D)}))}await Promise.all(g)}for(let g of t?.executionProviders??[])if((typeof g=="string"?g:g.name)==="webnn"){if(r.shouldTransferToMLTensor=!1,typeof g!="string"){let B=g,D=B?.context,_=B?.gpuDevice,te=B?.deviceType,fe=B?.powerPreference;D?r.currentContext=D:_?r.currentContext=await r.webnnCreateMLContext(_):r.currentContext=await r.webnnCreateMLContext({deviceType:te,powerPreference:fe})}else r.currentContext=await r.webnnCreateMLContext();break}i=await r._OrtCreateSession(n,o,a),r.webgpuOnCreateSession?.(i),i===0&&T("Can't create a session."),r.jsepOnCreateSession?.(),r.currentContext&&(r.webnnRegisterMLContext(i,r.currentContext),r.currentContext=void 0,r.shouldTransferToMLTensor=!0);let[l,d]=$n(i),p=!!t?.enableGraphCapture,w=[],b=[],I=[],m=[],h=[];for(let g=0;g<l;g++){let[S,B,D]=un(i,g);S===0&&T("Can't get an input name."),f.push(S);let _=r.UTF8ToString(S);w.push(_),I.push(B===0?{name:_,isTensor:!1}:{name:_,isTensor:!0,type:Re(B),shape:D})}for(let g=0;g<d;g++){let[S,B,D]=un(i,g+l);S===0&&T("Can't get an output name."),c.push(S);let _=r.UTF8ToString(S);b.push(_),m.push(B===0?{name:_,isTensor:!1}:{name:_,isTensor:!0,type:Re(B),shape:D})}return ae.set(i,[i,f,c,null,p,!1]),[i,w,b,I,m]}catch(l){throw f.forEach(d=>r._OrtFree(d)),c.forEach(d=>r._OrtFree(d)),s!==0&&r._OrtReleaseBinding(s)!==0&&T("Can't release IO binding."),i!==0&&r._OrtReleaseSession(i)!==0&&T("Can't release session."),l}finally{r._free(n),a!==0&&r._OrtReleaseSessionOptions(a)!==0&&T("Can't release session options."),u.forEach(l=>r._free(l)),r.unmountExternalData?.()}},xe=e=>{let t=A(),n=ae.get(e);if(!n)throw new Error(`cannot release session. invalid session id: ${e}`);let[o,r,i,a,s]=n;a&&(s&&t._OrtClearBoundOutputs(a.handle)!==0&&T("Can't clear bound outputs."),t._OrtReleaseBinding(a.handle)!==0&&T("Can't release IO binding.")),t.jsepOnReleaseSession?.(e),t.webnnOnReleaseSession?.(e),t.webgpuOnReleaseSession?.(e),r.forEach(u=>t._OrtFree(u)),i.forEach(u=>t._OrtFree(u)),t._OrtReleaseSession(o)!==0&&T("Can't release session."),ae.delete(e)},fn=async(e,t,n,o,r,i,a=!1)=>{if(!e){t.push(0);return}let s=A(),u=s.PTR_SIZE,f=e[0],c=e[1],l=e[3],d=l,p,w;if(f==="string"&&(l==="gpu-buffer"||l==="ml-tensor"))throw new Error("String tensor is not supported on GPU.");if(a&&l!=="gpu-buffer")throw new Error(`External buffer must be provided for input/output index ${i} when enableGraphCapture is true.`);if(l==="gpu-buffer"){let m=e[2].gpuBuffer;w=se(oe(f),c);{let h=s.jsepRegisterBuffer;if(!h)throw new Error('Tensor location "gpu-buffer" is not supported without using WebGPU.');p=h(o,i,m,w)}}else if(l==="ml-tensor"){let m=e[2].mlTensor;w=se(oe(f),c);let h=s.webnnRegisterMLTensor;if(!h)throw new Error('Tensor location "ml-tensor" is not supported without using WebNN.');p=h(o,m,oe(f),c)}else{let m=e[2];if(Array.isArray(m)){w=u*m.length,p=s._malloc(w),n.push(p);for(let h=0;h<m.length;h++){if(typeof m[h]!="string")throw new TypeError(`tensor data at index ${h} is not a string`);s.setValue(p+h*u,F(m[h],n),"*")}}else{let h=s.webnnIsGraphInput,P=s.webnnIsGraphOutput;if(f!=="string"&&h&&P){let g=s.UTF8ToString(r);if(h(o,g)||P(o,g)){let S=oe(f);w=se(S,c),d="ml-tensor";let B=s.webnnCreateTemporaryTensor,D=s.webnnUploadTensor;if(!B||!D)throw new Error('Tensor location "ml-tensor" is not supported without using WebNN.');let _=await B(o,S,c);D(_,new Uint8Array(m.buffer,m.byteOffset,m.byteLength)),p=_}else w=m.byteLength,p=s._malloc(w),n.push(p),s.HEAPU8.set(new Uint8Array(m.buffer,m.byteOffset,w),p)}else w=m.byteLength,p=s._malloc(w),n.push(p),s.HEAPU8.set(new Uint8Array(m.buffer,m.byteOffset,w),p)}}let b=s.stackSave(),I=s.stackAlloc(4*c.length);try{c.forEach((h,P)=>s.setValue(I+P*u,h,u===4?"i32":"i64"));let m=s._OrtCreateTensor(oe(f),p,w,I,c.length,an(d));m===0&&T(`Can't create tensor for input/output. session=${o}, index=${i}.`),t.push(m)}finally{s.stackRestore(b)}},ve=async(e,t,n,o,r,i)=>{let a=A(),s=a.PTR_SIZE,u=ae.get(e);if(!u)throw new Error(`cannot run inference. invalid session id: ${e}`);let f=u[0],c=u[1],l=u[2],d=u[3],p=u[4],w=u[5],b=t.length,I=o.length,m=0,h=[],P=[],g=[],S=[],B=a.stackSave(),D=a.stackAlloc(b*s),_=a.stackAlloc(b*s),te=a.stackAlloc(I*s),fe=a.stackAlloc(I*s);try{[m,h]=en(i);for(let y=0;y<b;y++)await fn(n[y],P,S,e,c[t[y]],t[y],p);for(let y=0;y<I;y++)await fn(r[y],g,S,e,l[o[y]],b+o[y],p);for(let y=0;y<b;y++)a.setValue(D+y*s,P[y],"*"),a.setValue(_+y*s,c[t[y]],"*");for(let y=0;y<I;y++)a.setValue(te+y*s,g[y],"*"),a.setValue(fe+y*s,l[o[y]],"*");a.jsepOnRunStart?.(f),a.webnnOnRunStart?.(f);let k;k=await a._OrtRun(f,_,D,b,fe,I,te,m),k!==0&&T("failed to call OrtRun().");let $=[],ct=[];for(let y=0;y<I;y++){let z=Number(a.getValue(te+y*s,"*"));if(z===g[y]){$.push(r[y]);continue}let dt=a.stackSave(),G=a.stackAlloc(4*s),ne=!1,x,M=0;try{a._OrtGetTensorData(z,G,G+s,G+2*s,G+3*s)!==0&&T(`Can't access output tensor data on index ${y}.`);let He=s===4?"i32":"i64",he=Number(a.getValue(G,He));M=a.getValue(G+s,"*");let lt=a.getValue(G+s*2,"*"),Sn=Number(a.getValue(G+s*3,He)),H=[];for(let v=0;v<Sn;v++)H.push(Number(a.getValue(lt+v*s,He)));a._OrtFree(lt)!==0&&T("Can't free memory for tensor dims.");let j=H.reduce((v,L)=>v*L,1);x=Re(he);let ce=d?.outputPreferredLocations[o[y]];if(x==="string"){if(ce==="gpu-buffer"||ce==="ml-tensor")throw new Error("String tensor is not supported on GPU.");let v=[];for(let L=0;L<j;L++){let V=a.getValue(M+L*s,"*"),ye=a.getValue(M+(L+1)*s,"*"),pt=L===j-1?void 0:ye-V;v.push(a.UTF8ToString(V,pt))}$.push([x,H,v,"cpu"])}else if(ce==="gpu-buffer"&&j>0){let v=a.jsepGetBuffer;if(!v)throw new Error('preferredLocation "gpu-buffer" is not supported without using WebGPU.');let L=v(M),V=se(he,j);if(V===void 0||!Fe(x))throw new Error(`Unsupported data type: ${x}`);ne=!0,$.push([x,H,{gpuBuffer:L,download:a.jsepCreateDownloader(L,V,x),dispose:()=>{a._OrtReleaseTensor(z)!==0&&T("Can't release tensor.")}},"gpu-buffer"])}else if(ce==="ml-tensor"&&j>0){let v=a.webnnEnsureTensor,L=a.webnnIsGraphInputOutputTypeSupported;if(!v||!L)throw new Error('preferredLocation "ml-tensor" is not supported without using WebNN.');if(se(he,j)===void 0||!ke(x))throw new Error(`Unsupported data type: ${x}`);if(!L(e,x,!1))throw new Error(`preferredLocation "ml-tensor" for ${x} output is not supported by current WebNN Context.`);let ye=await v(e,M,he,H,!1);ne=!0,$.push([x,H,{mlTensor:ye,download:a.webnnCreateMLTensorDownloader(M,x),dispose:()=>{a.webnnReleaseTensorId(M),a._OrtReleaseTensor(z)}},"ml-tensor"])}else if(ce==="ml-tensor-cpu-output"&&j>0){let v=a.webnnCreateMLTensorDownloader(M,x)(),L=$.length;ne=!0,ct.push((async()=>{let V=[L,await v];return a.webnnReleaseTensorId(M),a._OrtReleaseTensor(z),V})()),$.push([x,H,[],"cpu"])}else{let v=on(x),L=new v(j);new Uint8Array(L.buffer,L.byteOffset,L.byteLength).set(a.HEAPU8.subarray(M,M+L.byteLength)),$.push([x,H,L,"cpu"])}}finally{a.stackRestore(dt),x==="string"&&M&&a._free(M),ne||a._OrtReleaseTensor(z)}}d&&!p&&(a._OrtClearBoundOutputs(d.handle)!==0&&T("Can't clear bound outputs."),ae.set(e,[f,c,l,d,p,!1]));for(let[y,z]of await Promise.all(ct))$[y][2]=z;return $}finally{a.webnnOnRunEnd?.(f),a.stackRestore(B),P.forEach(k=>a._OrtReleaseTensor(k)),g.forEach(k=>a._OrtReleaseTensor(k)),S.forEach(k=>a._free(k)),m!==0&&a._OrtReleaseRunOptions(m),h.forEach(k=>a._free(k))}},Be=e=>{let t=A(),n=ae.get(e);if(!n)throw new Error("invalid session id");let o=n[0],r=t._OrtEndProfiling(o);r===0&&T("Can't get an profile file name."),t._OrtFree(r)},Ue=e=>{let t=[];for(let n of e){let o=n[2];!Array.isArray(o)&&"buffer"in o&&t.push(o.buffer)}return t}});var ee,W,we,We,Ge,Ne,it,ut,ie,ue,Hn,cn,dn,ln,pn,mn,wn,hn,ft=E(()=>{"use strict";X();tt();K();Ae();ee=()=>!!O.wasm.proxy&&typeof document<"u",we=!1,We=!1,Ge=!1,ut=new Map,ie=(e,t)=>{let n=ut.get(e);n?n.push(t):ut.set(e,[t])},ue=()=>{if(we||!We||Ge||!W)throw new Error("worker not ready")},Hn=e=>{switch(e.data.type){case"init-wasm":we=!1,e.data.err?(Ge=!0,it[1](e.data.err)):(We=!0,it[0]()),Ne&&(URL.revokeObjectURL(Ne),Ne=void 0);break;case"init-ep":case"copy-from":case"create":case"release":case"run":case"end-profiling":{let t=ut.get(e.data.type);e.data.err?t.shift()[1](e.data.err):t.shift()[0](e.data.out);break}default:}},cn=async()=>{if(!We){if(we)throw new Error("multiple calls to 'initWasm()' detected.");if(Ge)throw new Error("previous call to 'initWasm()' failed.");if(we=!0,ee())return new Promise((e,t)=>{W?.terminate(),Xt().then(([n,o])=>{try{W=o,W.onerror=i=>t(i),W.onmessage=Hn,it=[e,t];let r={type:"init-wasm",in:O};if(!r.in.wasm.wasmPaths&&n){let i=_e();i&&(r.in.wasm.wasmPaths=i)}W.postMessage(r),Ne=n}catch(r){t(r)}},t)});try{await Oe(O.wasm),await Ie(O),We=!0}catch(e){throw Ge=!0,e}finally{we=!1}}},dn=async e=>{if(ee())return ue(),new Promise((t,n)=>{ie("init-ep",[t,n]);let o={type:"init-ep",in:{epName:e,env:O}};W.postMessage(o)});await Pe(O,e)},ln=async e=>ee()?(ue(),new Promise((t,n)=>{ie("copy-from",[t,n]);let o={type:"copy-from",in:{buffer:e}};W.postMessage(o,[e.buffer])})):le(e),pn=async(e,t)=>{if(ee()){if(t?.preferredOutputLocation)throw new Error('session option "preferredOutputLocation" is not supported for proxy.');return ue(),new Promise((n,o)=>{ie("create",[n,o]);let r={type:"create",in:{model:e,options:{...t}}},i=[];e instanceof Uint8Array&&i.push(e.buffer),W.postMessage(r,i)})}else return Le(e,t)},mn=async e=>{if(ee())return ue(),new Promise((t,n)=>{ie("release",[t,n]);let o={type:"release",in:e};W.postMessage(o)});xe(e)},wn=async(e,t,n,o,r,i)=>{if(ee()){if(n.some(a=>a[3]!=="cpu"))throw new Error("input tensor on GPU is not supported for proxy.");if(r.some(a=>a))throw new Error("pre-allocated output tensor is not supported for proxy.");return ue(),new Promise((a,s)=>{ie("run",[a,s]);let u=n,f={type:"run",in:{sessionId:e,inputIndices:t,inputs:u,outputIndices:o,options:i}};W.postMessage(f,Ue(u))})}else return ve(e,t,n,o,r,i)},hn=async e=>{if(ee())return ue(),new Promise((t,n)=>{ie("end-profiling",[t,n]);let o={type:"end-profiling",in:e};W.postMessage(o)});Be(e)}});var yn,jn,$e,bn=E(()=>{"use strict";X();ft();st();Se();at();yn=(e,t)=>{switch(e.location){case"cpu":return[e.type,e.dims,e.data,"cpu"];case"gpu-buffer":return[e.type,e.dims,{gpuBuffer:e.gpuBuffer},"gpu-buffer"];case"ml-tensor":return[e.type,e.dims,{mlTensor:e.mlTensor},"ml-tensor"];default:throw new Error(`invalid data location: ${e.location} for ${t()}`)}},jn=e=>{switch(e[3]){case"cpu":return new N(e[0],e[2],e[1]);case"gpu-buffer":{let t=e[0];if(!Fe(t))throw new Error(`not supported data type: ${t} for deserializing GPU tensor`);let{gpuBuffer:n,download:o,dispose:r}=e[2];return N.fromGpuBuffer(n,{dataType:t,dims:e[1],download:o,dispose:r})}case"ml-tensor":{let t=e[0];if(!ke(t))throw new Error(`not supported data type: ${t} for deserializing MLTensor tensor`);let{mlTensor:n,download:o,dispose:r}=e[2];return N.fromMLTensor(n,{dataType:t,dims:e[1],download:o,dispose:r})}default:throw new Error(`invalid data location: ${e[3]}`)}},$e=class{async fetchModelAndCopyToWasmMemory(t){return ln(await me(t))}async loadModel(t,n){Y();let o;typeof t=="string"?o=await this.fetchModelAndCopyToWasmMemory(t):o=t,[this.sessionId,this.inputNames,this.outputNames,this.inputMetadata,this.outputMetadata]=await pn(o,n),q()}async dispose(){return mn(this.sessionId)}async run(t,n,o){Y();let r=[],i=[];Object.entries(t).forEach(d=>{let p=d[0],w=d[1],b=this.inputNames.indexOf(p);if(b===-1)throw new Error(`invalid input '${p}'`);r.push(w),i.push(b)});let a=[],s=[];Object.entries(n).forEach(d=>{let p=d[0],w=d[1],b=this.outputNames.indexOf(p);if(b===-1)throw new Error(`invalid output '${p}'`);a.push(w),s.push(b)});let u=r.map((d,p)=>yn(d,()=>`input "${this.inputNames[i[p]]}"`)),f=a.map((d,p)=>d?yn(d,()=>`output "${this.outputNames[s[p]]}"`):null),c=await wn(this.sessionId,i,u,s,f,o),l={};for(let d=0;d<c.length;d++)l[this.outputNames[s[d]]]=a[d]??jn(c[d]);return q(),l}startProfiling(){}endProfiling(){hn(this.sessionId)}}});var En={};be(En,{OnnxruntimeWebAssemblyBackend:()=>ze,initializeFlags:()=>gn,wasmBackend:()=>Vn});var gn,ze,Vn,Tn=E(()=>{"use strict";X();ft();bn();gn=()=>{(typeof O.wasm.initTimeout!="number"||O.wasm.initTimeout<0)&&(O.wasm.initTimeout=0);let e=O.wasm.simd;if(typeof e!="boolean"&&e!==void 0&&e!=="fixed"&&e!=="relaxed"&&(console.warn(`Property "env.wasm.simd" is set to unknown value "${e}". Reset it to \`false\` and ignore SIMD feature checking.`),O.wasm.simd=!1),typeof O.wasm.proxy!="boolean"&&(O.wasm.proxy=!1),typeof O.wasm.trace!="boolean"&&(O.wasm.trace=!1),typeof O.wasm.numThreads!="number"||!Number.isInteger(O.wasm.numThreads)||O.wasm.numThreads<=0)if(typeof self<"u"&&!self.crossOriginIsolated)O.wasm.numThreads=1;else{let t=typeof navigator>"u"?Ve("node:os").cpus().length:navigator.hardwareConcurrency;O.wasm.numThreads=Math.min(4,Math.ceil((t||1)/2))}},ze=class{async init(t){gn(),await cn(),await dn(t)}async createInferenceSessionHandler(t,n){let o=new $e;return await o.loadModel(t,n),o}},Vn=new ze});var qn={};be(qn,{InferenceSession:()=>Ft,TRACE:()=>Ke,TRACE_FUNC_BEGIN:()=>Y,TRACE_FUNC_END:()=>q,Tensor:()=>N,default:()=>Yn,env:()=>O,registerBackend:()=>re});X();X();X();var zt="1.22.0";var Yn=et;{let e=(Tn(),Ye(En)).wasmBackend;re("cpu",e,10),re("wasm",e,10)}Object.defineProperty(O.versions,"web",{value:zt,enumerable:!0});return Ye(qn);})();
typeof exports=="object"&&typeof module=="object"&&(module.exports=ort);

;self.NeonAssets={"weights":{"file":"model-157e31c1404d.onnx.gz","sha":"157e31c1404d7945f2ae48d19a9a21f46603c9c1bfce5c6c3dede2123083dcfb"},"wasm":{"file":"runtime-71aef04959c5.wasm.gz","sha":"71aef04959c5c1b6de461b6538e2058e306610034a85aad2742d0c7fd4533fe4"},"loader":"var ortWasmThreaded = (() => {\n  var _scriptName = import.meta.url;\n  \n  return (\nasync function(moduleArg = {}) {\n  var moduleRtn;\n\nvar f=moduleArg,aa,ba,ca=new Promise((a,b)=>{aa=a;ba=b}),da=\"object\"==typeof window,k=\"undefined\"!=typeof WorkerGlobalScope,l=\"object\"==typeof process&&\"object\"==typeof process.versions&&\"string\"==typeof process.versions.node&&\"renderer\"!=process.type,m=k&&self.name?.startsWith(\"em-pthread\");if(l){const {createRequire:a}=await import(\"module\");var require=a(import.meta.url),n=require(\"worker_threads\");global.Worker=n.Worker;m=(k=!n.jb)&&\"em-pthread\"==n.workerData}\nf.mountExternalData=(a,b)=>{a.startsWith(\"./\")&&(a=a.substring(2));(f.Sa||(f.Sa=new Map)).set(a,b)};f.unmountExternalData=()=>{delete f.Sa};var SharedArrayBuffer=globalThis.SharedArrayBuffer??(new WebAssembly.Memory({initial:0,maximum:0,lb:!0})).buffer.constructor,ea=Object.assign({},f),fa=\"./this.program\",q=(a,b)=>{throw b;},r=\"\",ha,t;\nif(l){var fs=require(\"fs\"),ia=require(\"path\");import.meta.url.startsWith(\"data:\")||(r=ia.dirname(require(\"url\").fileURLToPath(import.meta.url))+\"/\");t=a=>{a=u(a)?new URL(a):a;return fs.readFileSync(a)};ha=async a=>{a=u(a)?new URL(a):a;return fs.readFileSync(a,void 0)};!f.thisProgram&&1<process.argv.length&&(fa=process.argv[1].replace(/\\\\/g,\"/\"));process.argv.slice(2);q=(a,b)=>{process.exitCode=a;throw b;}}else if(da||k)k?r=self.location.href:\"undefined\"!=typeof document&&document.currentScript&&\n(r=document.currentScript.src),_scriptName&&(r=_scriptName),r.startsWith(\"blob:\")?r=\"\":r=r.slice(0,r.replace(/[?#].*/,\"\").lastIndexOf(\"/\")+1),l||(k&&(t=a=>{var b=new XMLHttpRequest;b.open(\"GET\",a,!1);b.responseType=\"arraybuffer\";b.send(null);return new Uint8Array(b.response)}),ha=async a=>{if(u(a))return new Promise((c,d)=>{var e=new XMLHttpRequest;e.open(\"GET\",a,!0);e.responseType=\"arraybuffer\";e.onload=()=>{200==e.status||0==e.status&&e.response?c(e.response):d(e.status)};e.onerror=d;e.send(null)});\nvar b=await fetch(a,{credentials:\"same-origin\"});if(b.ok)return b.arrayBuffer();throw Error(b.status+\" : \"+b.url);});var ja=console.log.bind(console),ka=console.error.bind(console);l&&(ja=(...a)=>fs.writeSync(1,a.join(\" \")+\"\\n\"),ka=(...a)=>fs.writeSync(2,a.join(\" \")+\"\\n\"));var la=ja,w=ka;Object.assign(f,ea);ea=null;var x=f.wasmBinary,y,ma,z=!1,A,B,na,oa,pa,qa,ra,C,sa,u=a=>a.startsWith(\"file://\");function D(){y.buffer!=B.buffer&&E();return B}function F(){y.buffer!=B.buffer&&E();return na}\nfunction ta(){y.buffer!=B.buffer&&E();return oa}function G(){y.buffer!=B.buffer&&E();return pa}function H(){y.buffer!=B.buffer&&E();return qa}function va(){y.buffer!=B.buffer&&E();return ra}function I(){y.buffer!=B.buffer&&E();return sa}\nif(m){var wa;if(l){var xa=n.parentPort;xa.on(\"message\",b=>onmessage({data:b}));Object.assign(globalThis,{self:global,postMessage:b=>xa.postMessage(b)})}var ya=!1;w=function(...b){b=b.join(\" \");l?fs.writeSync(2,b+\"\\n\"):console.error(b)};self.alert=function(...b){postMessage({Ra:\"alert\",text:b.join(\" \"),eb:J()})};self.onunhandledrejection=b=>{throw b.reason||b;};function a(b){try{var c=b.data,d=c.Ra;if(\"load\"===d){let e=[];self.onmessage=g=>e.push(g);self.startWorker=()=>{postMessage({Ra:\"loaded\"});\nfor(let g of e)a(g);self.onmessage=a};for(const g of c.Za)if(!f[g]||f[g].proxy)f[g]=(...h)=>{postMessage({Ra:\"callHandler\",Ya:g,args:h})},\"print\"==g&&(la=f[g]),\"printErr\"==g&&(w=f[g]);y=c.gb;E();wa(c.hb)}else if(\"run\"===d){za(c.Qa);Aa(c.Qa,0,0,1,0,0);Ba();Ca(c.Qa);ya||=!0;try{Da(c.bb,c.Va)}catch(e){if(\"unwind\"!=e)throw e;}}else\"setimmediate\"!==c.target&&(\"checkMailbox\"===d?ya&&K():d&&(w(`worker: received unknown command ${d}`),w(c)))}catch(e){throw Ea(),e;}}self.onmessage=a}\nfunction E(){var a=y.buffer;f.HEAP8=B=new Int8Array(a);f.HEAP16=oa=new Int16Array(a);f.HEAPU8=na=new Uint8Array(a);f.HEAPU16=new Uint16Array(a);f.HEAP32=pa=new Int32Array(a);f.HEAPU32=qa=new Uint32Array(a);f.HEAPF32=ra=new Float32Array(a);f.HEAPF64=sa=new Float64Array(a);f.HEAP64=C=new BigInt64Array(a);f.HEAPU64=new BigUint64Array(a)}m||(y=new WebAssembly.Memory({initial:256,maximum:65536,shared:!0}),E());function Fa(){m?startWorker(f):L.$()}var M=0,N=null;\nfunction Ga(){M--;if(0==M&&N){var a=N;N=null;a()}}function O(a){a=\"Aborted(\"+a+\")\";w(a);z=!0;a=new WebAssembly.RuntimeError(a+\". Build with -sASSERTIONS for more info.\");ba(a);throw a;}var Ha;async function Ia(a){if(!x)try{var b=await ha(a);return new Uint8Array(b)}catch{}if(a==Ha&&x)a=new Uint8Array(x);else if(t)a=t(a);else throw\"both async and sync fetching of the wasm failed\";return a}\nasync function Ja(a,b){try{var c=await Ia(a);return await WebAssembly.instantiate(c,b)}catch(d){w(`failed to asynchronously prepare wasm: ${d}`),O(d)}}async function Ka(a){var b=Ha;if(!x&&\"function\"==typeof WebAssembly.instantiateStreaming&&!u(b)&&!l)try{var c=fetch(b,{credentials:\"same-origin\"});return await WebAssembly.instantiateStreaming(c,a)}catch(d){w(`wasm streaming compile failed: ${d}`),w(\"falling back to ArrayBuffer instantiation\")}return Ja(b,a)}\nfunction La(){Ma={j:Na,b:Oa,E:Pa,f:Qa,U:Ra,A:Sa,C:Ta,V:Ua,S:Va,L:Wa,R:Xa,n:Ya,B:Za,y:$a,T:ab,z:bb,_:cb,O:db,w:eb,F:fb,t:gb,i:hb,N:Ca,X:ib,I:jb,J:kb,K:lb,G:mb,H:nb,u:ob,q:pb,Z:qb,o:rb,k:sb,Y:tb,d:ub,W:vb,x:wb,c:xb,e:yb,h:zb,v:Ab,s:Bb,r:Cb,P:Db,Q:Eb,D:Fb,g:Gb,m:Hb,M:Ib,l:Jb,a:y,p:Kb};return{a:Ma}}\nvar Mb={802156:(a,b,c,d,e)=>{if(\"undefined\"==typeof f||!f.Sa)return 1;a=Lb(Number(a>>>0));a.startsWith(\"./\")&&(a=a.substring(2));a=f.Sa.get(a);if(!a)return 2;b=Number(b>>>0);c=Number(c>>>0);d=Number(d>>>0);if(b+c>a.byteLength)return 3;try{const g=a.subarray(b,b+c);switch(e){case 0:F().set(g,d>>>0);break;case 1:f.ib?f.ib(d,g):f.kb(d,g);break;default:return 4}return 0}catch{return 4}},802980:()=>\"undefined\"!==typeof wasmOffsetConverter};function Na(){return\"undefined\"!==typeof wasmOffsetConverter}\nclass Nb{name=\"ExitStatus\";constructor(a){this.message=`Program terminated with exit(${a})`;this.status=a}}\nvar Ob=a=>{a.terminate();a.onmessage=()=>{}},Pb=[],Sb=a=>{0==Q.length&&(Qb(),Rb(Q[0]));var b=Q.pop();if(!b)return 6;R.push(b);S[a.Qa]=b;b.Qa=a.Qa;var c={Ra:\"run\",bb:a.ab,Va:a.Va,Qa:a.Qa};l&&b.unref();b.postMessage(c,a.Xa);return 0},T=0,V=(a,b,...c)=>{for(var d=2*c.length,e=Tb(),g=Ub(8*d),h=g>>>3,p=0;p<c.length;p++){var v=c[p];\"bigint\"==typeof v?(C[h+2*p]=1n,C[h+2*p+1]=v):(C[h+2*p]=0n,I()[h+2*p+1>>>0]=v)}a=Vb(a,0,d,g,b);U(e);return a};\nfunction Kb(a){if(m)return V(0,1,a);A=a;if(!(0<T)){for(var b of R)Ob(b);for(b of Q)Ob(b);Q=[];R=[];S={};z=!0}q(a,new Nb(a))}function Wb(a){if(m)return V(1,0,a);Fb(a)}var Fb=a=>{A=a;if(m)throw Wb(a),\"unwind\";Kb(a)},Q=[],R=[],Xb=[],S={};function Yb(){for(var a=f.numThreads-1;a--;)Qb();Pb.unshift(()=>{M++;Zb(()=>Ga())})}var ac=a=>{var b=a.Qa;delete S[b];Q.push(a);R.splice(R.indexOf(a),1);a.Qa=0;$b(b)};function Ba(){Xb.forEach(a=>a())}\nvar Rb=a=>new Promise(b=>{a.onmessage=g=>{g=g.data;var h=g.Ra;if(g.Ta&&g.Ta!=J()){var p=S[g.Ta];p?p.postMessage(g,g.Xa):w(`Internal error! Worker sent a message \"${h}\" to target pthread ${g.Ta}, but that thread no longer exists!`)}else if(\"checkMailbox\"===h)K();else if(\"spawnThread\"===h)Sb(g);else if(\"cleanupThread\"===h)ac(S[g.cb]);else if(\"loaded\"===h)a.loaded=!0,l&&!a.Qa&&a.unref(),b(a);else if(\"alert\"===h)alert(`Thread ${g.eb}: ${g.text}`);else if(\"setimmediate\"===g.target)a.postMessage(g);else if(\"callHandler\"===\nh)f[g.Ya](...g.args);else h&&w(`worker sent an unknown command ${h}`)};a.onerror=g=>{w(`${\"worker sent an error!\"} ${g.filename}:${g.lineno}: ${g.message}`);throw g;};l&&(a.on(\"message\",g=>a.onmessage({data:g})),a.on(\"error\",g=>a.onerror(g)));var c=[],d=[],e;for(e of d)f.propertyIsEnumerable(e)&&c.push(e);a.postMessage({Ra:\"load\",Za:c,gb:y,hb:ma})});function Zb(a){m?a():Promise.all(Q.map(Rb)).then(a)}\nfunction Qb(){var a=new Worker(new URL(import.meta.url),{type:\"module\",workerData:\"em-pthread\",name:\"em-pthread\"});Q.push(a)}var za=a=>{E();var b=H()[a+52>>>2>>>0];a=H()[a+56>>>2>>>0];bc(b,b-a);U(b)},W=[],cc,Da=(a,b)=>{T=0;var c=W[a];c||(a>=W.length&&(W.length=a+1),W[a]=c=cc.get(a));a=c(b);0<T?A=a:dc(a)};class ec{constructor(a){this.Ua=a-24}}var fc=0,gc=0;\nfunction Oa(a,b,c){a>>>=0;var d=new ec(a);b>>>=0;c>>>=0;H()[d.Ua+16>>>2>>>0]=0;H()[d.Ua+4>>>2>>>0]=b;H()[d.Ua+8>>>2>>>0]=c;fc=a;gc++;throw fc;}function hc(a,b,c,d){return m?V(2,1,a,b,c,d):Pa(a,b,c,d)}function Pa(a,b,c,d){a>>>=0;b>>>=0;c>>>=0;d>>>=0;if(\"undefined\"==typeof SharedArrayBuffer)return 6;var e=[];if(m&&0===e.length)return hc(a,b,c,d);a={ab:c,Qa:a,Va:d,Xa:e};return m?(a.Ra=\"spawnThread\",postMessage(a,e),0):Sb(a)}\nvar ic=\"undefined\"!=typeof TextDecoder?new TextDecoder:void 0,jc=(a,b=0,c=NaN)=>{b>>>=0;var d=b+c;for(c=b;a[c]&&!(c>=d);)++c;if(16<c-b&&a.buffer&&ic)return ic.decode(a.buffer instanceof ArrayBuffer?a.subarray(b,c):a.slice(b,c));for(d=\"\";b<c;){var e=a[b++];if(e&128){var g=a[b++]&63;if(192==(e&224))d+=String.fromCharCode((e&31)<<6|g);else{var h=a[b++]&63;e=224==(e&240)?(e&15)<<12|g<<6|h:(e&7)<<18|g<<12|h<<6|a[b++]&63;65536>e?d+=String.fromCharCode(e):(e-=65536,d+=String.fromCharCode(55296|e>>10,56320|\ne&1023))}}else d+=String.fromCharCode(e)}return d},Lb=(a,b)=>(a>>>=0)?jc(F(),a,b):\"\";function Qa(a,b,c){return m?V(3,1,a,b,c):0}function Ra(a,b){if(m)return V(4,1,a,b)}\nvar X=(a,b,c)=>{var d=F();b>>>=0;if(0<c){var e=b;c=b+c-1;for(var g=0;g<a.length;++g){var h=a.charCodeAt(g);if(55296<=h&&57343>=h){var p=a.charCodeAt(++g);h=65536+((h&1023)<<10)|p&1023}if(127>=h){if(b>=c)break;d[b++>>>0]=h}else{if(2047>=h){if(b+1>=c)break;d[b++>>>0]=192|h>>6}else{if(65535>=h){if(b+2>=c)break;d[b++>>>0]=224|h>>12}else{if(b+3>=c)break;d[b++>>>0]=240|h>>18;d[b++>>>0]=128|h>>12&63}d[b++>>>0]=128|h>>6&63}d[b++>>>0]=128|h&63}}d[b>>>0]=0;a=b-e}else a=0;return a};\nfunction Sa(a,b){if(m)return V(5,1,a,b)}function Ta(a,b,c){if(m)return V(6,1,a,b,c)}function Ua(a,b,c){return m?V(7,1,a,b,c):0}function Va(a,b){if(m)return V(8,1,a,b)}function Wa(a,b,c){if(m)return V(9,1,a,b,c)}function Xa(a,b,c,d){if(m)return V(10,1,a,b,c,d)}function Ya(a,b,c,d){if(m)return V(11,1,a,b,c,d)}function Za(a,b,c,d){if(m)return V(12,1,a,b,c,d)}function $a(a){if(m)return V(13,1,a)}function ab(a,b){if(m)return V(14,1,a,b)}function bb(a,b,c){if(m)return V(15,1,a,b,c)}var cb=()=>O(\"\");\nfunction db(a){Aa(a>>>0,!k,1,!da,131072,!1);Ba()}var kc=a=>{if(!z)try{if(a(),!(0<T))try{m?dc(A):Fb(A)}catch(b){b instanceof Nb||\"unwind\"==b||q(1,b)}}catch(b){b instanceof Nb||\"unwind\"==b||q(1,b)}};function Ca(a){a>>>=0;\"function\"===typeof Atomics.fb&&(Atomics.fb(G(),a>>>2,a).value.then(K),a+=128,Atomics.store(G(),a>>>2,1))}var K=()=>{var a=J();a&&(Ca(a),kc(lc))};function eb(a,b){a>>>=0;a==b>>>0?setTimeout(K):m?postMessage({Ta:a,Ra:\"checkMailbox\"}):(a=S[a])&&a.postMessage({Ra:\"checkMailbox\"})}\nvar mc=[];function fb(a,b,c,d,e){b>>>=0;d/=2;mc.length=d;c=e>>>0>>>3;for(e=0;e<d;e++)mc[e]=C[c+2*e]?C[c+2*e+1]:I()[c+2*e+1>>>0];return(b?Mb[b]:nc[a])(...mc)}var gb=()=>{T=0};function hb(a){a>>>=0;m?postMessage({Ra:\"cleanupThread\",cb:a}):ac(S[a])}function ib(a){l&&S[a>>>0].ref()}\nfunction jb(a,b){a=-9007199254740992>a||9007199254740992<a?NaN:Number(a);b>>>=0;a=new Date(1E3*a);G()[b>>>2>>>0]=a.getUTCSeconds();G()[b+4>>>2>>>0]=a.getUTCMinutes();G()[b+8>>>2>>>0]=a.getUTCHours();G()[b+12>>>2>>>0]=a.getUTCDate();G()[b+16>>>2>>>0]=a.getUTCMonth();G()[b+20>>>2>>>0]=a.getUTCFullYear()-1900;G()[b+24>>>2>>>0]=a.getUTCDay();a=(a.getTime()-Date.UTC(a.getUTCFullYear(),0,1,0,0,0,0))/864E5|0;G()[b+28>>>2>>>0]=a}\nvar oc=a=>0===a%4&&(0!==a%100||0===a%400),pc=[0,31,60,91,121,152,182,213,244,274,305,335],qc=[0,31,59,90,120,151,181,212,243,273,304,334];\nfunction kb(a,b){a=-9007199254740992>a||9007199254740992<a?NaN:Number(a);b>>>=0;a=new Date(1E3*a);G()[b>>>2>>>0]=a.getSeconds();G()[b+4>>>2>>>0]=a.getMinutes();G()[b+8>>>2>>>0]=a.getHours();G()[b+12>>>2>>>0]=a.getDate();G()[b+16>>>2>>>0]=a.getMonth();G()[b+20>>>2>>>0]=a.getFullYear()-1900;G()[b+24>>>2>>>0]=a.getDay();var c=(oc(a.getFullYear())?pc:qc)[a.getMonth()]+a.getDate()-1|0;G()[b+28>>>2>>>0]=c;G()[b+36>>>2>>>0]=-(60*a.getTimezoneOffset());c=(new Date(a.getFullYear(),6,1)).getTimezoneOffset();\nvar d=(new Date(a.getFullYear(),0,1)).getTimezoneOffset();a=(c!=d&&a.getTimezoneOffset()==Math.min(d,c))|0;G()[b+32>>>2>>>0]=a}\nfunction lb(a){a>>>=0;var b=new Date(G()[a+20>>>2>>>0]+1900,G()[a+16>>>2>>>0],G()[a+12>>>2>>>0],G()[a+8>>>2>>>0],G()[a+4>>>2>>>0],G()[a>>>2>>>0],0),c=G()[a+32>>>2>>>0],d=b.getTimezoneOffset(),e=(new Date(b.getFullYear(),6,1)).getTimezoneOffset(),g=(new Date(b.getFullYear(),0,1)).getTimezoneOffset(),h=Math.min(g,e);0>c?G()[a+32>>>2>>>0]=Number(e!=g&&h==d):0<c!=(h==d)&&(e=Math.max(g,e),b.setTime(b.getTime()+6E4*((0<c?h:e)-d)));G()[a+24>>>2>>>0]=b.getDay();c=(oc(b.getFullYear())?pc:qc)[b.getMonth()]+\nb.getDate()-1|0;G()[a+28>>>2>>>0]=c;G()[a>>>2>>>0]=b.getSeconds();G()[a+4>>>2>>>0]=b.getMinutes();G()[a+8>>>2>>>0]=b.getHours();G()[a+12>>>2>>>0]=b.getDate();G()[a+16>>>2>>>0]=b.getMonth();G()[a+20>>>2>>>0]=b.getYear();a=b.getTime();return BigInt(isNaN(a)?-1:a/1E3)}function mb(a,b,c,d,e,g,h){return m?V(16,1,a,b,c,d,e,g,h):-52}function nb(a,b,c,d,e,g){if(m)return V(17,1,a,b,c,d,e,g)}var Y={},xb=()=>performance.timeOrigin+performance.now();\nfunction ob(a,b){if(m)return V(18,1,a,b);Y[a]&&(clearTimeout(Y[a].id),delete Y[a]);if(!b)return 0;var c=setTimeout(()=>{delete Y[a];kc(()=>rc(a,performance.timeOrigin+performance.now()))},b);Y[a]={id:c,mb:b};return 0}\nfunction pb(a,b,c,d){a>>>=0;b>>>=0;c>>>=0;d>>>=0;var e=(new Date).getFullYear(),g=(new Date(e,0,1)).getTimezoneOffset();e=(new Date(e,6,1)).getTimezoneOffset();var h=Math.max(g,e);H()[a>>>2>>>0]=60*h;G()[b>>>2>>>0]=Number(g!=e);b=p=>{var v=Math.abs(p);return`UTC${0<=p?\"-\":\"+\"}${String(Math.floor(v/60)).padStart(2,\"0\")}${String(v%60).padStart(2,\"0\")}`};a=b(g);b=b(e);e<g?(X(a,c,17),X(b,d,17)):(X(a,d,17),X(b,c,17))}var tb=()=>Date.now(),sc=1;\nfunction qb(a,b,c){if(!(0<=a&&3>=a))return 28;if(0===a)a=Date.now();else if(sc)a=performance.timeOrigin+performance.now();else return 52;C[c>>>0>>>3]=BigInt(Math.round(1E6*a));return 0}var tc=[];function rb(a,b,c){a>>>=0;b>>>=0;c>>>=0;tc.length=0;for(var d;d=F()[b++>>>0];){var e=105!=d;e&=112!=d;c+=e&&c%8?4:0;tc.push(112==d?H()[c>>>2>>>0]:106==d?C[c>>>3]:105==d?G()[c>>>2>>>0]:I()[c>>>3>>>0]);c+=e?8:4}return Mb[a](...tc)}var sb=()=>{};function ub(a,b){return w(Lb(a>>>0,b>>>0))}\nvar vb=()=>{T+=1;throw\"unwind\";};function wb(){return 4294901760}var yb=()=>l?require(\"os\").cpus().length:navigator.hardwareConcurrency;function zb(){O(\"Cannot use emscripten_pc_get_function without -sUSE_OFFSET_CONVERTER\");return 0}\nfunction Ab(a){a>>>=0;var b=F().length;if(a<=b||4294901760<a)return!1;for(var c=1;4>=c;c*=2){var d=b*(1+.2/c);d=Math.min(d,a+100663296);a:{d=(Math.min(4294901760,65536*Math.ceil(Math.max(a,d)/65536))-y.buffer.byteLength+65535)/65536|0;try{y.grow(d);E();var e=1;break a}catch(g){}e=void 0}if(e)return!0}return!1}var uc=()=>{O(\"Cannot use convertFrameToPC (needed by __builtin_return_address) without -sUSE_OFFSET_CONVERTER\");return 0},Z={},vc=a=>{a.forEach(b=>{var c=uc();c&&(Z[c]=b)})};\nfunction Bb(){var a=Error().stack.toString().split(\"\\n\");\"Error\"==a[0]&&a.shift();vc(a);Z.Wa=uc();Z.$a=a;return Z.Wa}function Cb(a,b,c){a>>>=0;b>>>=0;if(Z.Wa==a)var d=Z.$a;else d=Error().stack.toString().split(\"\\n\"),\"Error\"==d[0]&&d.shift(),vc(d);for(var e=3;d[e]&&uc()!=a;)++e;for(a=0;a<c&&d[a+e];++a)G()[b+4*a>>>2>>>0]=uc();return a}\nvar wc={},yc=()=>{if(!xc){var a={USER:\"web_user\",LOGNAME:\"web_user\",PATH:\"/\",PWD:\"/\",HOME:\"/home/web_user\",LANG:(\"object\"==typeof navigator&&navigator.languages&&navigator.languages[0]||\"C\").replace(\"-\",\"_\")+\".UTF-8\",_:fa||\"./this.program\"},b;for(b in wc)void 0===wc[b]?delete a[b]:a[b]=wc[b];var c=[];for(b in a)c.push(`${b}=${a[b]}`);xc=c}return xc},xc;\nfunction Db(a,b){if(m)return V(19,1,a,b);a>>>=0;b>>>=0;var c=0;yc().forEach((d,e)=>{var g=b+c;e=H()[a+4*e>>>2>>>0]=g;for(g=0;g<d.length;++g)D()[e++>>>0]=d.charCodeAt(g);D()[e>>>0]=0;c+=d.length+1});return 0}function Eb(a,b){if(m)return V(20,1,a,b);a>>>=0;b>>>=0;var c=yc();H()[a>>>2>>>0]=c.length;var d=0;c.forEach(e=>d+=e.length+1);H()[b>>>2>>>0]=d;return 0}function Gb(a){return m?V(21,1,a):52}function Hb(a,b,c,d){return m?V(22,1,a,b,c,d):52}function Ib(a,b,c,d){return m?V(23,1,a,b,c,d):70}\nvar zc=[null,[],[]];function Jb(a,b,c,d){if(m)return V(24,1,a,b,c,d);b>>>=0;c>>>=0;d>>>=0;for(var e=0,g=0;g<c;g++){var h=H()[b>>>2>>>0],p=H()[b+4>>>2>>>0];b+=8;for(var v=0;v<p;v++){var P=F()[h+v>>>0],ua=zc[a];0===P||10===P?((1===a?la:w)(jc(ua)),ua.length=0):ua.push(P)}e+=p}H()[d>>>2>>>0]=e;return 0}m||Yb();var nc=[Kb,Wb,hc,Qa,Ra,Sa,Ta,Ua,Va,Wa,Xa,Ya,Za,$a,ab,bb,mb,nb,ob,Db,Eb,Gb,Hb,Ib,Jb],Ma,L;\n(async function(){function a(d,e){L=d.exports;L=Ac();Xb.push(L.Da);cc=L.Ea;ma=e;Ga();return L}M++;var b=La();if(f.instantiateWasm)return new Promise(d=>{f.instantiateWasm(b,(e,g)=>{a(e,g);d(e.exports)})});if(m)return new Promise(d=>{wa=e=>{var g=new WebAssembly.Instance(e,La());d(a(g,e))}});Ha??=f.locateFile?f.locateFile?f.locateFile(\"ort-wasm-simd-threaded.wasm\",r):r+\"ort-wasm-simd-threaded.wasm\":(new URL(\"ort-wasm-simd-threaded.wasm\",import.meta.url)).href;try{var c=await Ka(b);return a(c.instance,\nc.module)}catch(d){return ba(d),Promise.reject(d)}})();f._OrtInit=(a,b)=>(f._OrtInit=L.aa)(a,b);f._OrtGetLastError=(a,b)=>(f._OrtGetLastError=L.ba)(a,b);f._OrtCreateSessionOptions=(a,b,c,d,e,g,h,p,v,P)=>(f._OrtCreateSessionOptions=L.ca)(a,b,c,d,e,g,h,p,v,P);f._OrtAppendExecutionProvider=(a,b,c,d,e)=>(f._OrtAppendExecutionProvider=L.da)(a,b,c,d,e);f._OrtAddFreeDimensionOverride=(a,b,c)=>(f._OrtAddFreeDimensionOverride=L.ea)(a,b,c);\nf._OrtAddSessionConfigEntry=(a,b,c)=>(f._OrtAddSessionConfigEntry=L.fa)(a,b,c);f._OrtReleaseSessionOptions=a=>(f._OrtReleaseSessionOptions=L.ga)(a);f._OrtCreateSession=(a,b,c)=>(f._OrtCreateSession=L.ha)(a,b,c);f._OrtReleaseSession=a=>(f._OrtReleaseSession=L.ia)(a);f._OrtGetInputOutputCount=(a,b,c)=>(f._OrtGetInputOutputCount=L.ja)(a,b,c);f._OrtGetInputOutputMetadata=(a,b,c,d)=>(f._OrtGetInputOutputMetadata=L.ka)(a,b,c,d);f._OrtFree=a=>(f._OrtFree=L.la)(a);\nf._OrtCreateTensor=(a,b,c,d,e,g)=>(f._OrtCreateTensor=L.ma)(a,b,c,d,e,g);f._OrtGetTensorData=(a,b,c,d,e)=>(f._OrtGetTensorData=L.na)(a,b,c,d,e);f._OrtReleaseTensor=a=>(f._OrtReleaseTensor=L.oa)(a);f._OrtCreateRunOptions=(a,b,c,d)=>(f._OrtCreateRunOptions=L.pa)(a,b,c,d);f._OrtAddRunConfigEntry=(a,b,c)=>(f._OrtAddRunConfigEntry=L.qa)(a,b,c);f._OrtReleaseRunOptions=a=>(f._OrtReleaseRunOptions=L.ra)(a);f._OrtCreateBinding=a=>(f._OrtCreateBinding=L.sa)(a);\nf._OrtBindInput=(a,b,c)=>(f._OrtBindInput=L.ta)(a,b,c);f._OrtBindOutput=(a,b,c,d)=>(f._OrtBindOutput=L.ua)(a,b,c,d);f._OrtClearBoundOutputs=a=>(f._OrtClearBoundOutputs=L.va)(a);f._OrtReleaseBinding=a=>(f._OrtReleaseBinding=L.wa)(a);f._OrtRunWithBinding=(a,b,c,d,e)=>(f._OrtRunWithBinding=L.xa)(a,b,c,d,e);f._OrtRun=(a,b,c,d,e,g,h,p)=>(f._OrtRun=L.ya)(a,b,c,d,e,g,h,p);f._OrtEndProfiling=a=>(f._OrtEndProfiling=L.za)(a);var J=()=>(J=L.Aa)();f._free=a=>(f._free=L.Ba)(a);f._malloc=a=>(f._malloc=L.Ca)(a);\nvar Aa=(a,b,c,d,e,g)=>(Aa=L.Fa)(a,b,c,d,e,g),Ea=()=>(Ea=L.Ga)(),Vb=(a,b,c,d,e)=>(Vb=L.Ha)(a,b,c,d,e),$b=a=>($b=L.Ia)(a),dc=a=>(dc=L.Ja)(a),rc=(a,b)=>(rc=L.Ka)(a,b),lc=()=>(lc=L.La)(),bc=(a,b)=>(bc=L.Ma)(a,b),U=a=>(U=L.Na)(a),Ub=a=>(Ub=L.Oa)(a),Tb=()=>(Tb=L.Pa)();function Ac(){var a=L;a=Object.assign({},a);var b=d=>()=>d()>>>0,c=d=>e=>d(e)>>>0;a.Aa=b(a.Aa);a.Ca=c(a.Ca);a.Oa=c(a.Oa);a.Pa=b(a.Pa);a.__cxa_get_exception_ptr=c(a.__cxa_get_exception_ptr);return a}f.stackSave=()=>Tb();f.stackRestore=a=>U(a);\nf.stackAlloc=a=>Ub(a);f.setValue=function(a,b,c=\"i8\"){c.endsWith(\"*\")&&(c=\"*\");switch(c){case \"i1\":D()[a>>>0]=b;break;case \"i8\":D()[a>>>0]=b;break;case \"i16\":ta()[a>>>1>>>0]=b;break;case \"i32\":G()[a>>>2>>>0]=b;break;case \"i64\":C[a>>>3]=BigInt(b);break;case \"float\":va()[a>>>2>>>0]=b;break;case \"double\":I()[a>>>3>>>0]=b;break;case \"*\":H()[a>>>2>>>0]=b;break;default:O(`invalid type for setValue: ${c}`)}};\nf.getValue=function(a,b=\"i8\"){b.endsWith(\"*\")&&(b=\"*\");switch(b){case \"i1\":return D()[a>>>0];case \"i8\":return D()[a>>>0];case \"i16\":return ta()[a>>>1>>>0];case \"i32\":return G()[a>>>2>>>0];case \"i64\":return C[a>>>3];case \"float\":return va()[a>>>2>>>0];case \"double\":return I()[a>>>3>>>0];case \"*\":return H()[a>>>2>>>0];default:O(`invalid type for getValue: ${b}`)}};f.UTF8ToString=Lb;f.stringToUTF8=X;\nf.lengthBytesUTF8=a=>{for(var b=0,c=0;c<a.length;++c){var d=a.charCodeAt(c);127>=d?b++:2047>=d?b+=2:55296<=d&&57343>=d?(b+=4,++c):b+=3}return b};function Bc(){if(0<M)N=Bc;else if(m)aa(f),Fa();else{for(;0<Pb.length;)Pb.shift()(f);0<M?N=Bc:(f.calledRun=!0,z||(Fa(),aa(f)))}}Bc();f.PTR_SIZE=4;moduleRtn=ca;\n\n\n  return moduleRtn;\n}\n);\n})();\nexport default ortWasmThreaded;\nvar isPthread = globalThis.self?.name?.startsWith('em-pthread');\nvar isNode = typeof globalThis.process?.versions?.node == 'string';\nif (isNode) isPthread = (await import('worker_threads')).workerData === 'em-pthread';\n\n// When running as a pthread, construct a new instance on startup\nisPthread && ortWasmThreaded();\n"}
;
// Load only static binaries. No request depends on the contents of a photo.
let ready
async function unpack({file,base64,sha}){
  const source=file?await fetch(file,{credentials:'omit'}):new Response(Uint8Array.from(atob(base64),c=>c.charCodeAt(0)))
  if(!source.ok)throw Error('Could not load local AI')
  // Some hosts serve gzip files with Content-Encoding already set.
  const raw=new Uint8Array(await source.arrayBuffer())
  const bytes=raw[0]===31&&raw[1]===139
    ?new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
    :raw
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
  if(Array.from(hash,n=>n.toString(16).padStart(2,'0')).join('')!==sha)throw Error('Invalid local AI asset')
  return bytes
}
async function load(){
  const {weights,wasm,loader}=self.NeonAssets
  const [data,binary]=await Promise.all([unpack(weights),unpack(wasm)])
  const mjs=URL.createObjectURL(new Blob([loader],{type:'text/javascript'}))
  const url=URL.createObjectURL(new Blob([binary],{type:'application/wasm'}))
  try{
    ort.env.wasm.wasmPaths={mjs,wasm:url}
    return await self.NeonVision.init(ort,data)
  }finally{URL.revokeObjectURL(mjs);URL.revokeObjectURL(url)}
}
self.onmessage=async({data:{input,w,h}})=>{
  self.postMessage({started:true})
  let mask=null
  if(self.NeonAssets&&self.NeonVision.eligible(w,h)){
    try{
      ready??=load()
      const detect=await ready
      mask=await detect(input,w,h)
    }catch(err){ready=null;console.warn('NeonHK local fallback',err.message)}
  }
  const f=self.NeonEngine.prepare(input,w,h,mask)
  const choices=f.choices.map(({title,pixels,id,balance})=>({title,pixels,id,balance}))
  self.postMessage({input,w,h,choices,vision:f.vision,regions:f.regions,mask},
    [input.buffer,...choices.map(c=>c.pixels.buffer)])
}
