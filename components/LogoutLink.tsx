'use client';
/** 登出：icon（heroicons outline logout）＋中文 */
export default function LogoutLink() {
  return (
    <button style={{ all: 'unset', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, lineHeight: '22.2px', letterSpacing: '.6px', color: '#808080' }}
      onClick={async () => { await fetch('/api/auth/logout', { method: 'POST' }); window.location.replace('/'); }}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" /></svg>
      登出
    </button>
  );
}
