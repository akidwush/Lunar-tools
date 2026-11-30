/**
 * Prepare a sanitized SVG for the viewport renderer without reducing it
 * to <path> elements. Keep defs, geometry, styles, nested transforms,
 * gradients and clipping, exactly as accepted by the upstream sanitizer.
 *
 * Input MUST first pass the Nexora sanitizeSvg() function.
 */
const SVG_NS='http://www.w3.org/2000/svg';
export function parseViewportSvg<T extends {documentElement: {localName:string|null;namespaceURI:string|null;getAttribute(name:string):string|null;getElementsByTagName(name:string):{length:number}}|null;getElementsByTagName(name:string):{length:number}}>(sanitizedSource:string,parser:{parseFromString(source:string,mime:'image/svg+xml'):T}){
 const doc=parser.parseFromString(sanitizedSource,'image/svg+xml');
 const root=doc.documentElement;
 if(!root||root.localName!=='svg'||root.namespaceURI!==SVG_NS||
    doc.getElementsByTagName('parsererror').length>0)throw Error('SVG tidak valid.');
 const vb=(root.getAttribute('viewBox')||'').trim().split(/[\s,]+/).map(Number);
 if(vb.length!==4||!vb.every(Number.isFinite)||vb[2]<=0||vb[3]<=0)throw Error('SVG tidak memiliki viewBox valid.');
 const tags=['path','rect','circle','ellipse','polygon','polyline','line','use'];
 if(!tags.some(tag=>root.getElementsByTagName(tag).length>0))
  throw Error('SVG tidak memiliki geometri yang bisa dipratinjau.');
 return {root:root as NonNullable<T['documentElement']>,vb,width:vb[2],height:vb[3]};
}
