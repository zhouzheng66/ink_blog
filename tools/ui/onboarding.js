import { $, dialog, modal, request, toast } from './common.js';
import { openProfile } from './profile.js';

let workspace, pending, timer;
let saving = Promise.resolve();
const refresh = () => window.dispatchEvent(new Event('inkrefresh'));

// 进度和公开资料分开保存。关闭向导时补写最后一次输入，返回时可立即继续。
function flush() {
  clearTimeout(timer);
  if (!pending) return;
  const { draft, error } = pending;
  pending = undefined;
  saving = saving.then(() => request('setupProgress', draft)).catch(e => {
    const message = '建站进度未能保存。' + e.message;
    if (dialog.open && error.isConnected) error.textContent = message;
    else toast(message);
  });
}
window.addEventListener('pagehide', flush);
dialog.addEventListener('close', flush);

function settings() {
  if (workspace?.kind !== 'new') return openProfile();
  return openProfile({
    draft: pending?.draft ?? workspace.draft,
    remember(draft, error) {
      workspace.draft = draft;
      pending = { draft, error };
      $('#setup-new').textContent = '继续设置';
      clearTimeout(timer);
      timer = setTimeout(flush, 200);
    },
    complete() {
      clearTimeout(timer);
      pending = undefined;
      workspace = { kind: 'existing' };
      refresh();
    },
  });
}

function inspectBackup() {
  modal('导入已有博客', `
    <p>选择 Ink Blog 备份中的 manifest.json，先检查清单格式与文件范围。当前版本仅支持检查清单，尚不能恢复文章或图片。</p>
    <label class="backup-file">选择备份清单
      <input id="backup-file" type="file" accept=".json,application/json">
    </label>
    <p id="backup-result" role="status"></p>
    <footer><button data-close>返回</button></footer>`);
  const result = $('#backup-result');
  $('#backup-file').onchange = async ({ target }) => {
    const file = target.files[0];
    if (!file) return;
    try {
      target.disabled = true;
      result.textContent = '正在检查清单…';
      if (file.size > 16 * 1024 * 1024) throw Error('清单过大，请确认选择的是 manifest.json。');
      const manifest = JSON.parse(await file.text());
      const { count, posts } = await request('inspectBackup', { manifest });
      result.textContent = `清单格式有效，列出 ${count} 个文件、${posts} 篇文章。尚未校验文件内容，本机博客未改动。`;
    } catch (error) {
      result.textContent = error instanceof SyntaxError ? '无法读取 JSON，请选择有效的备份清单。' : error.message;
    } finally {
      target.disabled = false;
      target.value = '';
    }
  };
}

$('#setup-demo').onclick = () => {
  modal('示例博客 · 只读', `
    <iframe id="demo-site" title="示例博客" sandbox="allow-same-origin" src="/demo/"></iframe>
    <footer><small>示例文章不会加入你的博客，也不会发布。</small><button data-close>退出示例</button></footer>`);
};
$('#profile-settings').onclick = $('#setup-new').onclick = $('#continue-setup').onclick = settings;
$('#setup-write').onclick = $('#first-write').onclick = () => $('#new').click();
$('#setup-import').onclick = $('#first-import').onclick = inspectBackup;

export function showWorkspace(data) {
  workspace = data.workspace;
  const empty = !data.posts.length;
  const fresh = workspace?.kind === 'new';
  $('#shelf').toggleAttribute('data-empty', !!workspace && empty);
  $('#welcome').hidden = !(fresh && empty);
  $('#setup-new').textContent = workspace?.draft || pending ? '继续设置' : '创建我的博客';
  $('#finish-setup').hidden = !fresh || empty;
  $('#empty-actions').hidden = !empty || fresh;
  if (workspace && empty) $('#shelf-message').textContent = '还没有文章。写一篇草稿，在本机看看效果吧。';
  const notice = $('#migration-notice');
  notice.hidden = workspace?.kind !== 'interrupted';
  if (!notice.hidden) {
    const phases = { prepared: '清单准备', verified: '文件校验', switching: '切换项目' };
    const { phase, count } = workspace.migration;
    notice.textContent = `上次迁移在「${phases[phase]}」阶段中断，涉及 ${count} 个文件。请先核对原目录和副本。`;
  }
}
