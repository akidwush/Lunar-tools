export type ToolMode='offline'|'online'|'hybrid'|'browser-online';
export interface ToolDefinition {
 readonly id:string; readonly name:string; readonly mode:ToolMode; readonly contractVersion:number;
 readonly registration:{readonly categoryId:string;readonly defaultAccess:'member';readonly defaultActive:false};
}
const registration = (categoryId:string) => ({categoryId,defaultAccess:'member',defaultActive:false} as const);
export const implementedTools=[
 {id:'auto-trace',name:'Auto Trace',mode:'hybrid',contractVersion:1,registration:registration('converter')},
 {id:'image-upscale',name:'Perbesar Gambar 4x',mode:'online',contractVersion:1,registration:registration('tools')},
 {id:'prompt-studio',name:'Prompt Studio',mode:'browser-online',contractVersion:1,registration:registration('tools')},
 {id:'crypto-market',name:'Crypto Market Scanner',mode:'offline',contractVersion:1,registration:registration('tools')},
 {id:'qr-generator',name:'QR Generator',mode:'offline',contractVersion:1,registration:registration('tools')},
 {id:'html-video',name:'HTML → Video',mode:'offline',contractVersion:1,registration:registration('converter')},
 {id:'image-to-png',name:'Image to PNG',mode:'offline',contractVersion:1,registration:registration('converter')},
 {id:'ocr-intel',name:'OCR Intel',mode:'offline',contractVersion:1,registration:registration('tools')},
 {id:'ai-image',name:'Lunar AI Image',mode:'browser-online',contractVersion:1,registration:registration('tools')},
 {id:'ai-video',name:'Lunar AI Video',mode:'browser-online',contractVersion:1,registration:registration('tools')},
 {id:'document-ai',name:'Document AI',mode:'browser-online',contractVersion:1,registration:registration('tools')},
 {id:'ai-image-detector',name:'LIFE',mode:'offline',contractVersion:1,registration:registration('tools')},
 {id:'morse',name:'Morse Code',mode:'offline',contractVersion:1,registration:registration('converter')},
 {id:'password-generator',name:'Password Generator',mode:'offline',contractVersion:1,registration:registration('tools')},
 {id:'placeholder-studio',name:'Placeholder Studio',mode:'browser-online',contractVersion:1,registration:registration('tools')},
 {id:'pdf-lab',name:'PDF Lab',mode:'offline',contractVersion:1,registration:registration('tools')},
 {id:'anime-discover',name:'Anime Discover',mode:'browser-online',contractVersion:1,registration:registration('tools')},
 {id:'anime-layer-splitter',name:'Anime Layer Splitter',mode:'offline',contractVersion:1,registration:registration('tools')},
 {id:'remove-bg-editor',name:'Editor latar',mode:'offline',contractVersion:1,registration:registration('tools')},
 {id:'remove-bg',name:'Remove BG',mode:'hybrid',contractVersion:1,registration:registration('tools')},
 {id:'svg-to-alight-xml',name:'SVG → Alight XML',mode:'offline',contractVersion:1,registration:registration('converter')},
 {id:'text-2d',name:'Animasi Teks 2D',mode:'offline',contractVersion:1,registration:registration('converter')},
 {id:'text-to-pdf',name:'Auto PDF',mode:'offline',contractVersion:1,registration:registration('converter')},
 {id:'quote-generator',name:'Quote Generator',mode:'offline',contractVersion:1,registration:registration('tools')},
 {id:'text-to-vector',name:'Text to Vector',mode:'offline',contractVersion:1,registration:registration('tools')},
 {id:'winrate-calculator',name:'Kalkulator Win Rate',mode:'offline',contractVersion:1,registration:registration('tools')},
 {id:'smart-cutout',name:'Smart Cutout',mode:'offline',contractVersion:1,registration:registration('tools')},
 {id:'avatar-studio',name:'Avatar Studio',mode:'offline',contractVersion:1,registration:registration('tools')},
 {id:'motion-2d',name:'Motion 2D',mode:'offline',contractVersion:1,registration:registration('tools')},
 {id:'motion-control',name:'Motion Control',mode:'offline',contractVersion:1,registration:registration('eksternal')},
 {id:'virus-scan',name:'Virus Scan',mode:'offline',contractVersion:1,registration:registration('tools')},
 {id:'web-encryption',name:'Web Enkripsi V2',mode:'offline',contractVersion:1,registration:registration('tools')},
 {id:'space-explorer',name:'Space Explorer',mode:'online',contractVersion:1,registration:registration('tools')},
 {id:'ip-asn-intelligence',name:'IP & ASN Intelligence',mode:'online',contractVersion:1,registration:registration('tools')},
 {id:'bmkg',name:'BMKG Indonesia',mode:'online',contractVersion:1,registration:registration('tools')},
] as const satisfies readonly ToolDefinition[];
export type ToolId=typeof implementedTools[number]['id'];
export type ServerToolId=Extract<typeof implementedTools[number],{mode:'online'|'hybrid'}>['id'];
export function isImplementedTool(id:string):id is ToolId{return implementedTools.some(tool=>tool.id===id);}
