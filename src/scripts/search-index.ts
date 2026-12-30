export type SearchPost = {
  title: string;
  slug: string;
  summary: string;
  category?: string;
  tags: string[];
  date: string;
};

async function fetchIndex(): Promise<SearchPost[]> {
  const response = await fetch('/search-index.txt', { cache: 'no-store', signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw Error('无法读取文章列表');
  const posts = await response.json();
  if (!Array.isArray(posts)) throw Error('文章列表格式不正确');
  return posts;
}

// 搜索、随机阅读、收藏共用同一次请求。失败后允许重新打开重试。
let current: Promise<SearchPost[]> | undefined;
export function searchIndex() {
  if (!current) {
    const request = current = fetchIndex();
    request.catch(() => { if (current === request) current = undefined; });
  }
  return current;
}
window.addEventListener('pageshow', event => {
  if (event.persisted) current = undefined;
});
