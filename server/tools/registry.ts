import {runAutoTrace,MAX_UPLOAD_JSON_BYTES} from './auto-trace/route.ts';
import {isColorProviderEnabled} from './auto-trace/engine.ts';
import type {ToolId} from './manifest.ts';
export const toolRegistry = {
 'auto-trace': {execute:runAutoTrace,maxBodyBytes:MAX_UPLOAD_JSON_BYTES,rateScope:'trace',config:()=>({colorEnabled:isColorProviderEnabled()})}
} satisfies Record<ToolId,{execute:typeof runAutoTrace;maxBodyBytes:number;rateScope:string;config:()=>unknown}>;
