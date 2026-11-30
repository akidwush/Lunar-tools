import test from 'node:test';
import assert from 'node:assert/strict';
import {DOMParser,XMLSerializer} from '@xmldom/xmldom';
import {parseViewportSvg} from './svg-viewport.mjs';
test('preview preserves original SVG groups, transforms, shapes, filters and gradients',()=>{
 const source='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 20"><defs><linearGradient id="g"><stop offset="0" stop-color="red"/></linearGradient><clipPath id="c"><circle cx="15" cy="10" r="9"/></clipPath></defs><g transform="translate(2 3)" clip-path="url(#c)"><rect x="1" y="2" width="9" height="8" fill="url(#g)"/><path d="M0 0L5 5"/></g></svg>';
 const {root,vb}=parseViewportSvg(source,new DOMParser());
 assert.deepEqual(vb,[0,0,40,20]);
 assert.equal(root.getElementsByTagName('rect').length,1);
 assert.equal(root.getElementsByTagName('circle').length,1);
 assert.equal(root.getElementsByTagName('linearGradient').length,1);
 assert.equal(root.getElementsByTagName('g')[0].getAttribute('transform'),'translate(2 3)');
 assert.equal(root.getElementsByTagName('rect')[0].getAttribute('fill'),'url(#g)');
 assert.equal(new XMLSerializer().serializeToString(root),source);
});
test('reject malformed or non-geometric SVG',()=>{
 assert.throws(()=>parseViewportSvg('<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>',new DOMParser()),/viewBox/);
 assert.throws(()=>parseViewportSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 10"></svg>',new DOMParser()),/geometri/);
 assert.throws(()=>parseViewportSvg('<html/>',new DOMParser()),/SVG tidak valid/);
});
