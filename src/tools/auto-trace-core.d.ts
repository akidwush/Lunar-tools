export function sanitizeSvg(source:string):string;
export function ungroupSvgString(source:string):{svg:string;flattened:number;skipped:number};
export function preprocessColor(file:File,onRetry:(error:unknown)=>void,signal:AbortSignal):Promise<{base64:string;width:number;height:number}>;
