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
