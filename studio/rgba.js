// A canvas stores premultiplied colour. For transparent exports, send the
// straight RGBA bytes directly to PNG's zlib stream, avoiding a second rounding.
(function(root,make){
  if(typeof module!=='undefined'&&module.exports)module.exports=make()
  else root.NeonPNG=make()
})(globalThis,()=>{
  'use strict'
  const table=new Uint32Array(256)
  for(let i=0;i<table.length;i++){
    let n=i
    for(let bit=0;bit<8;bit++)n=(n>>>1)^((n&1)?0xedb88320:0)
    table[i]=n
  }
  function word(n){
    const data=new Uint8Array(4)
    new DataView(data.buffer).setUint32(0,n)
    return data
  }
  function chunk(type,bytes){
    const label=new TextEncoder().encode(type)
    let crc=0xffffffff
    for(const block of [label,bytes])for(let i=0;i<block.length;i++)
      crc=table[(crc^block[i])&255]^(crc>>>8)
    return [word(bytes.length),label,bytes,word(~crc)]
  }
  async function encode({width,height,pixels}){
    const stride=width*4
    if(!(width>0&&height>0&&pixels.length===stride*height))throw Error('Invalid RGBA frame')
    const raw=new Uint8Array((stride+1)*height)
    // Filter byte 0 at the beginning of each scanline.
    for(let y=0;y<height;y++)raw.set(pixels.subarray(y*stride,(y+1)*stride),y*(stride+1)+1)
    const stream=new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))
    const data=new Uint8Array(await new Response(stream).arrayBuffer())
    const header=Uint8Array.of(...word(width),...word(height),8,6,0,0,0)
    return new Blob([Uint8Array.of(137,80,78,71,13,10,26,10),...chunk('IHDR',header),
      ...chunk('IDAT',data),...chunk('IEND',new Uint8Array())],{type:'image/png'})
  }
  return {encode}
})
