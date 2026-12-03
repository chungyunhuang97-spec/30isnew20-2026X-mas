export default function Loading() {
  return (
    <main className="wrap" style={{ paddingTop: 22 }} aria-busy="true">
      <div className="row"><span className="cap">Loading</span></div>
      <div style={{ height: 'min(46dvh,420px)' }} />
      <div className="skel" style={{ width: '50%', height: 30 }} />
      <div className="skel" style={{ width: '85%', marginTop: 16 }} />
      <div className="skel" style={{ width: '70%', marginTop: 10 }} />
    </main>
  );
}
