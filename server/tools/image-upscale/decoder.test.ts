import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {decodeImage} from './decoder.ts';
const signal=new AbortController().signal;
for(const format of ['jpeg','png','webp'] as const){
 test('decode real '+format,async()=>{
  const bytes=await sharp({create:{width:8,height:6,channels:3,background:'red'}}).toFormat(format).toBuffer();
  assert.deepEqual(await decodeImage(bytes,`image/${format}`,signal),{width:8,height:6});
  await assert.rejects(decodeImage(bytes,format==='png'?'image/jpeg':'image/png',signal));
  await assert.rejects(decodeImage(bytes.subarray(0,12),`image/${format}`,signal));
 });
}
test('reject cancelled decode',async()=>{
 const controller=new AbortController();controller.abort();
 await assert.rejects(decodeImage(new Uint8Array(),'image/png',controller.signal));
});
