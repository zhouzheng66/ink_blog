import { $, dialog, request, toast } from './common.js';
import { panel, value } from './ai.js';

const body = $('#body');
function replace(text, start, end) {
  dialog.close();
  body.setRangeText(text, start, end, 'end');
  body.dispatchEvent(new Event('input', { bubbles: true }));
  body.focus();
  toast('已应用，请保存文章');
}

$('#ai-write').onclick = () => {
  const start = body.selectionStart, end = body.selectionEnd;
  const selected = start !== end;
  const run = panel('AI 写作', `
    <label>写作任务<select id="mode">
      <option value="outline">整理提纲</option><option value="draft">撰写初稿</option>
      <option value="continue">续写</option><option value="polish">润色</option><option value="summary">生成摘要</option>
    </select></label>
    <label>写作要求<textarea id="instruction" rows="3" placeholder="例如，面向初学者，结合一次真实的排错过程"></textarea></label>
    <p>将发送标题、${selected ? '所选文字' : '当前正文'}和要求给已配置的模型。请核对生成内容后再应用。</p>
    <footer><button id="compose" class="primary">生成内容</button></footer>
    <div class="panel" id="writing-result" hidden>
      <label>可编辑的建议<textarea id="suggestion" rows="9"></textarea></label>
      <footer><button id="append">追加到文末</button><button id="adopt" class="primary"></button></footer>
    </div>`);
  const mode = $('#mode');
  if (selected) mode.value = 'polish';
  mode.onchange = () => $('#writing-result').hidden = true;
  $('#compose').onclick = () => run('正在写作…', () => request('aiGenerate', {
    action: mode.value, prompt: value('instruction'), title: value('title'),
    body: selected ? body.value.slice(start, end) : body.value,
  }), result => {
    const summary = mode.value === 'summary';
    $('#writing-result').hidden = false;
    $('#suggestion').value = result.text;
    $('#append').hidden = summary || !body.value;
    $('#adopt').textContent = summary ? '设为摘要' : selected ? '替换选区' : body.value ? '替换全文' : '插入正文';
    $('#suggestion').scrollIntoView({ block: 'center' });
    $('#adopt').onclick = () => {
      if (!value('suggestion')) return;
      if (!summary) return replace(value('suggestion'), selected ? start : 0, selected ? end : body.value.length);
      $('#summary').value = value('suggestion');
      $('#summary').dispatchEvent(new Event('input', { bubbles: true }));
      dialog.close();
      toast('摘要已更新，请保存文章');
    };
    $('#append').onclick = () => {
      if (value('suggestion')) replace('\n\n' + value('suggestion'), body.value.length, body.value.length);
    };
  });
};

export function setupCover(save) {
  $('#ai-cover').onclick = () => {
    if (!$('#editor').reportValidity()) return;
    let bytes;
    const run = panel('AI 生成封面', `
      <label>画面描述<textarea id="art" rows="3">温暖的手绘插画，纸张纹理，留白，蓝色与明黄色点缀</textarea></label>
      <p>只发送标题、摘要和画面描述。图片将裁成 2:1 横幅。采用时先保存当前稿件，再插入或替换 AI 首图。</p>
      <footer><button id="paint" class="primary">生成封面</button></footer>
      <div id="art-result" class="panel" hidden><img alt="封面预览" id="art-preview">
      <footer><button id="use-cover" class="primary">保存原稿并插入封面</button></footer></div>`);
    $('#paint').onclick = () => run('正在绘制，可能需要几分钟…', () => request('aiGenerate', {
      action: 'cover', title: value('title'), summary: value('summary'), prompt: value('art'),
    }), result => {
      bytes = result.bytes;
      $('#art-preview').src = 'data:image/webp;base64,' + bytes;
      $('#art-result').hidden = false;
      $('#art-result').scrollIntoView({ block: 'nearest' });
    });
    $('#use-cover').onclick = async () => {
      dialog.close();
      const post = await save();
      if (!post) return;
      const upload = panel('插入封面', '<p>正在将图片保存到文章目录。</p>');
      await upload('正在保存图片…', () => request('upload', { slug: post.slug, bytes }), ({ src }) => {
        const old = body.value.match(/^!\[文章封面\]\(\.\/images\/photo-[a-f0-9-]+\.webp\)\s*/);
        replace('![文章封面](' + src + ')\n\n', 0, old?.[0].length || 0);
      });
    };
  };
}
