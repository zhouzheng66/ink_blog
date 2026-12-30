import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

export async function studioBrowser(t) {
  const browser = await chromium.launch().catch(error => {
    if (!error.message.includes("Executable doesn't exist")) throw error;
    t.skip('未安装 Playwright Chromium');
  });
  if (browser) t.after(() => browser.close());
  return browser;
}

// 只加载本地界面及测试指定的接口，不连接运行中的创作台或远程服务器。
export async function studioPage(t, browser, handle) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  t.after(() => page.close());
  page.setDefaultTimeout(5000);
  await page.route('**/*', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/api/')) {
      const response = await handle(path.slice(5), request.postDataJSON());
      return route.fulfill(response ?? { status: 404 });
    }
    if (path !== '/' && !/^\/[a-z-]+\.(css|js)$/.test(path)) return route.fulfill({ status: 404 });
    const file = new URL('../../tools/ui/' + (path.slice(1) || 'index.html'), import.meta.url);
    return route.fulfill({ path: fileURLToPath(file) });
  });
  await page.goto('http://studio.test/');
  return page;
}
