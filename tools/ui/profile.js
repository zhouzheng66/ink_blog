import { $, dialog, icon, modal, problem, request, toast } from './common.js';

const entry = $('#profile-settings');
const portrait = gender => gender === 'female' ? '/paper/mei.webp' : '/paper/zhou.webp';

function setAvatar(image, gender) {
  const src = portrait(gender);
  if (image.getAttribute('src') !== src) image.src = src;
}

function setIdentity({ author, gender }) {
  $('#studio-author').textContent = author;
  document.title = '创作台 · ' + author;
  setAvatar(entry.querySelector('img'), gender);
}

const choice = (gender, label) => `
  <label class="portrait-choice">
    <input type="radio" name="gender" value="${gender}" required>
    <span class="portrait-sample"><img src="${portrait(gender)}" alt=""></span>
    ${label}
    <svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
      <path d="m5 9 2.6 2.8 5.5-5.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  </label>`;

const preview = `
  <section id="profile-preview" aria-label="主页预览">
    <div class="preview-label">${icon('eye')} 主页预览</div>
    <div class="portrait-stage">
      <svg class="portrait-doodles" viewBox="0 0 300 200" aria-hidden="true" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="3">
        <path stroke="#ee7443" d="m67 41-11-12m23 6-4-17m-17 35-16-5"/>
        <path stroke="var(--accent)" d="M244 61q-19-23-3-22 7 1 8 12 6-18 14-8 5 8-19 18Z"/>
        <path stroke="var(--pen)" fill="var(--yellow)" d="M41 111q1 16 15 19-14 1-17 18-2-15-16-18 15-2 18-19Z"/>
        <path stroke="var(--accent)" d="M263 115v18m-10-9 20 1m-1 15 1 11m-6-6 12 1"/>
      </svg>
      <img id="profile-avatar" width="200" height="200" alt="" draggable="false">
    </div>
    <div class="profile-intro">
      <h3>嗨，我是 <span><b></b><svg viewBox="0 0 188 26" fill="none" aria-hidden="true" preserveAspectRatio="none">
        <path d="M4 16C31 7 147 1 179 8L29 21Q100 14 183 16" stroke="#ffda51" stroke-width="9" stroke-linejoin="round"/>
      </svg></span>!</h3>
      <p></p>
    </div>
  </section>`;

function editProfile(original) {
  modal('个人资料', `
    <form id="profile-form">
      <p class="profile-tip">昵称、简介和 Q 版形象会展示在博客主页。</p>
      <div class="profile-layout">
        <div class="profile-fields">
          <label>昵称<small id="author-length"></small>
            <input id="profile-author" required maxlength="60" autocomplete="nickname" placeholder="你希望大家怎么称呼你？">
          </label>
          <label>个人简介<small id="bio-length"></small>
            <textarea id="profile-bio" required maxlength="300" rows="3" placeholder="用一两句话介绍自己和你的博客"></textarea>
          </label>
          <fieldset>
            <legend>性别 <small>仅用于切换形象</small></legend>
            <div class="portrait-options">${choice('male', '男')}${choice('female', '女')}</div>
          </fieldset>
        </div>
        ${preview}
      </div>
      <p class="profile-error" role="alert"></p>
      <footer>
        <small>保存后可在本机预览，发布后访客可见。</small>
        <button type="button" data-close>取消</button>
        <button type="submit" id="profile-save" class="primary">保存资料</button>
      </footer>
    </form>`);

  const form = $('#profile-form');
  const author = $('#profile-author');
  const bio = $('#profile-bio');
  const avatar = $('#profile-avatar');
  const error = $('.profile-error');
  const save = $('#profile-save');
  author.value = original.author;
  bio.value = original.bio;
  form.elements.gender.value = original.gender === 'female' ? 'female' : 'male';

  function fields() {
    return { author: author.value.trim(), bio: bio.value.trim(), gender: form.elements.gender.value };
  }

  function update() {
    const data = fields();
    author.setCustomValidity(data.author ? '' : '请填写昵称');
    bio.setCustomValidity(data.bio ? '' : '请填写个人简介');
    $('#author-length').textContent = author.value.length + ' / ' + author.maxLength;
    $('#bio-length').textContent = bio.value.length + ' / ' + bio.maxLength;
    $('.profile-intro b').textContent = data.author || '你的昵称';
    $('.profile-intro p').textContent = data.bio || '你的个人简介会显示在这里。';
    setAvatar(avatar, data.gender);
    error.textContent = '';
  }
  form.oninput = update;
  update();
  if (matchMedia('(pointer: fine)').matches) author.focus({ preventScroll: true });

  dialog.oncancel = event => { if (form.inert) event.preventDefault(); };
  form.onsubmit = async event => {
    event.preventDefault();
    if (form.inert) return;
    const close = dialog.querySelector('header button');
    form.inert = close.disabled = true;
    save.textContent = '保存中…';
    try {
      const profile = await request('profileSave', { original, fields: fields() });
      setIdentity(profile);
      if (form.isConnected) dialog.close();
      toast('个人资料已保存，可在博客主页预览');
    } catch (e) {
      error.textContent = e.message;
      error.scrollIntoView({ block: 'nearest' });
    } finally {
      form.inert = close.disabled = false;
      save.textContent = '保存资料';
    }
  };
}

entry.onclick = async () => {
  try {
    const { profile } = await request('profileInfo');
    if (!dialog.open) editProfile(profile);
  } catch (e) { problem(e); }
};
window.addEventListener('inkprofile', event => setIdentity(event.detail));
request('profileInfo').then(({ profile }) => setIdentity(profile)).catch(() => {
  // 资料暂不可用时保留默认标识，用户打开配置时可以重试。
});
