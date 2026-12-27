# HTML → Video

Use a complete local HTML file or paste its source. The tool previews one native Canvas2D, WebGL, or WebGL2 canvas and saves a silent H.264 MP4. In a document with multiple canvases, set `data-export` on the canvas to capture. The selected size sets the iframe viewport and video dimensions. Canvas pixels are fitted against black without stretching. Export supports landscape, portrait, and square up to 921,600 pixels, at 12, 24, 30, or 60 FPS for 1–12 seconds.

The clock replays `requestAnimationFrame`, `setTimeout`, `setInterval`, `performance.now()`, the zero-argument `Date` constructor, and seeded `Math.random()`. Preview and export start from frame zero and replay timers in deadline order before each frame. Inputs are capped at 200,000 bytes and 720 frames. The sandbox allows 256 pending timers and 2,000 timer callbacks per frame. CSS/DOM composition, cross-frame content, remote scripts, external modules, and audio remain outside the supported subset. MP4 needs browser support for WebCodecs AVC.

An opaque-origin iframe runs inline scripts without popup, form, or top-level-navigation permission. CSP restricts resource loading. The preview and encoder consume only the bounded Canvas bitmap through a disposable message port. Browser sandboxing does not provide operating-system isolation. Use HTML from sources you trust.

Lunar ports the clock and native canvas behavior from [Asu HTML Motion Lab](https://github.com/akidwush/Asu-memek-work-bangsat/tree/d7ebeeed21e9c205fb3105ed5adc3af15cd0ee6f/html-video-engine). It shares the Motion 2D WebCodecs encoder and AVC muxer. The manifest registers the tool under Converter with Member access and an inactive default.
