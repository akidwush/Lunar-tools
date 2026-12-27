# Animasi Teks 2D

Enter text, choose one of ten flat presets, and select one layer per character or word. The square preview shows the final layout. The timeline lists each layer's start and end at 60 FPS. Download the XML and install the supplied Noto Sans font in Alight Motion when needed.

The local port uses Asu's [flat text engine](https://github.com/akidwush/Asu-memek-work-bangsat/blob/d7ebeeed21e9c205fb3105ed5adc3af15cd0ee6f/assets/vendor/nexora/text-2d-engine.js) and ten [numerical presets](https://github.com/akidwush/Asu-memek-work-bangsat/blob/d7ebeeed21e9c205fb3105ed5adc3af15cd0ee6f/assets/vendor/nexora/text-2d-presets.js). It retains centered word and character placement, a staggered timeline, optional hold to the scene end, and native keyframed text, Gaussian Blur, elastic scale and rotation, word-level parent layers, and deterministic entry and exit motion. The port uses Lunar's existing [Noto Sans font and OFL notice](../public/licenses/text-to-vector/Noto-OFL.txt). The original font library, animated thumbnails, the WordPress font library, the graphical curve editor and XML style assets are outside this subset. Browser validation inspects the actual downloaded Alight XML. Import into Alight Motion on a device needs a separate physical test.

The text layers support a single color and thirty Asu palettes, with gradient, mirror, and repeated grouping. Layout, timeline, and exported fills share the same per-layer colors.

The timing controls port Asu’s Linear, Smooth, Fast Start, Slow Start, and seeded Random start curves. The fixed-step default preserves existing Lunar exports. Spread sets the minimum start-time range, and the seed repeats the same pattern.

Load a user-owned TTF or OTF up to 8 MiB for the layout preview and the XML font reference. The exact font bytes can be downloaded with the same sanitized filename that the project references. Custom fonts are held in the browser for the current tool session.

The tool belongs to Converter. Owner registration defaults to Member access and inactive status.
