// Runs inside a dedicated worker. No image data leaves the worker's host.
self.onmessage=async({data:{input,w,h}})=>{
  let mask=null
  if(self.NeonAssets&&self.NeonVision.eligible(w,h)){
    try{
      const {tf,NeonAssets:{graph,weights,paths}}=self
      tf.wasm.setWasmPaths(paths)
      const data=Uint8Array.from(atob(weights),x=>x.charCodeAt(0))
      const detect=await self.NeonVision.init(tf,graph,data.buffer)
      mask=detect(input,w,h)
    }catch(err){console.warn('NeonHK local fallback',err.message)}
  }
  const f=self.NeonEngine.prepare(input,w,h,mask)
  const choices=f.choices.map(({title,pixels,id,balance})=>({title,pixels,id,balance}))
  self.postMessage({input,w,h,choices,vision:f.vision,regions:f.regions,mask},
    [input.buffer,...choices.map(c=>c.pixels.buffer)])
}
