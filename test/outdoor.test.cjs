'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {baseline:prepare,select,prepare:current}=require('../src/engine.js')
const {grade073}=require('../src/atmosphere.js')
const {soften}=require('../src/outdoor.js')
const {open,encode}=require('../src/export.cjs')
const sharp=require('sharp')
function picture(fn,w=160,h=120){
  const p=new Uint8ClampedArray(w*h*4)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)p.set([...(fn(x/w,y/h)),255],4*(y*w+x))
  return p
}
const coast=(x,y)=>y<.4?[126,181,238]:y<.7?[63,142,165]:[211,204,184]
const hills=(x,y)=>y<.32?[201,219,232]:[89,114,59]
const twilight=(x,y)=>y<.46?[192,131,159]:[97,73,89]
const town=(x,y)=>y<.24?[146,185,230]:[157,156,150]
const night=(x,y)=>x>.6&&x<.8&&y>.21&&y<.4?[215,243,255]:[22,24,34]
const shift=(input,out)=>out.reduce((n,v,i)=>n+Math.abs(v-input[i]),0)
test('A day street, seascape, hills and twilight each get two restrained grades from the same source',()=>{
  for(const fn of [town,coast,hills,twilight]){
    const data=picture(fn),copy=data.slice(),f=prepare(data,160,120)
    const t=f.analysis.daylight.amount
    assert.ok(t>0&&t<=1)
    const amounts=[]
    for(const c of f.choices){
      assert.equal(c.restraint,t)
      const ref=grade073(data,f.w,f.h,c,f.guards)
      const d=shift(data,c.pixels)
      assert.ok(d>0&&d<shift(data,ref.pixels))
      amounts.push(d)
      for(let i=0;i<data.length;i++){
        const a=c.pixels[i],b=ref.pixels[i]
        assert.ok(a>=Math.min(b,data[i])&&a<=Math.max(b,data[i]))
      }
    }
    assert.ok(amounts[1]>amounts[0])
    assert.deepEqual(data,copy)
  }
})
test('A bright blue sign in a dark street does not trigger daylight correction',()=>{
  const f=prepare(picture(night),160,120)
  assert.equal(f.analysis.daylight.amount,0)
  for(const c of f.choices)assert.deepEqual(c.pixels,grade073(f.input,f.w,f.h,c,f.guards).pixels)
})
test('A narrow column of blue sky above a street is weaker evidence than a broad sky',()=>{
  const street=(x,y)=>x>.31&&x<.39&&y<.5?[150,200,240]:[62,68,74]
  const a=prepare(picture(street),160,120).analysis.daylight
  const b=prepare(picture(coast),160,120).analysis.daylight
  assert.ok(a.amount>0&&a.amount<b.amount)
})
test('Scene assessment persists across resolution changes and ignores invisible colours',()=>{
  const scores=[[160,120],[960,720],[319,181]].map(([w,h])=>prepare(picture(hills,w,h),w,h).analysis.daylight.amount)
  assert.ok(Math.max(...scores)-Math.min(...scores)<.05)
  const a=picture(coast),b=a.slice()
  for(let k=0;k<160*32;k++){a[4*k+3]=0;b.set([255,40,0,0],4*k)}
  const A=prepare(a,160,120),B=prepare(b,160,120)
  assert.deepEqual(A.analysis.daylight,B.analysis.daylight)
  assert.deepEqual(A.selected.slice(0,160*32*4),a.slice(0,160*32*4))
  assert.equal(prepare(new Uint8Array(4),1,1).analysis.daylight.amount,0)
})
test('Existing saturated colours do not change when there is no added tint, and the two grades cannot compound',()=>{
  const p=Uint8ClampedArray.of(255,0,58,255,21,128,254,255,80,88,66,120)
  assert.deepEqual(soften(p,p.slice(),1),p)
  const f=prepare(picture(twilight),160,120),original=select(f).pixels.slice()
  for(let i=0;i<6;i++)select(f,{style:i%2?'natural':'vivid'})
  assert.deepEqual(select(f).pixels,original)
})
test('An imported PNG uses the same automatic correction as a direct RGBA frame in both styles',async()=>{
  const data=picture(coast),ref=current(data,160,120)
  const src=await sharp(Buffer.from(data),{raw:{width:160,height:120,channels:4}}).png().toBuffer()
  const f=await open(src)
  for(const style of ['natural','vivid']){
    const selected=select(f,{style})
    assert.deepEqual(selected.pixels,select(ref,{style}).pixels)
    const {verification}=await encode(selected)
    assert.equal(verification.mismatches,0)
  }
})
