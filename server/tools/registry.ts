import {runEnhancer,MAX_HD4_JSON_BYTES,enhancerConfig} from './image-hd-enhancer-v4/route.ts';
import {runImageUpscale,MAX_UPSCALE_JSON_BYTES,upscaleAvailable} from './image-upscale/route.ts';
import {runAutoTrace,MAX_UPLOAD_JSON_BYTES} from './auto-trace/route.ts';
import {isColorProviderEnabled} from './auto-trace/engine.ts';
import type {ServerToolId,ToolId} from './manifest.ts';
export interface ServerImplementation {
 execute(body:Record<string,unknown>,context:{signal:AbortSignal;ownerId?:string}):Promise<{status:number;body:unknown;image?:{bytes:Buffer;mime:string;filename:string;metadata:string;original?:Buffer}}>;
 maxBodyBytes:number;rateScope:string;config:()=>unknown;
}
export const toolRegistry:Partial<Record<ToolId,ServerImplementation>> & Record<ServerToolId,ServerImplementation> = {
 'auto-trace':{execute:runAutoTrace,maxBodyBytes:MAX_UPLOAD_JSON_BYTES,rateScope:'trace',config:()=>({colorEnabled:isColorProviderEnabled()})},
 'image-upscale':{execute:runImageUpscale,maxBodyBytes:MAX_UPSCALE_JSON_BYTES,rateScope:'image-upscale',config:()=>({available:upscaleAvailable()})},
 'image-hd-enhancer-v4':{execute:runEnhancer,maxBodyBytes:MAX_HD4_JSON_BYTES,rateScope:'image-hd-enhancer-v4',config:enhancerConfig}
};
