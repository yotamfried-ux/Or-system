import sharp from "sharp";
import {validUpload} from "./file-validation.mjs";

// Verify decoding, dimensions and the declared format before sending bytes to
// private storage. Keep the original document intact for a human reviewer.
export async function validClearanceImage(file:File) {
  if(!["image/jpeg","image/png"].includes(file.type)||!await validUpload(file,false)) return false;
  try {
    const decoder=sharp(Buffer.from(await file.arrayBuffer()),{limitInputPixels:20_000_000,failOn:"warning"});
    const meta=await decoder.metadata();
    if((meta.pages??1)!==1 || "image/"+meta.format!==file.type) return false;
    await decoder.timeout({seconds:5}).resize(16,16,{fit:"inside"}).png().toBuffer();
    return true;
  } catch {return false;}
}
