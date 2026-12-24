'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {twoLevels}=require('../src/atmosphere.js')
const w=80,h=60
function fixture(lamp=true){
  const pixels=new Uint8Array(w*h*4)
  for(let x=0;x<w;x++)for(let y=0;y<h;y++){
    const v=66+((x+y*3)%9)*3
    pixels.set(lamp && (x-32)**2+(y-7)**2<=16?[242,31,11,255]:[v,v,v,255],(y*w+x)*4)
  }
  return pixels
}
test('Both presets work equally on flat surfaces and scenes without lights',()=>{
  const flat=fixture()
  for(let i=4*w*12;i<flat.length;i+=4)flat.set([65,65,65,255],i)
  for(const data of [fixture(),fixture(false),flat]){
    const result=twoLevels(data,w,h)
    assert.deepEqual(result.choices.map(c=>c.id),['natural','vivid'])
    const [natural,vivid]=result.choices
    assert.equal(result.selected,natural.pixels)
    assert.notDeepEqual(natural.pixels,vivid.pixels)
  }
})
test('Both presets grade the whole frame and preserve opacity and source bytes',()=>{
  const d=fixture(),original=d.slice()
  const {choices:[a,b]}=twoLevels(d,w,h)
  for(const start of [0,w*40*4])
    assert.notDeepEqual(a.pixels.slice(start,start+w*12*4),b.pixels.slice(start,start+w*12*4))
  for(const c of [a,b]){
    for(let i=3;i<d.length;i+=4)assert.equal(c.pixels[i],d[i])
  }
  assert.deepEqual(d,original)
})
test('Both modes respond to the photo and reject a raster size mismatch',()=>{
 const dim=fixture(),bright=fixture().map((v,i)=>i%4===3?v:Math.min(v+85,255))
 const A=twoLevels(dim,w,h),B=twoLevels(bright,w,h)
 assert.ok(A.stats.p50<B.stats.p50)
 for(const i of [0,1])assert.ok(A.choices[i].params.depth<B.choices[i].params.depth)
 assert.throws(()=>twoLevels(dim,w,h+1))
})
