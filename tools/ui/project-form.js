import { $, dialog, modal } from './common.js';

export function editProject(projects, index, save, back) {
  const original = projects[index];
  const first = !projects.slice(0, index).some(project => !project.hidden);
  modal(original ? '编辑作品' : '添加作品', `
    <form id="project-form">
      <fieldset>
        <div class="profile-fields">
          <label>作品名称<small id="project-name-length" aria-hidden="true"></small>
            <input id="project-name" required maxlength="80" placeholder="给作品起个名字">
          </label>
          <label>作品简介<small id="project-description-length" aria-hidden="true"></small>
            <textarea id="project-description" required maxlength="300" rows="4" placeholder="介绍作品的用途或亮点"></textarea>
          </label>
          <label>作品链接（可选）
            <input id="project-href" inputmode="url" autocapitalize="none" spellcheck="false" maxlength="2048"
              aria-describedby="project-link-hint" placeholder="https://example.com 或 /posts/my-project/">
          </label>
        </div>
        <small id="project-link-hint">${first ? '留空时，首页首件作品优先打开公开的开发手记，没有手记则打开关于页。' : '留空时，首页的作品卡片会打开关于页。'}</small>
        <label class="project-visibility">
          <input type="checkbox" id="project-visible" role="switch">
          <span>在博客中展示<small id="project-state"></small></span>
        </label>
      </fieldset>
      <p class="project-error" role="alert"></p>
      <footer id="project-controls">
        ${original ? '<button type="button" class="danger quiet" id="project-delete">删除作品</button>' : ''}
        <button type="button" id="project-cancel">取消</button>
        <button type="submit" id="project-save" class="primary">保存作品</button>
      </footer>
      <footer id="project-confirm" hidden>
        <p role="alert"></p>
        <button type="button" id="project-keep">继续编辑</button>
        <button type="button" id="project-accept" class="danger"></button>
      </footer>
    </form>`);

  const form = $('#project-form');
  const name = $('#project-name');
  const description = $('#project-description');
  const href = $('#project-href');
  const visible = $('#project-visible');
  const confirm = $('#project-confirm');
  const controls = $('#project-controls');
  const fields = form.querySelector('fieldset');
  name.value = original?.name ?? '';
  description.value = original?.description ?? '';
  href.value = original?.href ?? '';
  visible.checked = !original?.hidden;

  function update() {
    const changed = name.value !== (original?.name ?? '') || description.value !== (original?.description ?? '') ||
      href.value !== (original?.href ?? '') || visible.checked !== !original?.hidden;
    form.toggleAttribute('data-dirty', changed);
    name.setCustomValidity(name.value.trim() ? '' : '请填写作品名称');
    description.setCustomValidity(description.value.trim() ? '' : '请填写作品简介');
    $('#project-name-length').textContent = name.value.length + ' / ' + name.maxLength;
    $('#project-description-length').textContent = description.value.length + ' / ' + description.maxLength;
    $('#project-state').textContent = visible.checked ? '随下次整站发布公开。' : '仅保留在作品列表，下次发布后从博客隐藏。';
    $('.project-error').textContent = '';
  }
  form.oninput = update;
  update();
  if (matchMedia('(pointer: fine)').matches) name.focus();

  // 在同一张表单内确认，返回编辑时保留全部输入。
  function ask(message, label, accept) {
    fields.disabled = true;
    controls.hidden = true;
    confirm.hidden = false;
    confirm.querySelector('p').textContent = message;
    $('#project-accept').textContent = label;
    $('#project-accept').onclick = accept;
    $('#project-keep').focus();
  }

  function resume() {
    fields.disabled = false;
    confirm.hidden = true;
    controls.hidden = false;
    $('#project-save').focus();
  }
  $('#project-keep').onclick = resume;
  if (original) {
    $('#project-delete').onclick = () => ask(
      '确定删除「' + original.name + '」？本机删除后无法撤销。', '确认删除',
      () => save(projects.filter((_, i) => i !== index), '作品已删除。', Math.min(index, projects.length - 2)),
    );
  }
  function cancel() {
    if (form.inert) return;
    if (!confirm.hidden) return resume();
    if (form.hasAttribute('data-dirty')) ask('作品还有未保存的修改，确定放弃吗？', '放弃修改', back);
    else back();
  }
  dialog.oncancel = event => {
    event.preventDefault();
    cancel();
  };
  $('#project-cancel').onclick = dialog.querySelector('header button').onclick = cancel;
  form.onkeydown = event => {
    if (!event.isComposing && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      if (confirm.hidden) form.requestSubmit();
    }
  };
  form.onsubmit = event => {
    event.preventDefault();
    if (form.inert || !confirm.hidden) return;
    const next = projects.slice();
    const project = { ...original, name: name.value.trim(), description: description.value.trim() };
    if (href.value.trim()) project.href = href.value.trim();
    else delete project.href;
    if (!visible.checked) project.hidden = true;
    else delete project.hidden;
    next[index] = project;
    save(next, '作品已保存。', index);
  };
}
