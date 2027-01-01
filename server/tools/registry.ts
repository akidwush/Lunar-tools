import {runRemoveBg,MAX_REMOVE_BG_JSON_BYTES,removeBgCapability} from './remove-bg/route.ts';
import {runBmkg} from './bmkg/route.ts';
import {runSpaceExplorer} from './space-explorer/route.ts';
import {runIpAsn} from './ip-asn-intelligence/route.ts';
import {runImageUpscale,MAX_UPSCALE_JSON_BYTES,upscaleAvailable,upscaleMode} from './image-upscale/route.ts';
import {runAutoTrace,MAX_UPLOAD_JSON_BYTES} from './auto-trace/route.ts';
import {isColorProviderEnabled} from './auto-trace/engine.ts';
import type {AsuRemoveBgClient} from './remove-bg/asu-provider.ts';
import type {ToolResult} from './image-result.ts';
import type {ServerToolId,ToolId} from './manifest.ts';
export interface ServerImplementation {
 execute(body:Record<string,unknown>,context:{signal:AbortSignal;ownerId?:string;streamImage?:boolean;removeBgClient?:AsuRemoveBgClient}):Promise<ToolResult>;
 maxBodyBytes:number;rateScope:string;config:()=>unknown;
}
export const toolRegistry:Partial<Record<ToolId,ServerImplementation>> & Record<ServerToolId,ServerImplementation> = {
 'space-explorer':{execute:runSpaceExplorer,maxBodyBytes:1024,rateScope:'space-explorer',config:()=>({provider:'NASA Image and Video Library'})},
 'ip-asn-intelligence':{execute:runIpAsn,maxBodyBytes:256,rateScope:'ip-asn-intelligence',config:()=>({provider:'RIPEstat'})},
 'bmkg':{execute:runBmkg,maxBodyBytes:1024,rateScope:'bmkg',config:()=>({provider:'BMKG'})},
 'auto-trace':{execute:runAutoTrace,maxBodyBytes:MAX_UPLOAD_JSON_BYTES,rateScope:'trace',config:()=>({colorEnabled:isColorProviderEnabled()})},
 'remove-bg':{execute:runRemoveBg,maxBodyBytes:MAX_REMOVE_BG_JSON_BYTES,rateScope:'remove-bg',config:removeBgCapability},
 'image-upscale':{execute:runImageUpscale,maxBodyBytes:MAX_UPSCALE_JSON_BYTES,rateScope:'image-upscale',config:()=>({available:upscaleAvailable(),mode:upscaleMode()})}
};
