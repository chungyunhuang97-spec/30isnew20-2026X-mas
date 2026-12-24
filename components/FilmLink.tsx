'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import type { FilmState } from '@/lib/state';

/** 合唱頁的「看合唱影片」。大合唱交出去才出現；當天開著這頁的人不用重新整理，狀態變了會自己更新 */
export default function FilmLink({ state, watch }: { state: FilmState; watch: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!watch || state === 'ready') return;
    const t = setInterval(async () => {
      if (document.visibilityState !== 'visible') return;
      const j = await fetch('/api/film?brief', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null);
      if (j && j.state !== state) router.refresh();
    }, 10_000);
    return () => clearInterval(t);
  }, [state, watch, router]);
  if (state === 'none') return null;
  return <Link className="btn solid" href="/film">{state === 'ready' ? '看合唱影片' : '合唱影片剪輯中'}</Link>;
}
