/** 成片的指紋。key 是 filmRender 的 filmKey：[剪法, 字體, 尺寸, ...素材]。tag 有算字體，base 沒有 */
async function hash(s: string) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(h, 0, 8), b => b.toString(16).padStart(2, '0')).join('');
}
export const tagOf = (key: string, look: string) => hash(`${look}|${key}`);
export const baseOf = (key: string, look: string) => hash(`${look}|${key.split('|').filter((_, i) => i !== 1).join('|')}`);
