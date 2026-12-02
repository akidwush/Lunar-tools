export type ToolMode='offline'|'online'|'hybrid';
export interface ToolDefinition {
 readonly id:string; readonly name:string; readonly mode:ToolMode; readonly contractVersion:number;
 readonly registration:{readonly categoryId:string;readonly defaultAccess:'member';readonly defaultActive:false};
}
export const implementedTools=[{id:'auto-trace',name:'Auto Trace',mode:'hybrid',contractVersion:1,registration:{categoryId:'converter',defaultAccess:'member',defaultActive:false}},{id:'image-upscale',name:'Perbesar Gambar 4x',mode:'online',contractVersion:1,registration:{categoryId:'tools',defaultAccess:'member',defaultActive:false}},{id:'image-hd-enhancer-v4',name:'Lunar Image HD Enhancer V4',mode:'online',contractVersion:1,registration:{categoryId:'tools',defaultAccess:'member',defaultActive:false}}] as const satisfies readonly ToolDefinition[];
export type ToolId=typeof implementedTools[number]['id'];
export type ServerToolId=Extract<typeof implementedTools[number],{mode:'online'|'hybrid'}>['id'];
export function isImplementedTool(id:string):id is ToolId{return implementedTools.some(tool=>tool.id===id);}
