'use strict'
const ui=id=>document.getElementById(id)
const engine=globalThis.NeonEngine
const {inspect,filename}=globalThis.NeonInput
const stage=ui('stage'),photo=ui('photo'),divider=ui('divider')
const before=ui('before'),after=ui('after')
const pressed=(el,v)=>el.setAttribute('aria-pressed',String(v))
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n))
const pause=()=>new Promise(resolve=>setTimeout(resolve,0))
let frame=null,style='natural',split=true,percent=42,zoom=false,cx=.5,cy=.5
let serial=0,revision=0,loading=false,saving=false,cancel=null,receipt=null,timeout=null
const tags={urban:'建筑和招牌会多加一点颜色。',landscape:'天空和山海少加滤镜色，保留原色。',mixed:'建筑颜色稍浓，天空和植被更自然。',daylight:'白天少加滤镜色，保留白墙和灰面的原色。'}
const effects={architecture:'建筑和窗格的色彩略浓，亮边会受到保护。',sign:'突出招牌和灯具的颜色，保护亮字边缘。',person:'减轻人物区域的调色，保留自然肤色。',sky:'天空少加滤镜色，保留云层的色调。',water:'水面少加滤镜色，避免蓝色偏青。',sand:'沙地轻调冷暖，保留沙粒原色。',land:'山林和草木少加滤镜色，尽量保留原色。',surface:'地面的调色更轻，保留已有倒影。',vehicle:'车辆略微增强原色，保护车灯高光。'}
function dismiss(){
  clearTimeout(timeout)
  ui('notice').hidden=true
  ui('again').removeAttribute('href')
  if(receipt){
    const old=receipt
    setTimeout(()=>URL.revokeObjectURL(old),3000)
    receipt=null
  }
}
function notice(text,error=false,url=null,name=''){
  dismiss()
  const box=ui('notice')
  box.querySelector('span').textContent=text
  box.classList.toggle('error',error)
  const link=ui('again')
  link.hidden=!url
  if(url){receipt=url;link.href=url;link.download=name}
  box.hidden=false
  timeout=setTimeout(dismiss,error?8000:6500)
}
const names={architecture:'建筑',sign:'灯牌与灯具',person:'人物',sky:'天空',water:'水面',sand:'沙地',land:'山林草木',surface:'地面',vehicle:'车辆'}
function state(){
  ui('busy').hidden=!loading
  ui('progress').textContent=!idleWorker&&ui('worker').dataset.path?'正在加载本地调色引擎…':'正在本机分析画面…'
  if(!loading)stage.style.backgroundImage=''
  ui('empty').hidden=Boolean(frame)||loading
  ui('save').disabled=!frame||loading||saving
  ui('save').querySelector('span').textContent=saving?'正在核对全图…':'保存调色照片'
  for(const id of ['single','split','zoom'])ui(id).disabled=!frame||loading
  ui('clear').hidden=!frame&&!loading
  ui('demo').hidden=!frame?.sample
  for(const [i,b] of [...ui('examples').children].entries())pressed(b,frame?.sample===examples[i])
  ui('name').textContent=frame?.name||'尚未选择照片'
  ui('name').title=frame?.name||''
  ui('size').textContent=frame?(frame.reduced?'已缩小 · ':'')+frame.w+' × '+frame.h:'完整画面'
  for(const key of ['natural','vivid'])pressed(ui(key),style===key)
  ui('desc').textContent=style==='natural'?'轻调冷暖，保留原有光色。':'加深墨绿，突出暖红与金光。'

  ui('analysis').hidden=!frame
  ui('analysis').disabled=!frame?.mask||loading
  ui('analysis').textContent=frame?.vision==='pp-mobileseg'
    ?'本地 AI · '+(frame.regions.map(k=>names[k]).join('、')||'已分析画面'):'本地调色 · 基础模式'
  const tag=frame?.mask
    ?(frame.regions.includes('person')&&frame.regions[0]==='person'?effects.person
      :frame.regions.includes('sand')?effects.sand
      :frame.regions.includes('sign')?'突出灯牌颜色，保留发光文字的细节。'
      :frame.regions.includes('architecture')?'增强建筑色彩，保留高光细节。'
      :frame.regions.includes('water')?'减轻水面的色偏，保留原有水色。'
      :frame.regions.includes('land')?'减轻滤镜对山林和草木的影响。'
      :frame.regions.includes('person')?'减轻人物区域的调色，保留自然肤色。'
      :frame.regions.includes('sky')?'天空少加滤镜色，保留云层的色调。':tags[frame.output.balance])
    :tags[frame?.output.balance]
  ui('adapt').hidden=!tag
  ui('adapt').textContent=tag?'自动调整 · '+tag:''
  pressed(ui('split'),split);pressed(ui('single'),!split);pressed(ui('zoom'),zoom)
  ui('zoom').title=zoom?'返回全图':'放大细节'
  ui('zoom').setAttribute('aria-label',ui('zoom').title)
  ui('zoom').firstElementChild.firstElementChild.setAttribute('href',zoom?'#zoomOut':'#zoomIn')
}
function canvas(w,h){
  const c=document.createElement('canvas')
  c.width=w;c.height=h
  return c
}
function read(img,w,h){
  const c=canvas(w,h)
  const ctx=c.getContext('2d',{willReadFrequently:true})
  ctx.drawImage(img,0,0,w,h)
  const pixels=ctx.getImageData(0,0,w,h).data
  c.width=c.height=1
  return pixels
}
async function decode(src){
  const img=new Image()
  img.src=src
  await img.decode()
  return img
}
// Keep a single idle engine for the next photo. Cancel actively running
// work on replacement so an older selection can never overwrite a new one.
let idleWorker=null,evict
function releaseWorker(){
  clearTimeout(evict)
  idleWorker?.terminate()
  idleWorker=null
}
function compute(input,w,h){
  function local(){
    const f=engine.prepare(input,w,h)
    return {input,w,h,vision:f.vision,regions:f.regions,mask:null,choices:f.choices.map(({title,pixels,id,balance})=>({title,pixels,id,balance}))}
  }
  if(!globalThis.Worker||!NeonVision.eligible(w,h))return local()
  const path=ui('worker').dataset.path
  return new Promise((resolve,reject)=>{
    let worker,timer,prompt,url,done=false
    function stop(reuse=false){
      done=true
      clearTimeout(timer)
      clearTimeout(prompt)
      ui('basic').hidden=true
      ui('basic').onclick=null
      if(worker){
        worker.onmessage=worker.onerror=null
        if(reuse){
          idleWorker=worker
          evict=setTimeout(releaseWorker,120000)
        }else worker.terminate()
      }
      if(url)URL.revokeObjectURL(url)
      cancel=null
    }
    function fallback(){
      if(done)return
      stop()
      try{resolve(local())}catch(e){reject(e)}
    }
    try{
      clearTimeout(evict)
      worker=idleWorker
      idleWorker=null
      if(!worker){
        if(!path){
          const script=ui('core').textContent+'\n;'+ui('worker').textContent
          url=URL.createObjectURL(new Blob([script],{type:'text/javascript'}))
        }
        worker=new Worker(path||url)
      }
      cancel=()=>{stop();resolve(null)}
      worker.onmessage=e=>{
        if(done)return
        if(e.data.started){ui('progress').textContent='正在加载本地 AI 并识别画面…';return}
        stop(e.data.vision==='pp-mobileseg')
        resolve(e.data)
      }
      worker.onerror=e=>{e.preventDefault();fallback()}
      prompt=setTimeout(()=>{ui('basic').hidden=false;ui('basic').onclick=fallback},8500)
      timer=setTimeout(fallback,path?90000:35000)
      worker.postMessage({input,w,h})
    }catch{fallback()}
  })
}
function position(value){
  percent=clamp(value,0,100)
  photo.style.setProperty('--position',percent+'%')
  divider.setAttribute('aria-valuenow',Math.round(percent))
  divider.setAttribute('aria-valuetext','原片 '+Math.round(percent)+'%')
  before.hidden=divider.hidden=!split
  ui('left').hidden=!split||percent*photo.clientWidth<8500
  ui('right').hidden=split&&(100-percent)*photo.clientWidth<9500
}
function layout(){
  if(!frame)return
  stage.style.setProperty('--fitted',stage.clientWidth*frame.h/frame.w+'px')
  const s=Math.min(stage.clientWidth/frame.w,stage.clientHeight/frame.h)
  const w=Math.max(1,frame.w*s),h=Math.max(1,frame.h*s)
  photo.style.width=w+'px';photo.style.height=h+'px'
  photo.style.left=(stage.clientWidth-w)/2+'px';photo.style.top=(stage.clientHeight-h)/2+'px'
  position(percent)
}
function pan(x,y){
  const scale=zoom?2.5:1,r=.5/scale
  cx=clamp(x,r,1-r);cy=clamp(y,r,1-r)
  // Pan the two canvases together under a fixed screen-space divider.
  const transform='scale('+scale+') translate('+((.5-cx)*100)+'%,'+((.5-cy)*100)+'%)'
  after.style.transform=before.style.transform=transform
  photo.classList.toggle('zoomed',zoom)
  position(percent)
}
function put(c,p,w,h){
  c.width=w;c.height=h
  c.getContext('2d').putImageData(new ImageData(p,w,h),0,0)
}
function choose(next){
  style=next;revision++;dismiss()
  if(frame){
    frame.output=engine.select(frame,{style})
    put(after,frame.output.pixels,frame.w,frame.h)
  }
  state()
}
function begin(){
  if(ui('regions').open)ui('regions').close()
  cancel?.()
  serial++;revision++;dismiss()
  return serial
}
function clearPhoto(){
  releaseWorker()
  begin()
  frame=null;loading=false;zoom=false;split=true;percent=42
  photo.hidden=true
  stage.style.removeProperty('--fitted')
  before.width=after.width=1
  before.height=after.height=1
  state()
}
async function loadPhoto(file,sample){
  const id=begin()
  loading=true;state()
  let url
  try{
    if(file)await inspect(file)
    if(id!==serial)return
    const img=await decode(file?(url=URL.createObjectURL(file)):sample.src)
    if(id!==serial)return
    const {w,h,reduced}=engine.size(img.naturalWidth,img.naturalHeight)
    const input=read(img,w,h)
    if(!frame&&sample)stage.style.backgroundImage='url("'+sample.thumb+'")'
    img.removeAttribute('src')
    await pause()
    if(id!==serial)return
    const next=await compute(input,w,h)
    if(!next||id!==serial)return
    frame={...next,reduced,name:file?.name||sample.title,sample}
    zoom=false;split=true;percent=42
    put(before,frame.input,w,h)
    choose(style)
    photo.hidden=false
    layout();pan(.5,.5)
  }catch(e){
    if(id===serial){
      const message=['ANIMATED','DECODE','FORMAT'].includes(e.code)?e.message:'无法打开这张照片，请检查文件或尝试较小的图片。'
      notice(message+(frame?' 已保留上一张。':''),true)
    }
  }finally{
    if(url)URL.revokeObjectURL(url)
    if(id===serial){loading=false;state()}
  }
}
// Re-read a full PNG before exposing the local download. The browser canvas
// may quantize partially transparent colours during alpha premultiplication.
async function png(output){
  const {pixels,width:w,height:h}=output,c=canvas(w,h)
  let url
  try{
    put(c,pixels,w,h)
    let expected=output
    for(let i=3;i<pixels.length;i+=4)if(pixels[i]!==255){
      expected={width:w,height:h,pixels:c.getContext('2d').getImageData(0,0,w,h).data}
      break
    }
    const blob=expected!==output&&globalThis.CompressionStream
      ?await globalThis.NeonPNG.encode(output)
      :await new Promise(ok=>c.toBlob(ok,'image/png'))
    if(!blob)throw Error('PNG')
    c.width=c.height=1
    url=URL.createObjectURL(blob)
    const img=await decode(url)
    const width=img.naturalWidth,height=img.naturalHeight
    engine.verify(expected,{width,height,pixels:read(img,width,height)})
    return url
  }catch(e){if(url)URL.revokeObjectURL(url);throw e}
  finally{c.width=c.height=1}
}
async function save(){
  if(!frame||loading||saving)return
  const rev=revision,snapshot=frame.output
  saving=true;dismiss();state()
  try{
    const url=await png(snapshot)
    if(rev!==revision){URL.revokeObjectURL(url);return}
    const name=filename(frame.name,style)
    notice('全图已核对，已请求下载。',false,url,name)
    ui('again').click()
  }catch{
    if(rev===revision)notice('保存失败，未开始下载。请重试。',true)
  }finally{saving=false;state()}
}
let gesture=null
photo.onpointerdown=e=>{
  if(!frame||loading||e.button!==0||!e.isPrimary)return
  const rect=photo.getBoundingClientRect()
  const drag=split&&(!zoom||divider.contains(e.target))
  if(!drag&&!zoom)return
  gesture={id:e.pointerId,x:e.clientX,y:e.clientY,rect,cx,cy,drag}
  photo.setPointerCapture(e.pointerId)
  if(drag)position(100*(e.clientX-rect.left)/rect.width)
}
photo.onpointermove=e=>{
  const g=gesture
  if(!g||e.pointerId!==g.id)return
  if(g.drag)position(100*(e.clientX-g.rect.left)/g.rect.width)
  else pan(g.cx-(e.clientX-g.x)/g.rect.width/2.5,g.cy-(e.clientY-g.y)/g.rect.height/2.5)
}
photo.onlostpointercapture=photo.onpointercancel=photo.onpointerup=()=>{gesture=null}
divider.onkeydown=e=>{
  const target={Home:0,End:100,ArrowLeft:percent-2,ArrowRight:percent+2}[e.key]
  if(typeof target==='number'){position(target);e.preventDefault()}
}
ui('single').onclick=()=>{split=false;position(percent);state()}
ui('split').onclick=()=>{split=true;position(percent===0||percent===100?42:percent);state()}
ui('zoom').onclick=()=>{zoom=!zoom;pan(.5,.5);state()}
ui('save').onclick=save
ui('clear').onclick=clearPhoto
ui('natural').onclick=()=>choose('natural')
ui('vivid').onclick=()=>choose('vivid')
ui('info').onclick=()=>ui('guide').showModal()
ui('exit').onclick=()=>ui('guide').close()
ui('notice').querySelector('button').onclick=dismiss
ui('empty').onclick=ui('open').onclick=()=>ui('file').click()
ui('file').onchange=()=>{
  const f=ui('file').files[0]
  ui('file').value=''
  if(f)loadPhoto(f)
}
window.addEventListener('resize',layout)
window.addEventListener('dragover',e=>{
  e.preventDefault()
  if(e.dataTransfer.types.includes('Files'))ui('drag').hidden=false
})
window.addEventListener('dragleave',e=>{if(!e.relatedTarget)ui('drag').hidden=true})
window.addEventListener('drop',e=>{
  e.preventDefault();ui('drag').hidden=true
  if(e.dataTransfer.files.length===1)loadPhoto(e.dataTransfer.files[0])
  else notice('请一次拖入一张本机照片。',true)
})
function link(text,href){
  const a=document.createElement('a')
  a.textContent=text;a.href=href;a.target='_blank';a.rel='noopener noreferrer'
  return a
}
for(const sample of examples){
  const b=document.createElement('button'),img=new Image()
  img.src=sample.thumb;img.alt='';img.draggable=false
  b.innerHTML='<svg aria-hidden="true"><use href="#tick"/></svg>'
  b.prepend(img);b.append(sample.title)
  b.onclick=()=>loadPhoto(null,sample)
  ui('examples').append(b)
  const p=document.createElement('p'),c=sample.credit
  p.append(link(sample.title,c.source),' · '+c.author+' · ',link(c.license,c.terms))
  p.firstChild.title=c.title
  ui('credits').append(p)
}
ui('samples').hidden=ui('credits').hidden=!examples.length
if(examples.length)loadPhoto(null,examples[0])
else clearPhoto()
const hues={person:'#fa6784',architecture:'#ba8afa',sign:'#ffd24b',sand:'#efba76',land:'#73ee87',sky:'#639eff',water:'#23f1e5',surface:'#ff9855',vehicle:'#dce971'}
ui('closeRegions').onclick=()=>ui('regions').close()
ui('regions').onclose=()=>{ui('overlay').width=1;ui('legend').replaceChildren()}
ui('analysis').onclick=()=>{
  if(!frame?.mask||loading)return
  const {mask:m,w,h}=frame
  const shown=ui('overlay'),scale=Math.min(1,1280/Math.max(w,h))
  shown.width=Math.max(1,Math.round(w*scale));shown.height=Math.max(1,Math.round(h*scale))
  const ctx=shown.getContext('2d')
  const tiles=canvas(m.side,m.side),tc=tiles.getContext('2d')
  const legend=ui('legend')
  legend.replaceChildren()
  const areas=Object.entries(NeonFinish.groups).map(([key,ids])=>{
    const pixels=[]
    for(let i=0;i<m.labels.length;i++){
      if(m.scores[i]<=90||!ids.includes(m.labels[i]))continue
      const x=i%m.side,y=Math.floor(i/m.side)
      if(x>=m.dx&&y>=m.dy&&x<=m.side-1-m.dx&&y<=m.side-1-m.dy)pixels.push(i)
    }
    return {key,pixels}
  }).filter(a=>a.pixels.length>=.0025*(m.side-2*m.dx)*(m.side-2*m.dy))
    .sort((a,b)=>b.pixels.length-a.pixels.length)
  function paint(selected){
    ctx.drawImage(before,0,0,shown.width,shown.height)
    tc.clearRect(0,0,m.side,m.side)
    if(selected){
      ctx.fillStyle='rgba(0,0,0,.46)'
      ctx.fillRect(0,0,shown.width,shown.height)
    }
    for(const {key,pixels} of areas){
      if(selected&&selected!==key)continue
      tc.fillStyle=hues[key]
      for(const i of pixels){
        tc.globalAlpha=(selected ? .52 : .26)+.30*m.scores[i]/255
        tc.fillRect(i%m.side,Math.floor(i/m.side),1,1)
      }
    }
    const sx=m.dx+.5-m.scale/2,sy=m.dy+.5-m.scaleY/2
    ctx.drawImage(tiles,sx,sy,w*m.scale,h*m.scaleY,0,0,shown.width,shown.height)
    for(const btn of legend.children)pressed(btn,btn.dataset.key===selected)
    ui('hint').textContent=!areas.length?'这张照片没有足够明确的大片区域。':selected?effects[selected]:'点选类别可单独查看。彩色标记只用于解释，不会写入照片。'
  }
  for(const key of ['',...areas.map(a=>a.key)]){
    const b=document.createElement('button')
    b.dataset.key=key
    if(key){b.style.setProperty('--dot',hues[key]);b.append(document.createElement('i'))}
    b.append(names[key]||'全部')
    b.onclick=()=>paint(key)
    legend.append(b)
  }
  paint('')
  ui('regions').showModal()
}
