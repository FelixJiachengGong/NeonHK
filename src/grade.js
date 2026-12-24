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
