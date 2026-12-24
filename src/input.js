// Shared admission checks for the studio and the local tool. Read only
// chunk headers here. The host decoder must still validate the image.
(function(root,make){
  if(typeof module!=='undefined'&&module.exports)module.exports=make()
  else root.NeonInput=make()
})(globalThis,()=>{
  'use strict'
  function fail(code,message){throw Object.assign(new Error(message),{code})}
  const invalid=()=>fail('DECODE','照片无法读取，请检查文件是否完整。')
  const animation=()=>fail('ANIMATED','暂不支持动图，请选择一张静态照片。')
  async function inspect(blob){
    if(!blob.size)invalid()
    async function view(offset,length){
      return new DataView(await blob.slice(offset,offset+length).arrayBuffer())
    }
    const head=await view(0,32)
    if(head.byteLength>=3&&head.getUint16(0)===0xffd8&&head.getUint8(2)===255)return 'jpeg'
    if(head.byteLength>=8&&head.getUint32(0)===0x89504e47&&head.getUint32(4)===0x0d0a1a0a){
      // A valid APNG contains acTL before the first IDAT.
      for(let offset=8;offset+12<=blob.size;){
        const chunk=await view(offset,8),kind=chunk.getUint32(4)
        const next=offset+12+chunk.getUint32(0)
        if(next>blob.size)invalid()
        if(kind===0x6163544c)animation()
        if(kind===0x49444154)return 'png'
        offset=next
      }
      invalid()
    }
    if(head.byteLength>=21&&head.getUint32(0)===0x52494646&&head.getUint32(8)===0x57454250){
      if(head.getUint32(12)===0x56503858&&(head.getUint8(20)&2))animation()
      return 'webp'
    }
    fail('FORMAT','请选择 JPG、PNG 或 WebP 静态照片。')
  }
  function filename(name,style,n=1){
    const base=String(name).replace(/\.[^.]+$/,'').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').trim()
    const prefix=Array.from(base).slice(0,48).join('')||'Photo'
    return prefix+'-NeonHK-'+style+(n>1?'-'+n:'')+'.png'
  }
  return {inspect,filename}
})
