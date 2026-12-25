'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {eligible}=require('../src/vision.js')
const {detect,dir,spec}=require('../src/model.cjs')
const {prepare,baseline}=require('../src/engine.js')
const {accumulate,metrics}=require('../tools/score.cjs')
const w=160,h=128
function pixels(){
  const p=new Uint8ClampedArray(w*h*4)
  for(let i=0;i<w*h;i++)p.set([60+i%w%64,80,106,255],i*4)
  return p
}
function mask(id,score=255){
  return {side:9,labels:new Uint8Array(81).fill(id),scores:new Uint8Array(81).fill(score),dx:0,dy:0,scale:8/w}
}
test('Very small and panoramic inputs use the colour engine alone',async()=>{
  assert.equal(eligible(128,640),true)
  assert.equal(eligible(641,128),false)
  assert.equal(await detect(pixels(),w,127),null)
})
test('Both looks react to region identity and ignore ambiguous classes',()=>{
  const input=pixels(),original=input.slice()
  const frames=[baseline(input,w,h),... [13,3,1,37].map(id=>prepare(input,w,h,mask(id)))]
  const local=prepare(input,w,h),uncertain=prepare(input,w,h,mask(1,0))
  assert.equal(local.vision,'local')
  assert.deepEqual(frames.slice(1).map(x=>x.regions[0]),['person','sky','architecture','sign'])
  for(let s=0;s<2;s++){
    const shift=f=>f.choices[s].pixels.reduce((t,v,i)=>t+Math.abs(v-input[i]),0)
    const [base,person,sky,building,sign]=frames.map(shift)
    assert.ok(base<shift(local)&&person<sky&&sky<building&&building<sign)
    assert.deepEqual(local.choices[s].pixels,uncertain.choices[s].pixels)
  }
  assert.deepEqual(input,original)
})
test('Extra colour is bounded, introduces no new endpoints and respects alpha',()=>{
  const p=pixels()
  for(let i=0;i<p.length;i+=4){p[i]=i%253;p[i+2]=(i>>2)%256;if(i%20===0)p[i+3]=i%255}
  const old=baseline(p,w,h),out=prepare(p,w,h,mask(37))
  for(const [s,c] of out.choices.entries())for(let i=0;i<p.length;i++){
    const a=old.choices[s].pixels[i],b=c.pixels[i]
    assert.ok(Math.abs(b-a)<=(s?9:7))
    if(a!==b)assert.ok(b>0&&b<255&&i%4!==3&&p[(i&~3)+3]===255)
  }
})
test('Segmentation scoring excludes unknown truth and penalizes other-class errors',()=>{
  const m=Array.from({length:8},()=>Array(8).fill(0))
  accumulate(m,mask(3),4,1,[0,0,7,-1])
  assert.equal(metrics(m).values[0].iou,2/3)
})
test('Verified graph runs end to end with the WASM backend',{skip:!spec.every(e=>fs.existsSync(path.join(dir,e.file)))},async()=>{
  const p=pixels(),m=await detect(p,w,h)
  assert.equal(m.labels.length,511*511)
  assert.ok(m.labels.every(v=>v<=150)&&m.scores.some(v=>v>0))
  assert.equal(prepare(p,w,h,m).vision,'pp-mobileseg')
})
test('Guided boundaries stay aligned and do not mix colour into the source',()=>{
 const {refine}=require('../src/vision.js'),m=mask(1),p=pixels()
 m.scale=8/(w-1);m.dy=(8-(h-1)*m.scale)/2
 for(let i=0;i<81;i++)if(i%9>4)m.labels[i]=3
 for(let x=0;x<w;x++)for(let y=0;y<h;y++)p.set(x>=83?[5,15,250,255]:[240,120,7,255],4*(y*w+x))
 const copy=p.slice(),n=refine(m,p,w,h)
 assert.equal(n.side,17);assert.equal(n.labels[8*17+8],1);assert.equal(n.labels[8*17+9],3)
 assert.equal(n.scale,2*m.scale)
 assert.equal(n.scores[0],0)
 assert.deepEqual(p,copy)
})
test('Sand is its own category, distinct from foliage and seawater',()=>{
  const input=pixels()
  assert.deepEqual([47,5,27].map(id=>prepare(input,w,h,mask(id)).regions[0]),['sand','land','water'])
})
test('A portrait uses independent row and column scales',()=>{
  const matrix=Array.from({length:8},()=>Array(8).fill(0))
  const m=mask(3)
  m.labels.fill(27,45)
  m.scale=4
  m.scaleY=2
  accumulate(matrix,m,3,5,[0,0,0,0,0,0,0,0,0,4,4,4,4,4,4])
  assert.equal(matrix[0][0],9)
  assert.equal(matrix[4][4],6)
})
