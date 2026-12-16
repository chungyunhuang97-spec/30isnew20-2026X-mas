/** 模型網址加上部署版本號：內容不會變，手機可以放心長期快取（伺服器、瀏覽器共用） */
export const MODEL_ROOT = '/models';
const MV = process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA ? `?v=${process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA.slice(0, 8)}` : '';
export const versioned = (u: string) => u.startsWith(MODEL_ROOT) ? u + MV : u;
/** 這套造型要下載的檔案 */
export function lookFiles(l: { hair?: string | null; outfit?: string | null }) {
  const out: string[] = [];
  if (l.hair) out.push(`${MODEL_ROOT}/hair_${l.hair}.glb`);
  if (l.outfit) out.push(`${MODEL_ROOT}/outfit_${l.outfit}.glb`, `${MODEL_ROOT}/outfit_${l.outfit}.skin.bin`);
  return out;
}
