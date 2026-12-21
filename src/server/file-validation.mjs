export async function validUpload(file,video) {
  if(!file || file.size<16 || file.size>(video?24:10)*1024*1024) return false;
  const h=Buffer.from(await file.slice(0,16).arrayBuffer());
  // iPhone recordings (.mov) use the same ISO container as MP4.
  if(video) return (/^video\/(mp4|quicktime)$/.test(file.type) && h.toString("ascii",4,8)==="ftyp") ||
    (file.type==="video/webm" && h.readUInt32BE(0)===0x1a45dfa3);
  return (file.type==="image/jpeg" && h[0]===255 && h[1]===216 && h[2]===255) ||
    (file.type==="image/png" && h.toString("hex",0,8)==="89504e470d0a1a0a") ||
    (file.type==="image/webp" && h.toString("ascii",0,4)==="RIFF" && h.toString("ascii",8,12)==="WEBP");
}
