import { setupCover } from './ai-editor.js';
import { setupWriting, cancelWriting, resetWriting } from './writing.js';
import { setupSlug } from './slug.js';
import { setupMetadata } from './metadata.js';
import { $, all, request, toast, problem, modal, dialog } from './common.js';
import { articleURL } from './local-url.js';
const form = $('#editor'),
  text = $('#body'),
  state = $('#state');
let session,
  active,
  dirty = false,
  busy = false;
const shortName = () => 'post-' + Date.now().toString(36);
let generated;
const desktop = window.webkit?.messageHandlers?.preview;
const slugField = setupSlug(update);
const metadata = setupMetadata();

// 隐藏侧栏时保留表单节点，设置和正文光标都随原稿保留。
const focusButton = $('#focus');
function setFocusMode(enabled) {
  form.classList.toggle('focused', enabled);
  focusButton.setAttribute('aria-pressed', String(enabled));
  focusButton.title = enabled ? '退出专注（Esc）' : '专注写作';
  focusButton.querySelector('span').textContent = enabled ? '退出专注' : '专注';
}
focusButton.onclick = () => {
  setFocusMode(!form.classList.contains('focused'));
  text.focus({ preventScroll: true });
};
form.addEventListener('invalid', (event) => {
  if (event.target.closest('.properties')) setFocusMode(false);
}, true);
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !event.isComposing && !dialog.open && form.classList.contains('focused')) {
    setFocusMode(false);
  }
});

function loadDate() {
  const date = active?.publishedAt && new Date(active.publishedAt);
  $('#date').value = date
    ? new Date(+date - date.getTimezoneOffset() * 60000).toISOString().slice(0, 19)
    : '';
}
function update() {
  $('#save').textContent = state.value === 'draft' ? '保存草稿' : '保存文章';
  $('#wordcount').textContent = Array.from(text.value.replace(/\s/g, '')).length + ' 字';
  $('#status-description').textContent =
    state.value === 'draft'
      ? active?.visible
        ? '原文若已发布，下次发布整站将下线这篇文章。'
        : '草稿仅在本机预览，不会随整站发布。'
      : '保存后回到文章列表，确认发布后才会上线。未来的文章需到期后手动发布。';
  $('#url').textContent = '/posts/' + ($('#slug').value || generated) + '/';
  $('.editor-note').textContent = dirty ? '尚未保存' : active ? '已保存到本地' : '新建文章';
}
export async function edit(slug) {
  // 每次打开都使用独立会话，退出后再打开同一短名也不复用之前的请求。
  const current = { upload: null };
  session = current;
  cancelWriting();
  try {
    const article = slug ? await request('read', { slug }) : null;
    if (session !== current) return;
    active = article;
    form.dataset.articleId = active ? 'post:' + active.slug : 'draft:' + crypto.getRandomValues(new Uint32Array(4)).join('-');
    generated = active?.slug || shortName();
    for (const field of ['title', 'slug', 'body', 'summary', 'category'])
      $('#' + field).value = active?.[field] || '';
    resetWriting();
    $('#slug').readOnly = !!active;
    slugField.reset();
    $('#tags').value = active?.tags.join('，') || '';
    metadata.reset();
    state.value = active?.status || 'draft';
    loadDate();
    $('#shelf').hidden = true;
    form.hidden = false;
    dirty = false;
    update();
    window.scrollTo(0, 0);
    $('#title').focus();
  } catch (e) {
    if (session === current) problem(e);
  }
}
function mark() {
  dirty = true;
  update();
}
form.addEventListener('input', mark);
$('#title').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.isComposing) {
    e.preventDefault();
    text.focus();
  }
});
if (!CSS.supports('field-sizing: content')) {
  const resizeTitle = () => {
    const title = $('#title');
    title.style.height = 'auto';
    title.style.height = title.scrollHeight + 'px';
  };
  $('#title').addEventListener('input', resizeTitle);
  $('#title').addEventListener('focus', resizeTitle);
  window.addEventListener('resize', resizeTitle);
}
async function save() {
  if (!session || busy || !form.reportValidity()) return;
  cancelWriting();
  if (active && !dirty && !session.upload) return active;
  try {
    busy = true;
    form.inert = true;
    document.querySelectorAll('#editor button').forEach((b) => (b.disabled = true));
    // 图片还在转换时先等链接插入，再取正文快照，避免把漏图的版本标为已保存。
    if (session.upload && !(await session.upload)) return;
    return await saveArticle();
  } catch (e) {
    problem(e);
  } finally {
    busy = false;
    form.inert = false;
    document.querySelectorAll('#editor button').forEach((b) => (b.disabled = false));
  }
}
async function saveArticle() {
  const date = $('#date').value;
  const previous = active?.publishedAt;
  const when = date ? new Date(date).toISOString() : undefined;
  const data = {
    revision: active?.revision,
    title: $('#title')
      .value.replace(/[\r\n]+/g, ' ')
      .trim(),
    body: text.value,
    category: $('#category').value.trim(),
    status: state.value,
    publishedAt:
      previous && when?.slice(0, 19) === new Date(previous).toISOString().slice(0, 19) ? previous : when,
  };
  await Promise.all([slugField.finish(), metadata.finish()]);
  data.slug = $('#slug').value.trim() || generated;
  active = await request(active ? 'save' : 'create', { ...data, ...metadata.values() });
  form.dataset.articleId = 'post:' + active.slug;
  loadDate();
  $('#slug').value = active.slug;
  $('#slug').readOnly = true;
  slugField.reset();
  metadata.saved();
  dirty = false;
  update();
  return active;
}
function exit() {
  session = null;
  cancelWriting();
  slugField.cancel();
  metadata.cancel();
  delete form.dataset.articleId;
  dirty = false;
  setFocusMode(false);
  form.hidden = true;
  $('#shelf').hidden = false;
  window.dispatchEvent(new Event('inkrefresh'));
}
function submit(e) {
  e?.preventDefault();
  save().then((result) => {
    if (result) {
      exit();
      toast(result.status === 'draft' ? '草稿已保存' : '文章已保存到本机，尚未发布此次修改');
    }
  });
}
form.onsubmit = submit;
$('#preview').onclick = async () => {
  if (!form.reportValidity()) return;
  const tab = desktop ? null : window.open('about:blank', '_blank');
  if (tab) tab.opener = null;
  if (tab) tab.document.body.textContent = '正在准备文章预览…';
  const post = await save();
  if (!post) {
    tab?.close();
    return;
  }
  try {
    await request('preview', { slug: post.slug });
  } catch (e) {
    tab?.close();
    problem(e);
    return;
  }
  const url = articleURL(post.slug);
  if (desktop) desktop.postMessage(url);
  else if (tab) tab.location = url;
  else
    modal(
      '预览已生成',
      '<a class="button" href="' + url + '" target="_blank" rel="noopener">打开预览</a>',
    );
};
function leave(e) {
  if (!dirty) return exit();
  e.preventDefault();
  modal(
    '有未保存的修改',
    '<p>要保存当前内容再离开吗？</p><footer><button id="discard" class="danger quiet">放弃修改</button><button data-close>继续编辑</button><button class="primary" id="keep">保存</button></footer>',
  );
  $('#discard').onclick = () => {
    dialog.close();
    exit();
  };
  $('#keep').onclick = () => {
    dialog.close();
    submit();
  };
}
$('#back').onclick = leave;
for (const link of all('.top a'))
  link.onclick = (e) => {
    if (dirty && !desktop) leave(e);
  };
