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
