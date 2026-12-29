import {useEffect} from 'react';

const routes = ['', 'all-tools', 'menu'] as const;
type Page = typeof routes[number];
type Drag = { id:number; x:number; y:number; dx:number; horizontal:boolean };

/** Navigation gesture is isolated to launcher surfaces; vertical scroll and editor canvases stay native. */
export function useLauncherSwipe(path:string,navigate:(page:Page)=>void) {
  useEffect(()=>{
    const index=routes.findIndex(page=>page===path);
    if(index<0)return;
    const candidate=document.querySelector<HTMLElement>('.launcher-shell,.launcher-me');
    if(!candidate)return;
    const surface=candidate;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    let drag:Drag|undefined;
    let blockedClick:{x:number;y:number;until:number}|undefined;
    const reset=()=>{
      surface.removeAttribute('data-lunar-dragging');
      surface.style.removeProperty('--lunar-drag-x');
      if(drag&&surface.hasPointerCapture(drag.id))surface.releasePointerCapture(drag.id);
      drag=undefined;
    };
    function down(event:PointerEvent){
      if(event.pointerType!=='touch'||!event.isPrimary||event.clientX<18||event.clientX>innerWidth-18)return;
      const target=event.target;
      if(!(target instanceof Element)||target.closest('input,textarea,select,[contenteditable],canvas,video,a[href],[data-no-swipe]'))return;
      drag={id:event.pointerId,x:event.clientX,y:event.clientY,dx:0,horizontal:false};
    }
    function move(event:PointerEvent){
      if(!drag||drag.id!==event.pointerId)return;
      const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
      if(!drag.horizontal){
        if(Math.abs(dy)>14&&Math.abs(dy)>=Math.abs(dx)){reset();return;}
        if(Math.abs(dx)<14||Math.abs(dx)<Math.abs(dy)*1.35)return;
        drag.horizontal=true;
        surface.setPointerCapture(event.pointerId);
      }
      drag.dx=dx;
      if(!reduced.matches){
        surface.setAttribute('data-lunar-dragging','');
        const hasNext=!!(dx<0?routes[index+1]:index>0);
        surface.style.setProperty('--lunar-drag-x',Math.max(-76,Math.min(76,dx*(hasNext ? .28 : .12)))+'px');
      }
      if(event.cancelable)event.preventDefault();
    }
    function up(event:PointerEvent){
      if(!drag||drag.id!==event.pointerId)return;
      const {dx,horizontal}=drag;
      if(horizontal)blockedClick={x:event.clientX,y:event.clientY,until:performance.now()+280};
      reset();
      if(horizontal&&Math.abs(dx)>=56){
        const next=routes[index+(dx<0?1:-1)];
        if(next!==undefined)navigate(next);
      }
    }
    function cancel(event:PointerEvent){if(drag?.id===event.pointerId)reset()}
    function click(event:MouseEvent){
      if(!blockedClick||performance.now()>blockedClick.until)return;
      if(Math.hypot(event.clientX-blockedClick.x,event.clientY-blockedClick.y)>42)return;
      blockedClick=undefined;
      event.preventDefault();event.stopPropagation();
    }
    surface.addEventListener('pointerdown',down,{passive:true});
    surface.addEventListener('pointermove',move,{passive:false});
    surface.addEventListener('pointerup',up);
    surface.addEventListener('pointercancel',cancel);
    surface.addEventListener('click',click,true);
    return()=>{
      reset();
      surface.removeEventListener('pointerdown',down);
      surface.removeEventListener('pointermove',move);
      surface.removeEventListener('pointerup',up);
      surface.removeEventListener('pointercancel',cancel);
      surface.removeEventListener('click',click,true);
    };
  },[path,navigate]);
}
