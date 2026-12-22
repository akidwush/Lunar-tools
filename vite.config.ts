import {defineConfig} from 'vite';
import {fileURLToPath} from 'node:url';
import tailwindcss from '@tailwindcss/vite';
export default defineConfig({
  plugins: [tailwindcss()],
  resolve: {
    // ONNX Runtime's package exports omit the matching WASM and loader files.
    alias: {
      'onnxruntime-web/dist': fileURLToPath(new URL('./node_modules/onnxruntime-web/dist', import.meta.url)),
    },
  },
  optimizeDeps: {
    include: ['react/jsx-dev-runtime', 'pdf-lib', '@xmldom/xmldom', 'color-string', 'svgpath', 'onnxruntime-web/wasm'],
  },
});
