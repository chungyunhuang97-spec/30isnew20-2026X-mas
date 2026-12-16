import { rest } from './db';
export type AvatarRow = { id: string; hair: string | null; hairColor: string | null; outfit: string | null; outfitColor: string | null; face: string | null; at: string; name: string };
/** 所有人的小人造型（首頁伺服器端先帶好，/api/avatars 之後輪詢用） */
export async function listAvatars(): Promise<AvatarRow[]> {
  const rows = await rest<{ participant_id: string; hair: string | null; hair_color: string | null; outfit: string | null; outfit_color: string | null; face_style: string | null; updated_at: string; xmas_participants: { name: string } | null }[]>(
    'xmas_avatars?select=participant_id,hair,hair_color,outfit,outfit_color,face_style,updated_at,xmas_participants(name)&order=updated_at.asc');
  return rows.map(r => ({ id: r.participant_id, hair: r.hair, hairColor: r.hair_color, outfit: r.outfit, outfitColor: r.outfit_color, face: r.face_style, at: r.updated_at, name: r.xmas_participants?.name || '' }));
}
