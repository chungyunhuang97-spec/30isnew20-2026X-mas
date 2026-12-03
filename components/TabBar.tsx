'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export default function TabBar({ guest }: { guest: boolean }) {
  const path = usePathname();
  const items = [
    { href: '/home', zh: '聖誕樹', en: 'Tree' },
    ...(guest ? [] : [{ href: '/card', zh: '小卡', en: 'Card' }]),
    { href: '/record', zh: '合唱', en: 'Sing' },
  ];
  return (
    <div className="tabs"><nav>
      {items.map(i => (
        <Link key={i.href} href={i.href} aria-current={path === i.href ? 'page' : undefined}>
          <b>{i.en}</b><span>{i.zh}</span>
        </Link>
      ))}
    </nav></div>
  );
}
