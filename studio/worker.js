// Load the model once per worker. Never retain a photo between messages.
let ready
async function load(){
  const {tf,NeonAssets:{graph,weights,paths}}=self
  tf.wasm.setWasmPaths(paths)
  const data=Uint8Array.from(atob(weights),x=>x.charCodeAt(0))
  return self.NeonVision.init(tf,graph,data.buffer)
}
self.onmessage=async({data:{input,w,h}})=>{
  self.postMessage({started:true})
  let mask=null
  if(self.NeonAssets&&self.NeonVision.eligible(w,h)){
    try{
      ready??=load()
      const detect=await ready
      mask=detect(input,w,h)
    }catch(err){ready=null;console.warn('NeonHK local fallback',err.message)}
  }
  const f=self.NeonEngine.prepare(input,w,h,mask)
  const choices=f.choices.map(({title,pixels,id,balance})=>({title,pixels,id,balance}))
  self.postMessage({input,w,h,choices,vision:f.vision,regions:f.regions,mask},
    [input.buffer,...choices.map(c=>c.pixels.buffer)])
}
