'use client';
/** 登出：icon（heroicons outline logout）＋中文 */
export default function LogoutLink() {
  return (
    <button style={{ all: 'unset', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4, minHeight: 44, padding: '0 10px', margin: '-11px -10px', WebkitTapHighlightColor: 'transparent', fontSize: 12, lineHeight: '22.2px', letterSpacing: '.6px', color: '#808080', fontWeight: 300 }}
      onClick={async () => { await fetch('/api/auth/logout', { method: 'POST' }); window.location.replace('/'); }}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden><path d="M11.333 5.335L14 8l-2.667 2.668M14 8H4.667M8.667 10.668v.667a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V4.668a2 2 0 0 1 2-2h2.667a2 2 0 0 1 2 2v.667" /></svg>
      登出
    </button>
  );
}
