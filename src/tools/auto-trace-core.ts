  var MAX_FILE_BYTES=12*1024*1024;
  var ACCEPTED_TYPES=new Set(["image/png","image/jpeg","image/webp"]);
  var COLOR_MAX_SIDE=1600;
  var COLOR_MAX_PIXELS=2200000;
  var COLOR_RETRY_MAX_SIDE=960;
  var COLOR_RETRY_MAX_PIXELS=650000;
  var COLOR_MAX_BLOB_BYTES=2050*1024;

  var ALLOWED_TAGS=new Set(["svg","g","path","rect","circle","ellipse","polygon","polyline","line","defs","clipPath","mask","linearGradient","radialGradient","stop","title","desc","style","use","symbol","pattern","filter","feGaussianBlur","feOffset","feBlend","feColorMatrix","feComponentTransfer","feFuncR","feFuncG","feFuncB","feFuncA","feComposite","feFlood","feMerge","feMergeNode","feMorphology","feDropShadow"]);
  var BLOCKED_TAGS=new Set(["script","foreignObject","iframe","object","embed","animate","animateTransform","animateMotion","set","image","a"]);
  var PRESENTATION_ATTRS=["fill","fill-opacity","stroke","stroke-width","stroke-opacity","stroke-linecap","stroke-linejoin","fill-rule","clip-rule","color","visibility","display","stroke-miterlimit","stroke-dasharray","stroke-dashoffset","paint-order","shape-rendering","color-interpolation","color-interpolation-filters"];
  var COMPLEX_STYLE_PROPS=new Set(["opacity","filter","mask","clip-path","mix-blend-mode","isolation","transform"]);

  function parseStyle(value: string | null){
    var out: Record<string,string>={};
    String(value||"").split(";").forEach(function(part){var at=part.indexOf(":");if(at<1)return;var key=part.slice(0,at).trim().toLowerCase();var val=part.slice(at+1).trim();if(key&&val)out[key]=val;});
    return out;
  }
  function styleText(map: Record<string,string>){return Object.keys(map).map(function(key){return key+":"+map[key];}).join(";");}

  var SVG_NS="http://www.w3.org/2000/svg";
  var SVG_STYLE_PROPS=new Set(("fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin stroke-miterlimit stroke-dasharray stroke-dashoffset clip-rule opacity color display visibility transform transform-origin transform-box clip-path mask filter stop-color stop-opacity flood-color flood-opacity lighting-color mix-blend-mode isolation vector-effect paint-order shape-rendering color-interpolation color-interpolation-filters x y cx cy r rx ry d width height").split(" "));
  function safeSvgValue(value: string){
    // CSS escapes/comments can hide external URLs. Reject them instead of
    // letting an SVG fetch arbitrary URLs when reopened outside Nexora.
    if(/\\|\/\*|javascript:|data:|https?:|@|var\s*\(|env\s*\(/i.test(value))return false;
    var urls=value.match(/url\s*\(([^)]+)\)/ig)||[];
    return !urls.some(function(token){return !/^url\s*\(\s*['"]?#[\w:.-]+['"]?\s*\)$/i.test(token);});
  }
  function cleanSvgStyle(style: CSSStyleDeclaration){
    Array.from(style).forEach(function(name){if(/(?:var|env)\s*\(/i.test(style.getPropertyValue(name)))throw new Error("SVG memakai variabel CSS yang belum dapat dipertahankan dengan aman. Hasil tidak diubah atau diganti engine.");if(!SVG_STYLE_PROPS.has(name)||!safeSvgValue(style.getPropertyValue(name)))style.removeProperty(name);});
    return style.cssText;
  }
  function isStyleRule(rule: CSSRule): rule is CSSStyleRule {return rule.type===1;}
  function sanitizeStylesheet(value: string | null){
    // Parse without mounting the stylesheet; @import is never loaded.
    var sheet=new CSSStyleSheet();sheet.replaceSync(String(value||""));
    if(sheet.cssRules.length>2000)throw new Error("SVG memiliki terlalu banyak aturan style untuk perangkat ini.");
    return Array.from(sheet.cssRules).map(function(rule){
      if([4,12].includes(rule.type))throw new Error("SVG memakai aturan CSS bersyarat yang belum didukung. Hasil tidak diubah atau diganti engine.");
      if(!isStyleRule(rule)||/:host|::slotted|::part/i.test(rule.selectorText))return ""; // No imports, font downloads or animations.
      var styles=cleanSvgStyle(rule.style);
      return styles?rule.selectorText+" {"+styles+"}":"";
    }).filter(Boolean).join("\n");
  }
  function sanitizeSvg(source: string){
    source=String(source||"");
    if(!source||source.length>3800000||/<!DOCTYPE|<!ENTITY/i.test(source))throw new Error("SVG hasil trace tidak valid atau terlalu besar.");
    var doc=new DOMParser().parseFromString(source,"image/svg+xml");
    if(doc.querySelector("parsererror")||!doc.documentElement||doc.documentElement.localName!=="svg")throw new Error("SVG hasil trace tidak valid.");
    var elements=Array.from(doc.querySelectorAll("*"));
    if(elements.length>50000)throw new Error("SVG terlalu kompleks untuk preview perangkat ini.");
    elements.forEach(function(el){
      if(!doc.documentElement.contains(el))return;
      if(BLOCKED_TAGS.has(el.localName)){el.remove();return;}
      if(!ALLOWED_TAGS.has(el.localName)||el.namespaceURI!==SVG_NS)throw new Error("SVG memakai elemen yang belum didukung: "+el.localName+". Hasil tidak diganti dengan engine lain.");
      if(el.localName==="style")el.textContent=sanitizeStylesheet(el.textContent);
      Array.from(el.attributes||[]).forEach(function(attribute){
        var name=attribute.localName.toLowerCase();
        var value=String(attribute.value||"").trim();
        if(name.indexOf("on")===0){el.removeAttribute(attribute.name);return;}
        if(name==="style"){var helper=document.createElement("span");helper.setAttribute("style",value);var cleaned=cleanSvgStyle(helper.style);if(cleaned)el.setAttribute("style",cleaned);else el.removeAttribute("style");return;}
        if(name==="base"){el.removeAttribute(attribute.name);return;}
        if(name==="href"){if(!/^#[A-Za-z_][\w:.-]*$/.test(value))el.removeAttribute(attribute.name);return;}
        if(name.indexOf("xmlns")===0)return;
        if(!safeSvgValue(value))el.removeAttribute(attribute.name);
      });
    });
    var svg=doc.documentElement;
    var width=parseFloat(svg.getAttribute("width") || ""),height=parseFloat(svg.getAttribute("height") || "");
    if(!svg.hasAttribute("viewBox")&&Number.isFinite(width)&&width>0&&Number.isFinite(height)&&height>0)svg.setAttribute("viewBox","0 0 "+width+" "+height);
    // Keep provider viewport, path order, transforms and aspect-ratio semantics.
    if(!svg.hasAttribute("preserveAspectRatio"))svg.setAttribute("preserveAspectRatio","xMidYMid meet");
    svg.setAttribute("xmlns",SVG_NS);
    return new XMLSerializer().serializeToString(svg);
  }

  function depth(el: Element){var n=0,current=el;while(current&&current.parentElement){n++;current=current.parentElement;}return n;}
  function protectedContext(group: Element){
    for(var parent=group.parentElement;parent;parent=parent.parentElement){
      if(["defs","clipPath","mask","linearGradient","radialGradient"].includes(parent.localName))return true;
    }
    if(Array.from(group.attributes).some(function(a){return !PRESENTATION_ATTRS.includes(a.name)&&!["transform","opacity","style"].includes(a.name);}))return true;
    if(group.hasAttribute("filter")||group.hasAttribute("mask")||group.hasAttribute("clip-path"))return true;
    var opacity=group.getAttribute("opacity");
    if(opacity!=null&&opacity!==""&&Number(opacity)!==1)return true;
    var styles=parseStyle(group.getAttribute("style"));
    return Object.keys(styles).some(function(key){return !PRESENTATION_ATTRS.includes(key)&&key!=="opacity"||COMPLEX_STYLE_PROPS.has(key)&&!(key==="opacity"&&Number(styles[key])===1);});
  }
  function joinTransforms(parent: string | null,child: string | null){return [String(parent||"").trim(),String(child||"").trim()].filter(Boolean).join(" ");}
  function mergeInherited(group: Element,child: Element){
    var groupStyle=parseStyle(group.getAttribute("style")),childStyle=parseStyle(child.getAttribute("style"));
    PRESENTATION_ATTRS.forEach(function(attr){
      if(Object.prototype.hasOwnProperty.call(groupStyle,attr)){
        if(!Object.prototype.hasOwnProperty.call(childStyle,attr)&&!child.hasAttribute(attr))childStyle[attr]=groupStyle[attr];
      }else if(group.hasAttribute(attr)&&!child.hasAttribute(attr)&&!Object.prototype.hasOwnProperty.call(childStyle,attr)){
        child.setAttribute(attr,group.getAttribute(attr)!);
      }
    });
    if(Object.keys(childStyle).length)child.setAttribute("style",styleText(childStyle));
    else child.removeAttribute("style");
    var transform=joinTransforms(group.getAttribute("transform"),child.getAttribute("transform"));
    if(transform)child.setAttribute("transform",transform);else child.removeAttribute("transform");
  }
  function ungroupSvgString(source: string){
    var doc=new DOMParser().parseFromString(String(source||""),"image/svg+xml");
    if(doc.querySelector("parsererror")||doc.documentElement.localName!=="svg")throw new Error("SVG tidak dapat di-Ungroup.");
    if(doc.querySelector("style")||doc.querySelector("use,symbol"))return {svg:source,flattened:0,skipped:doc.querySelectorAll("g").length};
    var flattened=0,skipped=0;
    var groups=Array.from(doc.querySelectorAll("g")).sort(function(a,b){return depth(b)-depth(a);});
    groups.forEach(function(group){
      if(!group.parentNode)return;
      if(protectedContext(group)){skipped++;return;}
      var parent=group.parentNode;
      while(group.firstChild){
        var child=group.firstChild;
        if(child.nodeType===1)mergeInherited(group,child as Element);
        parent.insertBefore(child,group);
      }
      parent.removeChild(group);flattened++;
    });
    return {svg:new XMLSerializer().serializeToString(doc.documentElement),flattened:flattened,skipped:skipped};
  }

  function canvasBlob(canvas: HTMLCanvasElement,type: string,quality: number,signal?: AbortSignal){return new Promise<Blob>(function(resolve,reject){
    var settled=false,timer: ReturnType<typeof setTimeout> | number=0;
    function finish(error: unknown,blob?: Blob){if(settled)return;settled=true;clearTimeout(timer);if(signal)signal.removeEventListener("abort",abort);error?reject(error):resolve(blob!);}
    function abort(){finish(new DOMException("Aborted","AbortError"));}
    if(signal&&signal.aborted)return abort();
    if(signal)signal.addEventListener("abort",abort,{once:true});
    timer=setTimeout(function(){finish(new Error("Canvas tidak menjawab saat menyiapkan gambar. Coba resolusi lebih kecil."));},12000);
    try{canvas.toBlob(function(blob){blob&&blob.size?finish(null,blob):finish(new Error("Gagal menyiapkan gambar."));},type,quality);}catch(error){finish(error);}
  });}
  function blobBase64(blob: Blob,signal?: AbortSignal){return new Promise<string>(function(resolve,reject){
    var reader=new FileReader(),settled=false,timer: ReturnType<typeof setTimeout> | number=0;
    function finish(error: unknown,value?: string){if(settled)return;settled=true;clearTimeout(timer);if(signal)signal.removeEventListener("abort",abort);reader.onload=null;reader.onerror=null;reader.onabort=null;if(reader.readyState===1)reader.abort();error?reject(error):resolve(value!);}
    function abort(){finish(new DOMException("Aborted","AbortError"));}
    if(signal&&signal.aborted)return abort();if(signal)signal.addEventListener("abort",abort,{once:true});
    reader.onload=function(){finish(null,String(reader.result||"").split(",")[1]||"");};reader.onerror=function(){finish(new Error("Gagal membaca gambar."));};reader.onabort=abort;
    timer=setTimeout(function(){finish(new Error("Browser melewati batas waktu saat membaca gambar."));},12000);
    try{reader.readAsDataURL(blob);}catch(error){finish(error);}
  });}
  // createImageBitmap may reject under Android memory pressure even when the
  // same file is supported by <img>. Revoke temporary URLs on BOTH outcomes.
  function loadHtmlImage(file: Blob){
    return new Promise<HTMLImageElement>(function(resolve,reject){
      var url="",img=new Image(),settled=false;
      function finish(error: unknown){
        if(settled)return;settled=true;img.onload=null;img.onerror=null;
        if(url)URL.revokeObjectURL(url);
        if(error)reject(error);else resolve(img);
      }
      img.onload=function(){
        if(!(img.naturalWidth>0&&img.naturalHeight>0))return finish(new Error("Dimensi gambar tidak valid."));
        finish(null);
      };
      img.onerror=function(){finish(new Error("Browser tidak dapat membaca gambar."));};
      try{url=URL.createObjectURL(file);img.src=url;}catch(error){finish(error);}
    });
  }
  async function loadBitmap(file: Blob){
    if(typeof createImageBitmap==="function"){
      try{
        var bitmap=await createImageBitmap(file);
        if(bitmap&&bitmap.width>0&&bitmap.height>0)return bitmap;
        if(bitmap&&'close' in bitmap)bitmap.close();
      }catch(_){/* Retry with the native image decoder, not a new provider. */}
    }
    try{return await loadHtmlImage(file);}
    catch(error){var decoded=new Error("Gambar gagal dibuka di browser. Coba tutup perekam layar lalu unggah lagi.");throw Object.assign(decoded,{traceCode:"IMAGE_DECODE_FAILED"});}
  }
  function scaledSize(width: number,height: number,maxSide: number,maxPixels: number){
    var scale=Math.min(1,maxSide/Math.max(width,height),Math.sqrt(maxPixels/(width*height)));
    return {width:Math.max(1,Math.floor(width*scale)),height:Math.max(1,Math.floor(height*scale))};
  }
  async function drawProcessed(file: File,maxSide: number,maxPixels: number,signal?: AbortSignal){
    if(signal&&signal.aborted)throw new DOMException("Aborted","AbortError");
    var bitmap=await loadBitmap(file),canvas=null;
    try{
      if(signal&&signal.aborted)throw new DOMException("Aborted","AbortError");
      var width=bitmap.width||('naturalWidth' in bitmap?bitmap.naturalWidth:0),height=bitmap.height||('naturalHeight' in bitmap?bitmap.naturalHeight:0);
      if(!(width>0&&height>0&&Number.isFinite(width*height)))throw new Error("Dimensi gambar tidak valid.");
      var size=scaledSize(width,height,maxSide,maxPixels);
      canvas=document.createElement("canvas");canvas.width=size.width;canvas.height=size.height;
      var context=canvas.getContext("2d",{alpha:true,willReadFrequently:false});
      if(!context||(context.isContextLost&&context.isContextLost()))throw new Error("Memori canvas browser tidak tersedia.");
      context.drawImage(bitmap,0,0,size.width,size.height);
      return {canvas:canvas,width:size.width,height:size.height,originalWidth:width,originalHeight:height};
    }catch(error){
      // Release failed canvas allocations before attempting the smaller retry.
      if(canvas){canvas.width=1;canvas.height=1;}
      throw error;
    }finally{if(bitmap&&'close' in bitmap)bitmap.close();}
  }
  async function preprocessColorAttempt(file: File,maxSide: number,maxPixels: number,signal?: AbortSignal){
    var prepared=null;
    try{
      if(signal&&signal.aborted)throw new DOMException("Aborted","AbortError");
      prepared=await drawProcessed(file,maxSide,maxPixels,signal);
      if(signal&&signal.aborted)throw new DOMException("Aborted","AbortError");
      var transparent=/image\/(?:png|webp)/i.test(file.type)||/\.(?:png|webp)$/i.test(file.name||"");
      var type=transparent?"image/png":"image/jpeg",quality=.88;
      // Restore the original JPEG canvas encoding path. Passing compressed JPEG
      // bytes straight through changed cloud tracing geometry on the real case.
      // Alpha-capable inputs retain their original bytes when no resize is needed.
      var unchanged=transparent&&prepared.width===prepared.originalWidth&&prepared.height===prepared.originalHeight&&file.size<=COLOR_MAX_BLOB_BYTES&&(ACCEPTED_TYPES.has(file.type)||!file.type);
      var blob=unchanged?file:await canvasBlob(prepared.canvas,type,quality,signal),guard=0;
      while(blob.size>COLOR_MAX_BLOB_BYTES&&guard<4){
        if(signal&&signal.aborted)throw new DOMException("Aborted","AbortError");
        guard++;
        var ratio=Math.max(.68,Math.sqrt(COLOR_MAX_BLOB_BYTES/blob.size)*.94);
        var next=document.createElement("canvas");
        next.width=Math.max(1,Math.round(prepared.canvas.width*ratio));
        next.height=Math.max(1,Math.round(prepared.canvas.height*ratio));
        var nextContext=next.getContext("2d",{alpha:true});
        try{if(!nextContext||(nextContext.isContextLost&&nextContext.isContextLost()))throw new Error("Memori canvas browser tidak tersedia.");nextContext.drawImage(prepared.canvas,0,0,next.width,next.height);}catch(error){next.width=1;next.height=1;throw error;}
        prepared.canvas.width=1;prepared.canvas.height=1;
        prepared.canvas=next;prepared.width=next.width;prepared.height=next.height;
        blob=await canvasBlob(next,type,quality,signal);
      }
      if(blob.size>COLOR_MAX_BLOB_BYTES&&transparent)blob=await canvasBlob(prepared.canvas,"image/webp",.88,signal);
      if(blob.size>COLOR_MAX_BLOB_BYTES)throw new Error("Ukuran file masih terlalu besar setelah optimasi.");
      if(signal&&signal.aborted)throw new DOMException("Aborted","AbortError");
      var base64=await blobBase64(blob,signal);
      if(base64.length>2800000)throw new Error("Payload Color Trace terlalu besar.");
      if(signal&&signal.aborted)throw new DOMException("Aborted","AbortError");
      return {base64:base64,blob:blob,width:prepared.width,height:prepared.height,originalWidth:prepared.originalWidth,originalHeight:prepared.originalHeight};
    }finally{
      // Release browser canvas memory BEFORE network/upload or local fallback.
      if(prepared&&prepared.canvas){prepared.canvas.width=1;prepared.canvas.height=1;}
    }
  }
  // Nexora treats ANY thrown object with name="AbortError" as cancellation,
  // not only values inheriting from Error. Keep that behavior across WebViews.
  function isAbortError(error:unknown):boolean{
    return error!==null&&(typeof error==="object"||typeof error==="function")&&
      "name" in error&&error.name==="AbortError";
  }
  async function preprocessColor(file: File,onRetry?: (error: unknown)=>void,signal?: AbortSignal){
    try{return await preprocessColorAttempt(file,COLOR_MAX_SIDE,COLOR_MAX_PIXELS,signal);}
    catch(firstError){
      if(isAbortError(firstError))throw firstError;
      if(signal&&signal.aborted)throw new DOMException("Aborted","AbortError");
      if(onRetry)onRetry(firstError);
    }
    try{return await preprocessColorAttempt(file,COLOR_RETRY_MAX_SIDE,COLOR_RETRY_MAX_PIXELS,signal);}
    catch(secondError){
      if(isAbortError(secondError))throw secondError;
      var error=new Error("Gagal menyiapkan gambar, termasuk pada resolusi ringan. Coba tutup perekam layar atau aplikasi lain, lalu ulangi.");
      throw Object.assign(error,{traceCode:"PREPROCESS_FAILED"});
    }
  }


export {sanitizeSvg,ungroupSvgString,preprocessColor};

// Nexora source metrics. The viewport renders a blob URL, so count explicit paints.
export function analyzeSvg(source:string){
 const doc=new DOMParser().parseFromString(source,'image/svg+xml')
 const colors=new Set<string>()
 for(const el of Array.from(doc.querySelectorAll('*'))){
  const styles=parseStyle(el.getAttribute('style'))
  for(const attr of ['fill','stroke']){
   for(const raw of [el.getAttribute(attr),styles[attr]]){
    const value=raw?.trim().toLowerCase()
    if(value&&value!=='none'&&!value.startsWith('url('))colors.add(value)
   }
  }
 }
 return {paths:doc.querySelectorAll('path,rect,circle,ellipse,polygon,polyline,line').length,
  groups:doc.querySelectorAll('g').length,colors:colors.size,size:new Blob([source]).size}
}
