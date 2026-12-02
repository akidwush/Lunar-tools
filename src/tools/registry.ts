import {lazy} from 'react';
import type {ToolId} from '../../server/tools/manifest';
export const toolPages = {
 'auto-trace':lazy(async()=>{await import('./auto-trace.css');return import('./AutoTrace')}),
 'image-upscale':lazy(()=>import('./image-upscale/ToolPage')),
 'image-hd-enhancer-v4':lazy(()=>import('./image-hd-enhancer-v4/ToolPage'))
} satisfies Record<ToolId,React.LazyExoticComponent<React.ComponentType>>;
