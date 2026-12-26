import {lazy} from 'react';
import type {ToolId} from '../../server/tools/manifest';
export const toolPages = {
 'auto-trace':lazy(async()=>{await import('./auto-trace.css');return import('./AutoTrace')}),
 'image-upscale':lazy(()=>import('./image-upscale/ToolPage')),
 'qr-generator':lazy(()=>import('./qr-generator/ToolPage')),
 'image-to-png':lazy(()=>import('./image-to-png/ToolPage')),
 'morse':lazy(()=>import('./morse/ToolPage')),
 'password-generator':lazy(()=>import('./password-generator/ToolPage')),
 'placeholder-studio':lazy(()=>import('./placeholder-studio/ToolPage')),
 'pdf-lab':lazy(()=>import('./pdf-lab/ToolPage')),
 'anime-layer-splitter':lazy(()=>import('./anime-layer-splitter/ToolPage')),
 'remove-bg-editor':lazy(()=>import('./remove-bg-editor/ToolPage')),
 'remove-bg':lazy(()=>import('./remove-bg/ToolPage')),
 'svg-to-alight-xml':lazy(()=>import('./svg-to-alight-xml/ToolPage')),
 'text-to-pdf':lazy(()=>import('./text-to-pdf/ToolPage')),
 'quote-generator':lazy(()=>import('./quote-generator/ToolPage')),
 'text-to-vector':lazy(()=>import('./text-to-vector/ToolPage')),
 'winrate-calculator':lazy(()=>import('./winrate-calculator/ToolPage')),
 'smart-cutout':lazy(()=>import('./smart-cutout/ToolPage')),
 'avatar-studio':lazy(()=>import('./avatar-studio/ToolPage')),
 'motion-2d':lazy(()=>import('./motion-2d/ToolPage')),
 'bmkg':lazy(()=>import('./bmkg/ToolPage')),
} satisfies Record<ToolId,React.LazyExoticComponent<React.ComponentType>>;
