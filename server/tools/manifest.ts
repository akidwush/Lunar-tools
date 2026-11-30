// Shared, browser-safe implementation identifiers. No catalog policy here.
export const implementedTools = [{id:'auto-trace',name:'Auto Trace'}] as const;
export type ToolId = typeof implementedTools[number]['id'];
export function isImplementedTool(id:string):id is ToolId {
 return implementedTools.some(tool=>tool.id===id);
}
