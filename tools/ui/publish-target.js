import { $ } from './common.js';

let target, revision = 0;
export const currentTarget = () => target;

// 列表只读本机设置。用户主动检查、发布或查询版本后才知道线上状态。
export function configureRemote(origin) {
  revision++;
  const changed = target !== origin;
  target = origin;
  $('#configure-server').hidden = !!target;
  $('#release-actions').hidden = !target;
  $('#dest').textContent = target || '尚未配置服务器';
  if (changed || !target) showStatus(target, undefined);
}

export function showStatus(origin, current) {
  if (origin !== target) return;
  $('#empty').hidden = !!current;
  $('#empty').textContent = !target ? '配置后即可发布整站'
    : current === null ? '尚未发布，发布后即可访问首页' : '检查后可预览整站，确认后再发布';
  const reader = $('#reader');
  reader.hidden = !current;
  if (current) reader.href = origin + '/';
  else reader.removeAttribute('href');
}

// 旧列表响应不能覆盖刚刚保存的新地址。
export function prepareTargetRefresh() {
  const ticket = ++revision;
  return data => {
    if (ticket === revision) configureRemote(data.remote);
  };
}
