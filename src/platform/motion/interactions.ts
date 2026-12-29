/** Visual feedback only. No event cancellation, no changes to input or tool logic. */
export function installInteractionMotion() {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const pressTargets = new Map<number, HTMLElement>();
  const clickTimers = new WeakMap<HTMLElement,number>();
  const inputTimers = new WeakMap<HTMLElement,number>();
  const target = (event: Event) => event.target instanceof Element ? event.target : null;
  function actionable(event: Event) {
    const node = target(event)?.closest<HTMLElement>('button, a[href], [role="button"], summary, input[type="checkbox"], input[type="radio"]');
    return node && !node.matches(':disabled,[aria-disabled="true"]') && !node.closest('canvas,[data-no-interaction-motion]') ? node : null;
  }
  function clearPress(event: PointerEvent) {
    pressTargets.get(event.pointerId)?.removeAttribute('data-lunar-pressed');
    pressTargets.delete(event.pointerId);
  }
  document.addEventListener('pointerdown', event => {
    if (reduce.matches || event.button !== 0) return;
    const node = actionable(event);
    if (!node) return;
    clearPress(event);
    node.setAttribute('data-lunar-pressed','');
    pressTargets.set(event.pointerId,node);
  }, {passive:true,capture:true});
  document.addEventListener('pointerup',clearPress,{passive:true,capture:true});
  document.addEventListener('pointercancel',clearPress,{passive:true,capture:true});
  window.addEventListener('blur',()=>{
    for(const node of pressTargets.values())node.removeAttribute('data-lunar-pressed');
    pressTargets.clear();
  });
  document.addEventListener('click',event=>{
    if(reduce.matches||event.defaultPrevented)return;
    const node=actionable(event);
    if(!node)return;
    window.clearTimeout(clickTimers.get(node));
    node.setAttribute('data-lunar-clicked','');
    clickTimers.set(node,window.setTimeout(()=>node.removeAttribute('data-lunar-clicked'),280));
  });
  document.addEventListener('input',event=>{
    if(reduce.matches)return;
    const node=target(event);
    if(!(node instanceof HTMLInputElement||node instanceof HTMLTextAreaElement||node instanceof HTMLSelectElement))return;
    if(node instanceof HTMLInputElement && ['file','hidden','checkbox','radio','button','submit'].includes(node.type))return;
    if(node.closest('[data-no-interaction-motion]'))return;
    window.clearTimeout(inputTimers.get(node));
    node.setAttribute('data-lunar-editing','');
    inputTimers.set(node,window.setTimeout(()=>node.removeAttribute('data-lunar-editing'),300));
  },{passive:true});
}
