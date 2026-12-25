'use strict'
// Generate a self-contained offline app. Only explicitly listed public examples
// go into the page. File paths, EXIF and the original files stay outside.
const path=require('node:path'),fs=require('node:fs/promises')
const sharp=require('sharp')
const json=v=>JSON.stringify(v).replaceAll('<','\\u003c')
async function build(list,output,{ai=true,web=false,repo=''}={}){
  const scenes=[]
  for(const {title,credit,photo} of list?JSON.parse(await fs.readFile(list,'utf8')):[]){
    if(!title||!credit?.author||!credit.title||!credit.license||![credit.source,credit.terms].every(url=>/^https:\/\//.test(url)))
      throw Error('Expected a title, creator, source and license for each example')
    const img=sharp(path.resolve(path.dirname(list),photo)).autoOrient().toColourspace('srgb')
    const jpeg=async(source,quality)=>'data:image/jpeg;base64,'+(await source.jpeg({quality,chromaSubsampling:'4:4:4'}).toBuffer()).toString('base64')
    const src=path.resolve(list)===path.resolve(__dirname,'../demo/photos.json')
      ?'data:image/jpeg;base64,'+(await fs.readFile(path.join(__dirname,'../demo',photo))).toString('base64')
      :await jpeg(img.clone().resize(1800,1800,{fit:'inside',withoutEnlargement:true}),94)
    const thumb=await jpeg(img.clone().resize(256,170,{fit:'cover'}),86)
    scenes.push({title,credit,src,thumb})
  }
  const read=file=>fs.readFile(path.join(__dirname,file),'utf8')
  const kernels=['grade','emitters','recipe','protect','outdoor','balance','atmosphere','finish','engine','vision','input']
  const profile={...require('../profiles/b2.json'),...require('../profiles/b21.json')}
  const core=['globalThis.NeonProfile='+json(profile),...await Promise.all(kernels.map(k=>read('../src/'+k+'.js')))].join('\n;\n')
  const script=['const examples='+json(scenes),await read('rgba.js'),await read('app.js')].join('\n;\n')
  const css=await read('style.css')
  const worker=(ai?require('./bundle.cjs').bundle(web?path.dirname(output):null):'')+'\n;\n'+await read('worker.js')
  if(/<\/script/i.test(worker))throw Error('Invalid worker source')
  const dir=path.dirname(output)
  const engine=core+'\n;'+worker
  const asset='engine-'+require('node:crypto').createHash('sha256').update(engine).digest('hex').slice(0,12)+'.js'
  if(web)await fs.writeFile(path.join(dir,asset),engine,{flag:'wx'})
  let html=(await read('index.html')).replace('/* STYLE */',()=>css)
    .replace('/* WORKER */',()=>web?'':worker).replace('/* CORE */',()=>core).replace('/* APP */',()=>script)
  if(web){
    for(const [i,sample] of scenes.entries()){
      const file='example-'+(i+1)+'.jpg'
      await fs.writeFile(path.join(dir,file),Buffer.from(sample.src.split(',')[1],'base64'),{flag:'wx'})
      html=html.replace(sample.src,file)
    }
    html=html.replace("worker-src blob:","worker-src 'self' blob:").replace("img-src data:","img-src 'self' data:")
      .replace('id="worker"','id="worker" data-path="'+asset+'"')
      .replace('<!-- attribution -->','<p><a href="THIRD_PARTY.txt" target="_blank" rel="noreferrer">第三方软件与样片许可</a></p>')
      .replace('<!-- source -->',repo?'<a class="repo" href="'+repo+'" target="_blank" rel="noreferrer">GitHub</a>':'')
  }
  await fs.writeFile(output,html,{flag:'wx',mode:0o600})
}
if(require.main===module){
  const [dest,list]=process.argv.slice(2)
  if(!dest)throw Error('Usage: node studio/build.cjs new.html [examples.json]')
  build(list,dest).catch(e=>{console.error(e.message);process.exitCode=1})
}
module.exports={build}
