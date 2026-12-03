'use client';
export default function LogoutLink() {
  return (
    <button className="faint" style={{ all: 'unset', cursor: 'pointer', fontSize: 12, color: 'var(--t3)' }}
      onClick={async () => { await fetch('/api/auth/logout', { method: 'POST' }); window.location.replace('/'); }}>
      登出
    </button>
  );
}
