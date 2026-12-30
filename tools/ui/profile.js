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
      <div id="now-preview"></div>
    </div>
    <div class="profile-titles">浏览器标题与分享标题<strong id="site-title-preview"></strong></div>
  </section>`;

function editProfile(original, setup) {
  modal(setup ? '创建我的博客' : '站点资料', `
    <form id="profile-form">
      <p class="profile-tip">${setup ? '先填写昵称，系统会建议一个站名。可以随时回来继续设置。' : '主页展示昵称、简介和形象，「关于」页展示近况。'}</p>
      <div class="profile-layout">
        <div class="profile-fields">
          <label>昵称<small id="author-length"></small>
            <input id="profile-author" required maxlength="60" autocomplete="nickname" placeholder="你希望大家怎么称呼你？">
          </label>
          <label>站名<small id="name-length"></small>
            <input id="profile-name" required maxlength="80" placeholder="给你的博客起个名字">
          </label>
          <label>个人简介<small id="bio-length"></small>
            <textarea id="profile-bio" required maxlength="300" rows="3" placeholder="用一两句话介绍自己和你的博客"></textarea>
          </label>
          <label>近况（可选）<small id="now-length"></small>
            <textarea id="profile-now" maxlength="180" rows="2" placeholder="最近在做什么？留空即可隐藏"></textarea>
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
        <button type="button" data-close>${setup ? '稍后继续' : '取消'}</button>
        <button type="submit" id="profile-save" class="primary">保存资料</button>
      </footer>
    </form>`);

  const form = $('#profile-form');
  const author = $('#profile-author');
  const name = $('#profile-name');
  const bio = $('#profile-bio');
  const now = $('#profile-now');
  const avatar = $('#profile-avatar');
  const error = $('.profile-error');
  const save = $('#profile-save');
  const draft = setup?.draft;
  const changed = draft && (!draft.original || Object.entries(draft.original).some(([key, value]) => original[key] !== value));
  const initial = !setup || changed ? original : draft?.fields;
  let manualName = changed || !!draft?.manualName;
  author.value = initial?.author ?? '';
  name.value = initial?.name ?? '';
  bio.value = initial?.bio ?? '';
  now.value = initial?.now ?? '';
  form.elements.gender.value = initial?.gender === 'female' ? 'female' : 'male';

  function fields() {
    return {
      author: author.value.trim(),
      bio: bio.value.trim(),
      now: now.value.trim(),
      gender: form.elements.gender.value,
    };
  }

  function update(event) {
    if (event?.target === name) manualName = true;
    const data = fields();
    if (setup && !manualName) name.value = data.author && data.author + '的博客';
    name.setCustomValidity(name.value.trim() ? '' : '请填写站名');
    author.setCustomValidity(data.author ? '' : '请填写昵称');
    bio.setCustomValidity(data.bio ? '' : '请填写个人简介');
    $('#author-length').textContent = author.value.length + ' / ' + author.maxLength;
    $('#name-length').textContent = name.value.length + ' / ' + name.maxLength;
    $('#bio-length').textContent = bio.value.length + ' / ' + bio.maxLength;
    $('#now-length').textContent = now.value.length + ' / ' + now.maxLength;
    $('.profile-intro b').textContent = data.author || '你的昵称';
    $('.profile-intro p').textContent = data.bio || '你的个人简介会显示在这里。';
    $('#now-preview').textContent = data.now ? '近况 · ' + data.now : '';
    $('#site-title-preview').textContent = name.value.trim() || '你的站名';
    setAvatar(avatar, data.gender);
    error.textContent = '';
    if (setup && event) setup.remember({ fields: { ...data, name: name.value }, manualName, original }, error);
  }
  form.oninput = update;
  update();
  if (changed) error.textContent = '站点资料已在其他窗口更新，已载入最新资料，请核对后再保存。';
  if (matchMedia('(pointer: fine)').matches) author.focus({ preventScroll: true });

  dialog.oncancel = event => { if (form.inert) event.preventDefault(); };
  form.onsubmit = async event => {
    event.preventDefault();
    if (form.inert) return;
    const close = dialog.querySelector('header button');
    form.inert = close.disabled = true;
    save.textContent = '保存中…';
    try {
      const full = setup || name.value.trim() !== original.name;
      const profile = await request(full ? 'siteProfileSave' : 'profileSave', {
        original, fields: full ? { ...fields(), name: name.value.trim() } : fields(),
      });
      setup?.complete();
      setIdentity(profile);
      if (form.isConnected) dialog.close();
      toast('站点资料已保存，可在本机预览');
    } catch (e) {
      error.textContent = e.message;
      error.scrollIntoView({ block: 'nearest' });
    } finally {
      form.inert = close.disabled = false;
      save.textContent = '保存资料';
    }
  };
}

export async function openProfile(setup) {
  try {
    const { profile } = await request('profileInfo');
    if (!dialog.open) editProfile(profile, setup);
  } catch (e) { problem(e); }
}
request('profileInfo').then(({ profile }) => setIdentity(profile)).catch(() => {
  // 资料暂不可用时保留默认标识，用户打开配置时可以重试。
});
