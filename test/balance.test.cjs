'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {baseline:prepare,select}=require('../src/engine.js')
const {grade080}=require('../src/atmosphere.js')
const {adjust}=require('../src/balance.js')
const {soften}=require('../src/outdoor.js')
const w=240,h=180
function scene(pixel){
  const input=new Uint8ClampedArray(4*w*h)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)input.set(pixel(x,y),4*(x+y*w))
  return prepare(input,w,h)
}
const block=(x,y)=>x%22<4||y%22<4?[48,45,39,255]:[75,113,137,255]
function change(f,c,start=0,end=h){
  const old=grade080(f.input,w,h,c,f.guards).pixels
  let delta=0
  for(let i=start*w*4;i<end*w*4;i++)delta+=Math.abs(c.pixels[i]-f.input[i])-Math.abs(old[i]-f.input[i])
  return delta
}
test('A facade strengthens both grades once, even after repeated preview changes',()=>{
  const f=scene(block),original=f.input.slice(),saved=f.selected.slice()
  assert.equal(f.choices[0].field,f.choices[1].field)
  for(const c of f.choices){
    assert.equal(c.balance,'urban')
    assert.ok(change(f,c)>0)
    assert.equal(select(f,{style:c.id}).balance,c.balance)
  }
  for(let i=0;i<5;i++)select(f,{style:i%2?'natural':'vivid'})
  assert.deepEqual(select(f).pixels,saved)
  assert.deepEqual(f.input,original)
})
test('An open horizon and wooded hills soften both grades without creating urban structure',()=>{
  for(const ground of [[54,135,160,255],[85,127,62,255]]){
    const f=scene((x,y)=>y<75?[102,181,225,255]:ground)
    for(const c of f.choices){
      assert.equal(c.field.urban,0)
      assert.equal(c.balance,'landscape')
      assert.ok(change(f,c)<0)
    }
  }
})
test('A single frame can strengthen windows while protecting the open sky above',()=>{
  const f=scene((x,y)=>y<80?[112,177,226,255].map((v,k)=>k===3?v:v-Math.floor(x/6)):block(x,y))
  for(const c of f.choices){
    assert.ok(change(f,c,0,45)<0)
    assert.ok(change(f,c,120,h)>0)
    const old=grade080(f.input,w,h,c,f.guards).pixels
    for(let i=0;i<45*w*4;i++)
      assert.ok(Math.abs(c.pixels[i]-f.input[i])<=Math.abs(old[i]-f.input[i]))
  }
})
test('Sub-half-level reductions can leave a pale sky unchanged at 8 bits',()=>{
  const f=scene((x,y)=>y<80?[112,177,226,255]:block(x,y))
  const [natural,vivid]=f.choices
  assert.ok(natural.field.grid[0]<0)
  assert.equal(change(f,natural,0,45),0)
  assert.ok(change(f,vivid,0,45)<0)
  assert.ok(change(f,natural,120,h)>0)
})
const field={urban:1,nature:0,cols:1,rows:1,grid:[.22],daylight:1}
const bare=n=>({skin:new Uint8Array(n),bright:new Uint8Array(n),shadow:new Uint8Array(n)})
test('Protected skin, highlights, shadows, daytime grey and both edges of a stroke resist extra gain',()=>{
  for(const rgb of [[140,139,141,255],[60,96,135,255],[61,95,131,125]]){
    for(const name of ['skin','bright','shadow',null]){
      const input=Uint8ClampedArray.from(rgb),graded=input.slice(),guards=bare(1)
      graded[1]+=18
      if(name)guards[name][0]=255
      const before=graded.slice()
      const label=adjust(input,graded,1,1,guards,field)
      if(!name&&rgb[0]===60){
        assert.equal(label,'urban')
        assert.ok(graded[1]>before[1])
      }else{
        assert.equal(label,'standard')
        assert.deepEqual(graded,before)
      }
    }
  }
  const input=Uint8ClampedArray.of(54,85,119,255,127,159,206,255)
  const out=input.slice()
  out[0]+=22;out[5]-=15
  const before=out.slice()
  adjust(input,out,2,1,bare(2),field)
  assert.deepEqual(out,before)
})
test('The added shift stays bounded and cannot clip a channel or invert a grade',()=>{
  const input=Uint8ClampedArray.of(60,100,141,255)
  for(const gain of [.22,-.095])for(let value=0;value<=255;value++){
    const out=Uint8ClampedArray.of(value,value,value,255)
    adjust(input,out,1,1,bare(1),{...field,grid:[gain]})
    assert.equal(out[3],255)
    for(let j=0;j<3;j++){
      assert.ok((out[j]-input[j])*(value-input[j])>=0)
      if(out[j]===value)continue
      assert.ok(out[j]>0&&out[j]<255)
      assert.ok(Math.abs(out[j]-value)<=(gain>0?4:7))
      assert.equal(Math.abs(out[j]-input[j])>Math.abs(value-input[j]),gain>0)
    }
  }
})
test('Hidden RGB and tiny inputs cannot establish city evidence',()=>{
  const f=scene((x,y)=>y>82?block(x,y):[0,0,0,0])
  const g=scene((x,y)=>y>82?block(x,y):[255,0,110,0])
  assert.deepEqual(f.choices[0].field,g.choices[0].field)
  const tiny=prepare(Uint8ClampedArray.of(21,22,25,255),1,1)
  assert.equal(select(tiny).balance,'standard')
})
test('A nonzero estimate without a visible pixel change does not display a correction',()=>{
  const input=Uint8ClampedArray.of(51,83,142,255),out=input.slice(),info={}
  out[0]+=4
  soften(input,out,1e-7,info)
  assert.equal(info.daylightAdjusted,false)
  assert.equal(adjust(input,input.slice(),1,1,bare(1),field),'standard')
})
