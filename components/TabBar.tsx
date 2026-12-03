'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export default function TabBar() {
  const path = usePathname();
  const items = [
    { href: '/home', zh: '聖誕樹', en: 'Tree' },
    { href: '/card', zh: '小卡', en: 'Card' },
    { href: '/live', zh: '現場', en: 'Live' },
  ];
  return (
    <div className="tabs"><nav>
      {items.map(i => (
        <Link key={i.href} href={i.href} aria-current={path === i.href ? 'page' : undefined}>
          <b>{i.en}</b>
        </Link>
      ))}
    </nav></div>
  );
}
