import { $, request, problem } from './common.js';
import { panel, field, value } from './ai.js';
import { serverPanel } from './server-settings.js';
import { review } from './publish.js';

$('#ai-site').onclick = async () => {
  try {
    const data = await request('siteInfo');
    let original = data.profile;
    const remote = data.remote;
    const run = panel('建站与部署', `
      <label>建站需求<textarea id="brief" rows="2" placeholder="例如，为独立开发者搭建一个极简技术博客"></textarea></label>
      <label>部署方案<select id="destination"><option>本地演示站</option><option>自有 Linux 服务器</option></select></label>
      <p>发送需求、站名、简介、近况和方案类型。AI 建议仅供核对，不会执行命令。也可以直接编辑下方资料。</p>
      <footer><button id="plan-site" class="assist">AI 生成建站与部署方案</button></footer>
      <p class="steps" id="steps" hidden></p>
      <div class="pair">${field('site-name','站名',original.name,80)}${field('author','作者',original.author,60)}</div>
      ${field('bio','站点简介',original.bio,300)}${field('now','作者近况',original.now,180)}
      <footer><button id="save-site" class="primary">保存站点资料</button></footer>
      <button id="server">服务器设置与部署</button>
      <p>保存后检查当前目标的磁盘内容。发布到服务器前，请先在文章列表切换目标，核对域名后点击「发布」。</p>
      <footer><button data-close>关闭</button><button id="site-check">检查当前目标</button></footer>`);
    const profile = () => ({ name: value('site-name'), bio: value('bio'), now: value('now') });
    $('#server').onclick = () => serverPanel(remote);
    $('#plan-site').onclick = () => run('正在规划站点…', () => request('aiGenerate', {
      action: 'site', prompt: value('brief'), profile: profile(), destination: value('destination'),
    }), result => {
      $('#site-name').value = result.name;
      $('#bio').value = result.bio;
      $('#now').value = result.now;
      $('#steps').textContent = result.steps;
      $('#steps').hidden = false;
      $('#steps').scrollIntoView({ block: 'start' });
      return '已填入建议，尚未保存';
    });
    $('#save-site').onclick = () => run('保存中…', () => request('siteSave', {
      fields: { ...profile(), author: value('author') }, original,
    }), next => {
      original = next;
      return '已保存本机站点资料，尚未发布';
    });
    $('#site-check').onclick = () => review(false);
  } catch (e) { problem(e); }
};
