import { $, dialog, escape, icon, modal, problem, request } from './common.js';
import { localURL } from './local-url.js';
import { editProject } from './project-form.js';

export function projectState() {
  if (!dialog.open) return;
  const panel = $('#project-form') || $('#project-manager');
  if (panel?.inert) return 'busy';
  if (panel?.hasAttribute('data-dirty')) return 'dirty';
}

function row(project, index, count, visible) {
  const name = escape(project.name);
  const location = project.hidden ? '已隐藏' : visible <= 3 ? '首页和关于页' : '仅首页';
  const move = (action, label, disabled) => `
    <button class="quiet" data-action="${action}" title="${label}" aria-label="${label} ${name}" ${disabled ? 'disabled' : ''}>
      ${icon('chevron')}
    </button>`;
  return `<li data-index="${index}">
    <span class="project-number" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span>
    <div class="project-summary">
      <div><strong>${name}</strong><span class="badge ${project.hidden ? '' : 'visible'}">${location}</span></div>
      <p>${escape(project.description)}</p>
      ${project.href ? `<small>${icon('link')}<span>${escape(project.href)}</span></small>` : ''}
    </div>
    <div class="project-actions">
      ${move('up', '上移', index === 0)}
      ${move('down', '下移', index === count - 1)}
      <button data-action="edit" aria-label="编辑 ${name}">${icon('edit')}编辑</button>
    </div>
  </li>`;
}

function showProjects({ projects, revision }, message = '', focusIndex, action = 'edit') {
  let visible = 0;
  const rows = projects.map((item, index) => {
    if (!item.hidden) visible++;
    return row(item, index, projects.length, visible);
  });
  modal('我的作品', `
    <section id="project-manager">
      <div class="project-toolbar">
        <p>首页按顺序展示作品，关于页展示前 3 件可见作品。</p>
        <button class="primary" id="project-add">${icon('plus')}添加作品</button>
      </div>
      ${rows.length ? `<ol id="project-list" aria-label="作品顺序">${rows.join('')}</ol>` : `
        <div class="project-empty">
          ${icon('portfolio')}
          <strong>还没有作品</strong>
          <p>添加一个项目，介绍你做了什么。</p>
        </div>`}
      <p class="project-error" role="alert"></p>
      <footer>
        <a class="quiet" href="${localURL(4321, '/#projects')}" target="_blank" rel="noopener">预览首页 ${icon('arrow')}</a>
        <small role="status">${escape(message)}整站发布后，访客可见。</small>
        <button data-close>完成</button>
      </footer>
    </section>`);

  // 仅在服务端确认后替换列表与修订号，失败时保留当前表单和原顺序。
  async function save(next, notice, index, action) {
    const panel = $('#project-form') || $('#project-manager');
    if (panel.inert) return;
    const close = dialog.querySelector('header button');
    const error = $('.project-error');
    error.textContent = '';
    panel.inert = close.disabled = true;
    try {
      const result = await request('projectsSave', { projects: next, revision });
      showProjects(result, notice, index, action);
    } catch (e) {
      panel.inert = close.disabled = false;
      error.textContent = e.message;
      error.scrollIntoView({ block: 'nearest' });
    }
  }

  const edit = index => editProject(projects, index, save, () => showProjects({ projects, revision }, '', index));
  const add = $('#project-add');
  add.onclick = () => edit(projects.length);
  const panel = $('#project-manager');
  dialog.oncancel = event => { if (panel.inert) event.preventDefault(); };
  panel.onclick = event => {
    const button = event.target.closest('[data-action]');
    if (!button || button.disabled || panel.inert) return;
    const index = Number(button.closest('li').dataset.index);
    const action = button.dataset.action;
    if (action === 'edit') return edit(index);
    const target = index + (action === 'up' ? -1 : 1);
    const next = projects.slice();
    [next[index], next[target]] = [next[target], next[index]];
    save(next, '顺序已保存。', target, action);
  };
  const selected = $('#project-list')?.children[focusIndex];
  (selected?.querySelector(`[data-action="${action}"]:enabled`) || selected?.querySelector('[data-action="edit"]') || add).focus();
}

export async function openProjects() {
  const available = () => $('#editor').hidden && !dialog.open;
  if (!available()) return;
  try {
    const data = await request('projectsInfo');
    if (available()) showProjects(data);
  } catch (error) {
    if (available()) problem(error);
  }
}
