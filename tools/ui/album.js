import { $, dialog, imageBytes, problem, request } from './common.js';
import { albumDialog, confirmAction, photoCard } from './album-view.js';

export function albumState() {
  if (!dialog.open || !$('#album-manager')) return;
  if ($('#album-manager').ariaBusy === 'true') return 'busy';
  if (!$('#album-save').disabled) return 'dirty';
}

function manage(album) {
  albumDialog();
  const panel = $('#album-manager');
  const close = dialog.querySelector('[data-close]');
  const add = $('#album-add');
  const files = $('#album-files');
  const list = $('#album-photos');
  const status = $('#album-status');
  const save = $('#album-save');
  const preview = $('#album-preview');
  const edited = new Set();
  let selectedIndex = 0;

  function notice(text, error = false) {
    status.classList.toggle('danger', error);
    status.textContent = text;
  }

  function draw(message) {
    const { photos, cover, warning } = album;
    edited.clear();
    list.innerHTML = photos.map((photo, i) => photoCard(photo, i, photos.length, cover)).join('');
    list.hidden = preview.hidden = save.hidden = !photos.length;
    $('#album-empty').hidden = !!photos.length;
    save.disabled = true;
    notice(warning || message || (photos.length ? `共 ${photos.length} 张` : ''), !!warning);
  }

  // 照片操作依序提交，成功后才替换界面。版本冲突时保留原输入供作者核对。
  async function write(work) {
    if (panel.ariaBusy === 'true' || $('#album-confirm').open) return;
    let target = document.activeElement;
    panel.ariaBusy = 'true';
    close.disabled = add.disabled = list.inert = preview.inert = save.inert = true;
    notice('正在保存…');
    try {
      target = await work();
    } catch (error) {
      notice(error.message, true);
    } finally {
      panel.ariaBusy = 'false';
      close.disabled = add.disabled = list.inert = preview.inert = save.inert = false;
      if (!target?.isConnected || target.disabled) target = add;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'nearest' });
    }
  }

  function currentPhotos() {
    return album.photos.map(({ id }, i) => ({ id, caption: list.children[i].querySelector('input').value.trim() }));
  }

  async function change(action, index = 0) {
    if (action === 'delete') {
      const remove = await confirmAction(`删除第 ${index + 1} 张照片？`,
        '这会删除本机相册中的照片和说明。再次发布后，主页将不再显示这张照片。', '确认删除');
      if (!remove) return;
    }
    await write(async () => {
      const photos = currentPhotos();
      let { cover } = album;
      if (action === 'cover') cover = photos[index].id;
      if (action === 'delete') {
        const [removed] = photos.splice(index, 1);
        if (removed.id === cover) cover = photos[0]?.id ?? null;
        index = Math.min(index, photos.length - 1);
      }
      if (action === 'prev' || action === 'next') {
        const [moved] = photos.splice(index, 1);
        index += action === 'prev' ? -1 : 1;
        photos.splice(index, 0, moved);
      }
      album = await request('albumSave', { revision: album.revision, photos, cover });
      draw(`已保存到本机 · 共 ${photos.length} 张`);
      const row = list.children[index];
      return row?.querySelector(`[data-action="${action}"]:enabled`) ?? row?.querySelector('input');
    });
  }

  async function upload(selected) {
    const tooLarge = selected.find(file => file.size > 10 * 1024 * 1024);
    if (tooLarge) return notice(`「${tooLarge.name}」超过 10 MB，请重新选择照片。`, true);
    await write(async () => {
      if (!save.disabled) {
        album = await request('albumSave', { revision: album.revision, photos: currentPhotos(), cover: album.cover });
      }
      const first = album.photos.length;
      for (const [i, file] of selected.entries()) {
        notice(`正在添加第 ${i + 1} / ${selected.length} 张…`);
        try {
          const bytes = await imageBytes(file);
          album = await request('albumUpload', { revision: album.revision, bytes });
        } catch (error) {
          draw();
          throw Error(`已添加 ${i} 张，在「${file.name}」处停止。${error.message}`);
        }
      }
      draw(`已添加 ${selected.length} 张 · 共 ${album.photos.length} 张`);
      return list.children[first].querySelector('input');
    });
  }

  files.onchange = () => {
    const selected = [...files.files];
    files.value = '';
    if (selected.length) upload(selected);
  };
  add.onclick = () => files.click();
  list.oninput = ({ target }) => {
    selectedIndex = Number(target.closest('li').dataset.index);
    if (target.value.trim() === album.photos[selectedIndex].caption) edited.delete(selectedIndex);
    else edited.add(selectedIndex);
    save.disabled = !edited.size;
    notice(save.disabled ? `共 ${album.photos.length} 张` : '说明未保存。操作照片时会一起保存。');
  };
  list.onclick = event => {
    const button = event.target.closest('[data-action]');
    if (button) change(button.dataset.action, Number(button.closest('li').dataset.index));
  };
  save.onclick = () => change('save', selectedIndex);
  panel.onkeydown = event => {
    if (event.isComposing) return;
    const shortcut = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's';
    if (shortcut || (event.key === 'Enter' && event.target.matches('input[type=text]'))) {
      event.preventDefault();
      save.click();
    }
  };
  close.onclick = async () => {
    if (albumState() === 'busy') return;
    if (albumState() === 'dirty' && !await confirmAction('放弃未保存的说明？',
      '已保存的照片会保留，本次输入的说明将丢失。', '放弃说明')) return;
    dialog.close();
  };
  dialog.oncancel = event => {
    if (event.target !== dialog) return;
    event.preventDefault();
    close.click();
  };
  draw();
  add.focus();
}

export function setupAlbum() {
  const entry = $('#album-settings');
  const available = () => $('#editor').hidden && !dialog.open;
  entry.onclick = async () => {
    if (!available()) return;
    try {
      const album = await request('albumInfo');
      if (available()) manage(album);
    } catch (error) {
      if (available()) problem(error);
    }
  };
  function fromHomepage() {
    if (location.hash !== '#album') return;
    history.replaceState(history.state, '', location.pathname + location.search);
    entry.click();
  }
  window.addEventListener('hashchange', fromHomepage);
  fromHomepage();
}
