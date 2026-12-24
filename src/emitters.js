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
