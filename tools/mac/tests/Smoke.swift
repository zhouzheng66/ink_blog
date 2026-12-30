import AppKit
import WebKit

extension Studio {
    func runSmokeTest() {
        Task { @MainActor in
            let slug = "mac-test-" + UUID().uuidString.lowercased()
            let dir = project.appendingPathComponent("src/content/posts/" + slug)
            @MainActor func cleanup() async {
                // 先让 Astro 注销文章，再删除附件，避免热更新读取已删除的图片。
                preview?.close()
                try? FileManager.default.removeItem(at: dir.appendingPathComponent("index.md"))
                try? await Task.sleep(for: .seconds(2))
                try? FileManager.default.removeItem(at: dir)
            }
            do {
                let result = try await editor.callAsyncJavaScript("""
                const $ = id => document.getElementById(id);
                const wait = async condition => {
                  for(let i=0; i<100; i++) {
                    if(condition()) return;
                    await new Promise(resolve=>setTimeout(resolve,100));
                  }
                  throw Error($('dialog').innerText || 'timeout');
                };
                await wait(()=> $('shelf').hasAttribute('data-ready'));
                const offset = location.port === '14322' ? 10000 : 0;
                const origin = port => 'http://127.0.0.1:' + (port + offset);
                if ($('home').href !== origin(4321) + '/' || $('wall').href !== origin(4335) + '/manage/')
                  throw Error('local navigation');
                const realFetch = window.fetch;
                window.fetch = async (url, options) => {
                  if (url === '/api/siteInfo') return Response.json({ remote: null });
                  if (url !== '/api/aiGenerate') return realFetch(url, options);
                  const { action } = JSON.parse(options.body);
                  const bytes = document.createElement('canvas').toDataURL().split(',')[1];
                  return Response.json({ bytes, text: action === 'summary' ? '测试摘要' : '改写结果' });
                };
                $('ai-settings').click();
                await wait(()=> $('text-model'));
                $('dialog').close();
                $('profile-settings').click();
                await wait(()=> $('profile-now'));
                $('dialog').close();
                $('server-settings').click();
                await wait(()=> $('host') instanceof HTMLInputElement);
                $('dialog').close();
                inkCommand('new');
                $('slug').value = slug;
                $('title').value = '客户端临时草稿';
                $('body').value = '测试中文 Markdown';
                $('body').dispatchEvent(new Event('input',{bubbles:true}));
                if (inkState() !== 'dirty') throw Error('dirty');
                await inkCommand('save');
                if (inkState() !== 'clean') throw Error($('dialog').innerText);
                inkCommand('back');
                const row = () => document.querySelector('[data-edit="'+slug+'"]');
                await wait(row);
                row().click();
                await wait(()=>!$('editor').hidden);
                if ($('body').value.trim() !== '测试中文 Markdown') throw Error('read');
                const key = (key, metaKey=false) => document.activeElement.dispatchEvent(
                  new KeyboardEvent('keydown', {key, metaKey, bubbles:true, cancelable:true}));
                $('body').focus();
                $('body').setSelectionRange(0,4);
                key('j',true);
                $('writing-prompt').value = '润色';
                key('Enter');
                await wait(()=> $('writing-ghost').textContent === '改写结果');
                if (inkState() !== 'clean') throw Error('preview changed article');
                key('Tab');
                if ($('body').value.trim() !== '改写结果 Markdown') throw Error('replacement');
                key('Escape');
                if ($('body').value.trim() !== '测试中文 Markdown') throw Error('restore selection');
                key('j',true);
                $('writing-prompt').value = '/摘要';
                key('Enter');
                await wait(()=> $('writing-summary').textContent === '测试摘要');
                key('Tab');
                if ($('summary').value !== '测试摘要') throw Error('summary');
                // 只在编辑区验证替换，避免在 Astro 的常驻资源清单注册临时封面。
                await inkCommand('save');
                const originalBody = $('body').value;
                $('body').value = '![文章封面](./images/photo-12345678-a.webp)' + String.fromCharCode(10,10) + originalBody;
                {
                  const before = $('body').value;
                  $('ai-cover').click();
                  $('paint').click();
                  await wait(()=> !$('art-result').hidden);
                  $('use-cover').click();
                  await wait(()=> $('body').value !== before);
                }
                if ($('body').value.split('![文章封面]').length !== 2) throw Error('cover');
                $('body').value = originalBody;
                $('body').dispatchEvent(new Event('input',{bubbles:true}));
                window.fetch = realFetch;
                inkCommand('preview');
                return 'saved';
                """, arguments: ["slug":slug], in: nil, contentWorld: .page)
                print(result ?? "nil")
                for _ in 0..<120 {
                    try await Task.sleep(for: .milliseconds(150))
                    if let view = preview?.contentView as? WKWebView,
                       view.url?.path.contains(slug) == true, !view.isLoading,
                       let body = try await view.evaluateJavaScript("document.body.innerText") as? String,
                       body.contains("测试中文 Markdown") {
                        await cleanup()
                        // 删除临时封面会重启预览服务。等待首页真正恢复，避免读到缓存。
                        let home = URLRequest(url: URL(string: "http://127.0.0.1:\(Installation.blog)/")!,
                                              cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 3)
                        try await Task.sleep(for: .seconds(1))
                        for _ in 0..<30 {
                            if let (html, response) = try? await URLSession.shared.data(for: home),
                               (response as? HTTPURLResponse)?.statusCode == 200,
                               !String(decoding: html, as: UTF8.self).contains(slug) {
                                print("PASS: save, reopen, preview")
                                exit(0)
                            }
                            try await Task.sleep(for: .milliseconds(300))
                        }
                        print("首页验证失败")
                        exit(1)
                    }
                }
                print("Preview failed", preview?.title ?? "-", try await editor.evaluateJavaScript("document.querySelector('dialog').innerText") ?? "-")
            } catch { print(error, (error as NSError).userInfo) }
            await cleanup()
            exit(1)
        }
    }
}
