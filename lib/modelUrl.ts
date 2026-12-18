/**
 * 模型網址加上模型版本號，手機可以放心長期快取。
 * 版本號只在 public/models 裡的檔案真的換過時才改（不要用部署版本：每次上線都會讓所有人重新下載十幾 MB）。
 */
export const MODEL_ROOT = '/models';
export const MODEL_VERSION = '20261217';
const MV = `?v=${MODEL_VERSION}`;
export const versioned = (u: string) => u.startsWith(MODEL_ROOT) ? u + MV : u;
/** 這套造型要下載的檔案 */
export function lookFiles(l: { hair?: string | null; outfit?: string | null }) {
  const out: string[] = [];
  if (l.hair) out.push(`${MODEL_ROOT}/hair_${l.hair}.glb`);
  if (l.outfit) out.push(`${MODEL_ROOT}/outfit_${l.outfit}.glb`, `${MODEL_ROOT}/outfit_${l.outfit}.skin.bin`);
  return out;
}
