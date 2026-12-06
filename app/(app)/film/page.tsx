import FilmSave from '@/components/FilmSave';

export const dynamic = 'force-dynamic';

/** 完整合唱影片頁：來賓當晚會被導到 /live，從這裡也能存影片 */
export default function FilmPage() {
  return (
    <main className="wrap" style={{ paddingTop: 28, paddingBottom: 40 }}>
      <FilmSave />
      <p className="faint" style={{ fontSize: 12 }}>完整影片在 12/25 當晚剪好後出現在這裡。</p>
    </main>
  );
}
