// Stanford Background Dataset cross-taxonomy evaluation, micro counts.
// 'Other' is an unmatched class. Exclude negative (unlabelled) pixels only.
'use strict'
const names=['sky','tree','road','grass','water','building','mountain','other']
const map=[[3],[5,73],[7,12],[10,30],[22,27,61,109,129],[1,2,9,15,26,49,85],[17,69]]
const transfer=Array.from({length:151},(_,id)=>{const i=map.findIndex(group=>group.includes(id));return i<0?7:i})
function accumulate(matrix,mask,w,h,actual){
  if(actual.length!==w*h)throw Error('Label size mismatch')
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const a=actual[y*w+x]
    if(a<0)continue
    const id=mask.labels[Math.round(mask.dy+y*mask.scale)*mask.side+Math.round(mask.dx+x*mask.scale)]
    matrix[a][transfer[id]]++
  }
}
function metrics(matrix){
  const values=names.map((name,i)=>{
    const tp=matrix[i][i],truth=matrix[i].reduce((a,b)=>a+b,0),predicted=matrix.reduce((sum,r)=>sum+r[i],0)
    return {name,truth,predicted,precision:tp/predicted,recall:tp/truth,iou:tp/(truth+predicted-tp)}
  })
  return {values,miou:values.slice(0,7).reduce((s,v)=>s+v.iou,0)/7}
}
async function run(dir){
  const sharp=require('sharp'),{detect}=require('../src/model.cjs'),fs=require('node:fs'),path=require('node:path')
  const ids=fs.readFileSync(path.join(dir,'horizons.txt'),'utf8').trim().split('\n').map(l=>l.split(' ')[0]).sort()
  if(ids.length!==715)throw Error('Expected original 715-file Stanford Background Dataset index')
  const matrix=names.map(()=>names.map(()=>0))
  for(let i=0;i<120;i++){
    const id=ids[Math.floor((i+.5)*ids.length/120)]
    const file=path.join(dir,'images',id+'.jpg')
    const labels=fs.readFileSync(path.join(dir,'labels',id+'.regions.txt'),'utf8').trim().split(/\s+/).map(Number)
    const {data,info:{width:w,height:h}}=await sharp(file).autoOrient().toColourspace('srgb').ensureAlpha().raw().toBuffer({resolveWithObject:true})
    accumulate(matrix,await detect(data,w,h),w,h,labels)
  }
  console.log(JSON.stringify({matrix,...metrics(matrix)},null,2))
}
if(require.main===module)run(process.argv[2]).catch(e=>{console.error(e.message);process.exitCode=1})
module.exports={accumulate,metrics}