addEventListener('beforeunload', (e) => {
  if (dirty) {
    e.preventDefault();
    e.returnValue = '';
  }
});
addEventListener('keydown', (e) => {
  if (!form.hidden && !dialog.open && (e.metaKey || e.ctrlKey) && e.key === 's') {
    e.preventDefault();
    saveInPlace();
  }
});
function insert(start, sample, end) {
  const a = text.selectionStart,
    b = text.selectionEnd;
  const label = text.value.slice(a, b) || sample;
  text.setRangeText(start + label + end, a, b, 'end');
  text.focus();
  text.setSelectionRange(a + start.length, a + start.length + label.length);
  mark();
}
const snippets = {
  heading: ['\n## ', '标题', '\n'],
  bold: ['**', '粗体', '**'],
  italic: ['*', '强调', '*'],
  quote: ['\n> ', '引文', '\n'],
  code: ['\n```js\n', '代码', '\n```\n'],
  link: ['[', '链接文字', '](https://)'],
};
all('[data-style]').forEach(
  (button) => (button.onclick = () => insert(...snippets[button.dataset.style])),
);
async function attach(file) {
  if (!file || !session || busy) return;
  if (session.upload) return toast('请等待上一张图片插入后再添加');
  if (file.size > 10 * 1024 * 1024) return toast('图片大小请控制在 10 MB 以内');
  const current = session;
  const post = active || await save();
  if (!post || session !== current) return;
  current.upload = uploadImage(file, post.slug, current);
  await current.upload;
  current.upload = null;
}
async function uploadImage(file, slug, current) {
  try {
    const bytes = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    if (session !== current) return false;
    const { src } = await request('upload', { slug, bytes });
    if (session !== current) return false;
    insert('\n![', '图片说明', '](' + src + ')\n');
    toast('已插入图片，请修改图片说明并保存');
    return true;
  } catch (e) {
    if (session === current) problem(e);
    return false;
  }
}
$('#attach').onclick = () => {
  if (form.reportValidity()) $('#file').click();
};
$('#file').onchange = () => {
  attach($('#file').files[0]);
  $('#file').value = '';
};
text.onpaste = (e) => {
  const file = e.clipboardData?.files[0];
  if (file?.type.startsWith('image/')) {
    e.preventDefault();
    attach(file);
  }
};

async function saveInPlace() {
  const focused = document.activeElement;
  const result = await save();
  if (result) {
    focused?.focus({ preventScroll: true });
    toast('已保存到本地');
  }
}

// 只向本机创作台窗口提供菜单操作，预览窗口没有此接口。
if (desktop) {
  $('#home').firstChild.textContent = '预览博客';
  window.inkState = () => {
    if (busy || (dialog.open && dialog.querySelector('.progress'))) return 'busy';
    return dirty ? 'dirty' : 'clean';
  };
  window.inkCommand = (command) => {
    if (busy || dialog.open) return;
    if (form.hidden) {
      if (command === 'new') $('#new').click();
      if (command === 'search') $('#search').focus();
    } else if (command === 'save') {
      return saveInPlace();
    } else if (['focus', 'preview', 'back'].includes(command)) {
      $('#' + command).click();
    } else {
      toast('请先返回「所有文章」');
    }
  };
}
setupCover(save);
setupWriting();
