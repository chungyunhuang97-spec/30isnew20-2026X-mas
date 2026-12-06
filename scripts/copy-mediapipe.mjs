// 人臉偵測的 wasm 從 node_modules 複製到 public/mediapipe，由自己網站提供，不依賴外部 CDN
import { cpSync, mkdirSync } from 'node:fs';
const from = 'node_modules/@mediapipe/tasks-vision/wasm', to = 'public/mediapipe';
mkdirSync(to, { recursive: true });
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm', 'vision_wasm_module_internal.js', 'vision_wasm_module_internal.wasm']) cpSync(`${from}/${f}`, `${to}/${f}`);
console.log('mediapipe wasm copied');
