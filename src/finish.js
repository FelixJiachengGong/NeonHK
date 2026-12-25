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
