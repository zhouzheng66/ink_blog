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
