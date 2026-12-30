export interface RasterResult {
 bytes: Uint8Array;
 mime: 'image/jpeg' | 'image/png' | 'image/webp';
 width: number;
 height: number;
}

export type ToolResult = { status: number; body: unknown } | { status: 200; image: RasterResult };

export function rasterDataUrl({bytes,mime}:RasterResult) {
 return 'data:'+mime+';base64,'+Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength).toString('base64');
}
