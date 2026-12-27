// 已在运行的博客也能独立启动像素墙；重新打开博客时不重复占用端口。
export async function startWall() {
  const health = await fetch('http://127.0.0.1:4335/health', {
    signal: AbortSignal.timeout(800), redirect: 'error',
  }).then(res => res.json()).catch(() => null);
  if (health?.wall === true) return;
  const { serveWall } = await import('./server.mjs');
  return serveWall();
}
