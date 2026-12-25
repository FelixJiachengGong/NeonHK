// Load only static binaries. No request depends on the contents of a photo.
let ready
async function unpack({file,base64,sha}){
  const source=file?await fetch(file,{credentials:'omit'}):new Response(Uint8Array.from(atob(base64),c=>c.charCodeAt(0)))
  if(!source.ok)throw Error('Could not load local AI')
  // Some hosts serve gzip files with Content-Encoding already set.
  const raw=new Uint8Array(await source.arrayBuffer())
  const bytes=raw[0]===31&&raw[1]===139
    ?new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
    :raw
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
  if(Array.from(hash,n=>n.toString(16).padStart(2,'0')).join('')!==sha)throw Error('Invalid local AI asset')
  return bytes
}
async function load(){
  const {weights,wasm,loader}=self.NeonAssets
  const [data,binary]=await Promise.all([unpack(weights),unpack(wasm)])
  const mjs=URL.createObjectURL(new Blob([loader],{type:'text/javascript'}))
  const url=URL.createObjectURL(new Blob([binary],{type:'application/wasm'}))
  try{
    ort.env.wasm.wasmPaths={mjs,wasm:url}
    return await self.NeonVision.init(ort,data)
  }finally{URL.revokeObjectURL(mjs);URL.revokeObjectURL(url)}
}
self.onmessage=async({data:{input,w,h}})=>{
  self.postMessage({started:true})
  let mask=null
  if(self.NeonAssets&&self.NeonVision.eligible(w,h)){
    try{
      ready??=load()
      const detect=await ready
      mask=await detect(input,w,h)
    }catch(err){ready=null;console.warn('NeonHK local fallback',err.message)}
  }
  const f=self.NeonEngine.prepare(input,w,h,mask)
  const choices=f.choices.map(({title,pixels,id,balance})=>({title,pixels,id,balance}))
  self.postMessage({input,w,h,choices,vision:f.vision,regions:f.regions,mask},
    [input.buffer,...choices.map(c=>c.pixels.buffer)])
}
