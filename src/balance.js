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
