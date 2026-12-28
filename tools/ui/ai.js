import { $, dialog, modal, request, escape, problem } from './common.js';
import { setupUsage } from './ai-usage.js';

export const field = (id, label, value = '', max = 160) =>
  `<label>${label}<input id="${id}" value="${escape(value)}" maxlength="${max}" autocomplete="off"></label>`;
export const value = id => $('#' + id).value.trim();

export function panel(title, html) {
  modal(title, '<section class="ai">' + html + '<p role="status" class="notice"></p></section>');
  const root = $('.ai');
  const notice = root.querySelector('.notice');
  // 已关闭或被替换的对话框不接收延迟返回的结果。
  return async (message, work, apply) => {
    const buttons = [...root.querySelectorAll('button, input, select, textarea')];
    buttons.forEach(b => b.disabled = true);
    notice.classList.remove('error');
    notice.textContent = message;
    notice.scrollIntoView({ block: 'nearest' });
    try {
      const result = await work();
      if (root.isConnected && dialog.open) notice.textContent = apply(result) || '';
    } catch (e) {
      notice.classList.add('error');
      notice.textContent = e.message;
    } finally {
      buttons.forEach(b => b.disabled = false);
    }
  };
}

$('#ai-settings').onclick = async () => {
  try {
    const config = await request('aiSettings');
    const run = panel('AI 设置', `
      <div class="ai-views" role="group" aria-label="AI 设置页面">
        <button id="ai-model-tab" aria-controls="ai-connection" aria-pressed="true">模型设置</button>
        <button id="ai-usage-tab" aria-controls="ai-usage" aria-pressed="false">Token 统计</button>
      </div>
      <section id="ai-usage" hidden></section>
      <section id="ai-connection">
      <p>使用 OpenAI 兼容接口。生成和测试会向指定服务发送请求，可能产生费用。</p>
      ${field('base','接口地址（含 /v1）', config.base, 500)}
      <label>API 密钥<input type="password" autocomplete="off" id="key" placeholder="${config.hasKey ? '已保存，留空保留' : '本机免密服务可留空'}"></label>
      <div class="pair">${field('text-model','文本模型',config.text)}${field('image-model','图片模型',config.image)}</div>
      <label class="inline-option">
        <input type="checkbox" id="inline-enabled" ${config.inlineEnabled ? 'checked' : ''}>
        <span>行内自动补全<small>新增 12 字后在标点或换行处停笔 2.5 秒，或新增 24 字后停笔 4 秒才请求。仅发送标题和附近正文，每次至少间隔 20 秒，可能计费。Tab 采纳，Esc 暂停一分钟。</small></span>
      </label>
      <p>密钥仅保存在当前用户的本机配置中。变更地址需重填密钥。图片接口需支持 1536 × 1024 和 b64_json。</p>
      <footer><button id="forget" class="quiet danger">清除密钥</button><button id="test-model">测试已保存的文本模型</button><button id="configure" class="primary">保存设置</button></footer>
      </section>`);
    setupUsage();
    const inline = $('#inline-enabled');
    $('#base').oninput = () => { inline.checked = false; };
    const save = clear => run('正在保存…', () => request('aiConfigure', {
      base: value('base'), key: clear ? '' : value('key'), clear,
      text: value('text-model'), image: value('image-model'),
      inlineEnabled: !clear && inline.checked,
    }), result => {
      inline.checked = result.inlineEnabled === true;
      window.dispatchEvent(new CustomEvent('inkaisettings', { detail: result }));
      $('#key').value = '';
      $('#key').placeholder = result.hasKey ? '已保存，留空保留' : '本机免密服务可留空';
      return result.hasKey ? '已保存设置和密钥' : '设置已保存，当前无密钥';
    });
    $('#configure').onclick = () => save(false);
    $('#forget').onclick = () => save(true);
    $('#test-model').onclick = () => run('正在连接…', () => request('aiGenerate', { action: 'test' }), () => '文本模型连接成功');
  } catch (e) { problem(e); }
};
