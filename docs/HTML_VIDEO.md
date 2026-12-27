# HTML → Video

Use a complete local HTML file or paste its source. Canvas / WebGL mode records a single native Canvas2D, WebGL, or WebGL2 canvas and fits its pixels against black without stretching. Mark the target with `data-export` when the scene contains several canvases. Document mode captures the viewport, including computed DOM/CSS styles, pseudo-elements, inline SVG, and embedded canvas pixels. Both modes export silent H.264 MP4. The size sets the viewport and video dimensions. Landscape, portrait, and square support up to 921,600 pixels at 12, 24, 30, or 60 FPS for 1–12 seconds.

The clock replays `requestAnimationFrame`, `setTimeout`, `setInterval`, `performance.now()`, the zero-argument `Date` constructor, and seeded `Math.random()`. Document mode also seeks CSS animations, CSS transitions, Web Animations, and inline SVG SMIL to the same virtual timestamp. Preview and export start from frame zero. MP4 needs browser support for WebCodecs AVC.

The input limit is 200,000 bytes and 720 frames. The sandbox allows 256 pending timers and 2,000 timer callbacks per frame. Document snapshots allow up to 650 elements and 3 million serialized characters. Use inline markup, styles, and scripts with embedded `data:` media. External scripts and modules, remote resources, nested frames, shadow DOM, and audio are outside the supported subset. CSS image rendering can differ by browser.

An opaque-origin iframe runs inline scripts without popup, form, or top-level-navigation permission. CSP restricts resource loading. Document snapshots are constructed and rasterized inside that iframe. The preview and encoder consume the bounded bitmap through a disposable message port. Browser sandboxing does not provide operating-system isolation. Use HTML from sources you trust.

Lunar ports the virtual clock and computed-style snapshot compositor from [Asu HTML Motion Lab](https://github.com/akidwush/Asu-memek-work-bangsat/tree/d7ebeeed21e9c205fb3105ed5adc3af15cd0ee6f/html-video-engine). It shares the Motion 2D WebCodecs encoder and AVC muxer. The manifest registers the tool under Converter with Member access and an inactive default.
