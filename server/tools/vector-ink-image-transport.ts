import {createSecureTransport} from './image-upscale/transport.ts';

export const VECTOR_INK_UPSCALE='https://us-central1-vector-ink.cloudfunctions.net/upscaleImage';
export const VECTOR_INK_REMOVE_BG='https://us-central1-vector-ink.cloudfunctions.net/removeBackground';
export const VECTOR_INK_REMOVE_BG_TOKEN='https://us-central1-vector-ink.cloudfunctions.net/getToken';
type OfficialEndpoint=typeof VECTOR_INK_UPSCALE|typeof VECTOR_INK_REMOVE_BG|typeof VECTOR_INK_REMOVE_BG_TOKEN;

/**
 * The fixed first-party callables can use the hosting runtime's HTTPS
 * egress. Operator-supplied destinations retain public-IP DNS pinning.
 * The calling engine bounds the streamed response and owns the deadline.
 */
export function vectorInkImageTransport(endpoint:string,official:OfficialEndpoint,maxBytes:number):typeof fetch{
 if(endpoint!==official)return createSecureTransport('hd4',maxBytes,endpoint);
 return async(input,init)=>{
  if((typeof input!=='string'&&!(input instanceof URL))||String(input)!==official)throw Error('VECTOR_INK_DESTINATION');
  return fetch(official,{...init,cache:'no-store',redirect:'error'});
 };
}
