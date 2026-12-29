import {useRef,type MouseEvent,type PointerEvent} from 'react';

type Touch = {id:number;button:HTMLButtonElement;x:number;y:number;moved:boolean};

/** Activate a deliberate touch release even when a browser suppresses its compatibility click
 * after a swipe. Keep keyboard, mouse and assistive clicks native. No drag activation. */
export function useBottomNavigationTap(){
  const active=useRef<Touch|null>(null);
  const consumed=useRef<{button:HTMLButtonElement;until:number}|null>(null);
  return (activate:()=>void)=>({
    onPointerDown(event:PointerEvent<HTMLButtonElement>){
      consumed.current=null;
      active.current=event.pointerType==='touch'&&event.isPrimary
        ? {id:event.pointerId,button:event.currentTarget,x:event.clientX,y:event.clientY,moved:false}
        : null;
    },
    onPointerMove(event:PointerEvent<HTMLButtonElement>){
      const touch=active.current;
      if(touch?.id===event.pointerId&&Math.hypot(event.clientX-touch.x,event.clientY-touch.y)>12) touch.moved=true;
    },
    onPointerCancel(event:PointerEvent<HTMLButtonElement>){
      if(active.current?.id===event.pointerId){
        consumed.current={button:event.currentTarget,until:performance.now()+500};
        active.current=null;
      }
    },
    onPointerUp(event:PointerEvent<HTMLButtonElement>){
      const touch=active.current;
      if(!touch||touch.id!==event.pointerId||event.pointerType!=='touch') return;
      active.current=null;
      consumed.current={button:touch.button,until:performance.now()+500};
      const hit=document.elementFromPoint(event.clientX,event.clientY);
      if(!touch.moved&&Math.hypot(event.clientX-touch.x,event.clientY-touch.y)<=12&&hit&&touch.button.contains(hit)) activate();
    },
    onClick(event:MouseEvent<HTMLButtonElement>){
      const last=consumed.current;
      // The subsequent compatibility click must not trigger a second activation.
      // detail=0 preserves keyboard/screen-reader activation.
      if(event.detail>0&&last?.button===event.currentTarget&&performance.now()<last.until){
        consumed.current=null;
        return;
      }
      activate();
    },
  });
}
