/* Хөвсгөл Хүлэмж PWA — үндсэн логик */
'use strict';

const App = (() => {
  const STORE_KEY = 'khh-state-v2';
  const ROUTES = ['home', 'zovloh', 'agronomich', 'khyanalt', 'sistem', 'sysadmin', 'owner', 'advisor', 'agronomist', 'admin', 'learning', 'chatbot'];

  // ------------------------------------------------------------ STATE
  const clone = (o) => JSON.parse(JSON.stringify(o));
  function freshState() {
    return {
      requests: [], harvests: [], inspections: [], alerts: [], kb: clone(SEED.kb), queue: [], board: [], advisors: [],
      tasksDone: {}, weather: null, siteImages: {},
      learning: { done: {}, quizBest: null, offline: false },
      chat: [], settings: { apiUrl: '' }
    };
  }
  let state;
  // Төхөөрөмж дээр зөвхөн сургалтын явц, чат, тохиргоог хадгална. Бусад өгөгдөл серверээс ирнэ.
  const LOCAL_KEYS = ['learning', 'chat', 'settings', 'queue', 'tasksDone', 'weather', 'siteImages'];
  const pickLocal = (o) => Object.fromEntries(LOCAL_KEYS.filter(k => k in (o || {})).map(k => [k, o[k]]));
  try { state = Object.assign(freshState(), pickLocal(JSON.parse(localStorage.getItem(STORE_KEY) || 'null'))); }
  catch (e) { state = freshState(); }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(pickLocal(state))); }
    catch (e) { // зураг ихдвэл чатын зургийг хасаад дахин оролдоно
      state.chat.forEach(m => delete m.photo);
      try { localStorage.setItem(STORE_KEY, JSON.stringify(pickLocal(state))); } catch (_) {}
    }
  }
  // Серверт бичих: алдаа гарвал мэдэгдэж, серверээс дахин ачаална
  async function sync(promise, okMsg) {
    try { await promise; if (okMsg) toast(okMsg, 'success'); return true; }
    catch (err) { toast('Сервер рүү хадгалж чадсангүй: ' + err.message, 'error'); await refreshData(); render(); return false; }
  }
  async function refreshData() {
    const p = Cloud.profile; if (!p) return;
    try { Object.assign(state, await Cloud.loadAll(p.role)); }
    catch (err) { toast('Өгөгдөл татаж чадсангүй: ' + err.message, 'error'); }
  }

  const ui = { route: 'home', ownerTab: null, advFilter: 'all', selReq: null, kbCat: 'Бүгд',
    soumSort: { key: 'count', dir: -1 }, learnTab: 'modules', lesson: null, quiz: null,
    simOffline: false, reqPhoto: null, chatPhoto: null, recognizing: null };

  // ------------------------------------------------------------ HELPERS
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nl2br = (s) => esc(s).replace(/\n/g, '<br>');
  function timeAgo(ts) {
    const s = Math.max(0, (Date.now() - ts) / 1000);
    if (s < 60) return 'Дөнгөж сая';
    if (s < 3600) return `${Math.floor(s / 60)} минутын өмнө`;
    if (s < 86400) return `${Math.floor(s / 3600)} цагийн өмнө`;
    return `${Math.floor(s / 86400)} хоногийн өмнө`;
  }
  const fmtTime = (ts) => new Date(ts).toLocaleString('mn-MN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const isOffline = () => ui.simOffline || !navigator.onLine;

  function toast(message, type = 'success') {
    const colors = { success: 'bg-slate-900 text-white border-brand-500', warning: 'bg-amber-500 text-slate-950 border-amber-700', info: 'bg-sky-900 text-white border-sky-400', error: 'bg-red-700 text-white border-red-300' };
    const icons = { success: 'fa-circle-check text-brand-400', warning: 'fa-triangle-exclamation text-slate-900', info: 'fa-circle-info text-sky-300', error: 'fa-circle-xmark text-red-200' };
    const t = document.createElement('div');
    t.className = `pointer-events-auto flex items-center gap-3 p-4 rounded-2xl shadow-xl border-l-4 text-sm font-bold transition-all duration-300 translate-y-2 opacity-0 ${colors[type]}`;
    t.innerHTML = `<i class="fa-solid ${icons[type]} text-lg"></i><span class="flex-1 leading-snug">${esc(message)}</span>`;
    $('toast-container').appendChild(t);
    requestAnimationFrame(() => t.classList.remove('translate-y-2', 'opacity-0'));
    setTimeout(() => { t.classList.add('opacity-0', 'translate-y-2'); setTimeout(() => t.remove(), 300); }, 3800);
  }

  function openModal(id) { const m = $(id); m.classList.remove('hidden'); m.classList.add('flex'); document.body.style.overflow = 'hidden'; }
  function closeModal(id) {
    const m = $(id); m.classList.add('hidden'); m.classList.remove('flex');
    if (!document.querySelector('.modal.flex')) document.body.style.overflow = '';
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape') document.querySelectorAll('.modal.flex').forEach(m => closeModal(m.id)); });
  document.addEventListener('click', e => { if (e.target.classList && e.target.classList.contains('modal')) closeModal(e.target.id); });

  // Зургийг шахах (дата хэмнэлт)
  function compressImage(file, maxSide = 800, quality = 0.7) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = () => {
        const img = new Image();
        img.onerror = reject;
        img.onload = () => {
          const k = Math.min(1, maxSide / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          const url = c.toDataURL('image/jpeg', quality);
          resolve({ url, kb: Math.round(url.length * 0.75 / 1024), canvas: c });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  // ------------------------------------------------------------ OFFLINE QUEUE
  function enqueue(label) {
    state.queue.push({ label, at: Date.now() }); save(); updateOfflineUi();
  }
  function flushQueue() {
    if (!state.queue.length) return;
    const n = state.queue.length; state.queue = []; save(); updateOfflineUi();
    toast(`Сүлжээ орлоо! Хүлээгдэж байсан ${n} мэдээлэл сервер рүү илгээгдлээ.`, 'success');
  }
  function updateOfflineUi() {
    const off = isOffline();
    // Хэвийн үед зөвхөн жижиг цэг; сүлжээ тасрахад л тод анхааруулна
    $('offline-toggle-btn').className = off
      ? 'flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold border border-amber-500/50 bg-amber-500/20 text-amber-300 transition-all'
      : 'flex items-center gap-1.5 px-2 py-1.5 rounded-xl text-[11px] font-medium text-slate-400 hover:text-slate-200 transition-all';
    $('offline-dot').className = off ? 'w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse' : 'w-2.5 h-2.5 rounded-full bg-emerald-400';
    $('offline-label').textContent = off ? 'Интернэтгүй' : 'Онлайн';
    $('offline-label').classList.toggle('sm:inline', true); $('offline-label').classList.toggle('inline', off);
    $('offline-banner').classList.toggle('hidden', !off);
    $('offline-banner').classList.toggle('flex', off);
    const b = $('offline-queue-badge');
    b.classList.toggle('hidden', !state.queue.length);
    b.textContent = `${state.queue.length} хүлээгдэж буй`;
  }
  function toggleOffline() {
    ui.simOffline = !ui.simOffline;
    updateOfflineUi();
    if (isOffline()) toast('Offline горим идэвхжлээ. Өгөгдөл төхөөрөмж дээр хадгалагдана.', 'warning');
    else { state.queue.length ? flushQueue() : toast('Интернэт холболт сэргэлээ.', 'success'); }
  }
  window.addEventListener('online', () => { updateOfflineUi(); if (!isOffline()) flushQueue(); });
  window.addEventListener('offline', () => { updateOfflineUi(); toast('Интернэт тасарлаа. Офлайн горимд шилжлээ.', 'warning'); });

  // ------------------------------------------------------------ ROLES & AUTH
  // Туршилтын нэвтрэлт: зөвхөн интерфейсийг дүрээр салгана. Жинхэнэ хамгаалалтад сервер талын нэвтрэлт хэрэгтэй.
  const ROLES = {
    owner: { title: 'Хүлэмж эрхлэгч', name: 'Б. Доржсүрэн', sub: 'Хүлэмж эрхлэгчийн апп', icon: 'fa-user', color: 'bg-brand-600',
      routes: [['owner', 'Миний хүлэмж', 'fa-house'], ['learning', 'Сургалт', 'fa-graduation-cap'], ['chatbot', 'Шуурхай асуух', 'fa-robot']] },
    advisor: { title: 'Зөвлөх', name: 'Г. Сарантуяа', sub: 'Зөвлөхийн систем', icon: 'fa-headset', color: 'bg-sky-600',
      routes: [['advisor', 'Хүсэлтүүд', 'fa-inbox']] },
    agronomist: { title: 'Агрономич', name: 'Др. Б. Энхтайван', sub: 'Агрономичийн систем', icon: 'fa-microscope', color: 'bg-purple-600',
      routes: [['agronomist', 'Самбар', 'fa-microscope']] },
    admin: { title: 'Аймгийн хяналт', name: 'ХХААГ', sub: 'Аймгийн хяналтын систем', icon: 'fa-chart-pie', color: 'bg-amber-500',
      routes: [['admin', 'Хяналт', 'fa-chart-pie']] },
    superadmin: { title: 'Системийн админ', name: 'Админ', sub: 'Системийн удирдлага', icon: 'fa-user-shield', color: 'bg-rose-600',
      routes: [['sysadmin', 'Хэрэглэгчид', 'fa-users-gear']] }
  };
  const ROLE_LABEL = { owner: 'Хүлэмж эрхлэгч', advisor: 'Зөвлөх', agronomist: 'Агрономич', admin: 'Аймгийн хяналт', superadmin: 'Системийн админ', pending: 'Хүлээгдэж буй' };
  // Дүр бүр тусдаа нэвтрэх хаягтай: #home (эрхлэгч), #zovloh, #agronomich, #khyanalt
  const PORTALS = { home: 'owner', zovloh: 'advisor', agronomich: 'agronomist', khyanalt: 'admin', sistem: 'superadmin' };
  const PORTAL_OF = { owner: 'home', advisor: 'zovloh', agronomist: 'agronomich', admin: 'khyanalt', superadmin: 'sistem' };
  const PORTAL_TEXT = {
    owner: ['Хүлэмжийн зөвлөх үйлчилгээ', 'Утасны дугаараараа нэвтэрч зөвлөгөө авах, ургацаа бүртгэх, сургалтад хамрагдана уу.'],
    advisor: ['Зөвлөхийн систем', 'Хүлэмж эрхлэгчдийн хүсэлтийг хүлээн авч хариулна.'],
    agronomist: ['Агрономичийн систем', 'Зөвлөхөөс дамжуулсан асуудалд мэргэжлийн дүгнэлт өгч, мэдлэгийн сан бүрдүүлнэ.'],
    admin: ['Аймгийн хяналтын систем', 'Сумдын үзүүлэлт, тайлан, анхааруулга түгээх.'],
    superadmin: ['Системийн удирдлага', 'Хэрэглэгч, ажилтны эрх, системийн ерөнхий байдлыг хянана.']
  };
  const roleOfRoute = (r) => Object.keys(ROLES).find(k => ROLES[k].routes.some(x => x[0] === r));
  function getSession() {
    const p = Cloud.profile;
    return p && ROLES[p.role] ? { role: p.role, name: p.full_name || ROLES[p.role].title, profile: p } : null;
  }
  const initials = (n) => String(n || '').replace(/[^A-Za-zА-Яа-яЁёӨөҮү ]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';
  function toggleOwnerRegister(force) {
    ui.ownerRegister = typeof force === 'boolean' ? force : !ui.ownerRegister;
    $('owner-register').classList.toggle('hidden', !ui.ownerRegister);
    $('reg-name').required = ui.ownerRegister; $('reg-soum').required = ui.ownerRegister;
    $('owner-login-btn').innerHTML = `<i class="fa-solid ${ui.ownerRegister ? 'fa-user-plus' : 'fa-right-to-bracket'} mr-1"></i> ${ui.ownerRegister ? 'Бүртгүүлэх' : 'Нэвтрэх'}`;
    $('owner-mode-btn').textContent = ui.ownerRegister ? 'Бүртгэлтэй бол энд дарж нэвтэрнэ үү' : 'Анх удаа бол энд дарж бүртгүүлнэ үү';
  }
  function toggleStaffRegister(role, force) {
    ui.staffRegister = typeof force === 'boolean' ? force : !ui.staffRegister;
    document.querySelectorAll('#view-home [data-portal]').forEach(f => {
      const reg = f.querySelector('.staff-reg'); if (!reg) return;
      const on = ui.staffRegister && f.dataset.portal === role;
      reg.classList.toggle('hidden', !on);
      reg.querySelector('input').required = on;
      const pw = f.querySelector('input[type=password]');
      pw.autocomplete = on ? 'new-password' : 'current-password';
      if (on) pw.minLength = 8; else pw.removeAttribute('minlength');
      const btn = f.querySelector('button:not([type=button])');
      if (!btn.dataset.label) btn.dataset.label = btn.innerHTML;
      btn.innerHTML = on ? '<i class="fa-solid fa-user-plus mr-1"></i> Бүртгүүлэх хүсэлт илгээх' : btn.dataset.label;
      f.querySelector('.staff-reg-btn').textContent = on ? 'Бүртгэлтэй бол энд дарж нэвтэрнэ үү' : 'Бүртгэлгүй бол энд дарж хүсэлт илгээнэ үү';
    });
  }
  const AUTH_ERR = { 'Invalid login credentials': 'Нэвтрэх мэдээлэл буруу байна.', 'User already registered': 'Энэ бүртгэл аль хэдийн байна. Нэвтэрнэ үү.',
    'Password should be at least 6 characters.': 'Нууц үг хэт богино байна.' };
  const allowedRoutes = (sess) => sess ? ROLES[sess.role].routes.map(r => r[0]) : [];

  async function login(e, role) {
    e.preventDefault();
    const form = e.target, btn = form.querySelector('button:not([type=button])');
    if (btn.disabled) return;
    btn.disabled = true; btn.classList.add('opacity-60');
    try {
      let prof;
      if (role === 'owner') {
        const phone = $('login-owner').value.replace(/\D/g, ''), pin = $('login-owner-pin').value.trim();
        if (phone.length < 8) throw new Error('8 оронтой утасны дугаараа оруулна уу.');
        if (!/^\d{4,8}$/.test(pin)) throw new Error('ПИН код 4–8 оронтой тоо байна.');
        prof = ui.ownerRegister ? await Cloud.signUpOwner(phone, pin, $('reg-name').value.trim(), $('reg-soum').value.trim())
                                : await Cloud.signInOwner(phone, pin);
        $('login-owner-pin').value = '';
      } else if (ui.staffRegister) {
        prof = await Cloud.signUpStaff($('login-' + role + '-email').value, $('login-' + role).value, $('reg-' + role + '-name').value.trim(), role);
        $('login-' + role).value = '';
      } else {
        prof = await Cloud.signInStaff($('login-' + role + '-email').value, $('login-' + role).value);
        $('login-' + role).value = '';
      }
      if (prof && prof.blocked) { await Cloud.signOut(); throw new Error('Таны бүртгэл хаагдсан байна. Системийн админтай холбогдоно уу.'); }
      if (prof && prof.role === 'pending') {
        const isNew = ui.staffRegister; await Cloud.signOut(); toggleStaffRegister(role, false);
        toast(isNew ? 'Бүртгэл үүслээ. Системийн админ зөвшөөрсний дараа нэвтэрнэ үү.'
                    : 'Таны бүртгэл зөвшөөрөл хүлээж байна. Системийн админ зөвшөөрсний дараа нэвтэрнэ үү.', 'info'); return;
      }
      if (!prof || prof.role !== role) {
        await Cloud.signOut();
        throw new Error(prof ? `Энэ бүртгэл "${ROLES[role].title}" эрхгүй байна.` : 'Профайл олдсонгүй.');
      }
      await refreshData();
    } catch (err) {
      toast(AUTH_ERR[err.message] || err.message, 'error'); return;
    } finally { btn.disabled = false; btn.classList.remove('opacity-60'); }
    if (role === 'owner') toggleOwnerRegister(false);
    const target = ui.pending && allowedRoutes({ role }).includes(ui.pending) ? ui.pending : ROLES[role].routes[0][0];
    ui.pending = null;
    toast(`${ROLES[role].title}: ${getSession().name} нэвтэрлээ.`, 'success');
    if (location.hash === '#' + target) route(); else location.hash = '#' + target;
  }
  async function logout() {
    const sess = getSession(), back = '#' + (sess ? PORTAL_OF[sess.role] : 'home');
    await Cloud.signOut();
    Object.assign(state, { requests: [], harvests: [], inspections: [], alerts: [], chat: [], board: [], advisors: [] }); save();
    sa.users = []; sa.stats = {}; sa.loaded = false;
    ui.pending = null; ui.selReq = null;
    if (location.hash === back) route(); else location.hash = back;
    toast('Системээс гарлаа.', 'info');
  }

  function toggleUserMenu(force) {
    const m = $('user-menu'), open = force !== undefined ? force : m.classList.contains('hidden');
    m.classList.toggle('hidden', !open);
    $('user-menu-btn').setAttribute('aria-expanded', String(open));
  }
  document.addEventListener('click', e => { if (!e.target.closest('#user-chip')) { const m = document.getElementById('user-menu'); if (m) m.classList.add('hidden'); } });
  function sendFeedback() {
    const sess = getSession();
    if (sess && sess.role === 'owner') {
      openModal('modal-ask-advice');
      const t = $('req-text-input'); if (!t.value) t.value = 'Апп-ын санал: ';
      t.focus();
    } else toast('Санал, алдаагаа системийн админд мэдэгдээрэй.', 'info');
  }
  function renderChrome(sess) {
    const R = sess && ROLES[sess.role];
    $('header-sub').textContent = R ? R.sub : 'Зөвлөх үйлчилгээ';
    const chip = $('user-chip');
    chip.classList.toggle('hidden', !R); chip.classList.toggle('flex', !!R);
    if (R) {
      $('user-avatar').className = `w-7 h-7 rounded-lg flex items-center justify-center text-xs text-white ${R.color}`;
      $('user-avatar').innerHTML = `<i class="fa-solid ${R.icon}"></i>`;
      $('user-name').textContent = sess.name; $('user-role').textContent = R.title;
    }
    const routes = R ? R.routes : [];
    const nav = $('main-nav');
    nav.innerHTML = routes.map(([k, l, ic]) => `<a href="#${k}" data-route="${k}" class="nav-btn"><i class="fa-solid ${ic} mr-1"></i>${l}</a>`).join('');
    // Утсан дээр доод цэс ашиглана; дээд цэс зөвхөн том дэлгэцэд
    nav.classList.add('hidden'); nav.classList.toggle('sm:flex', routes.length >= 2); nav.classList.remove('flex');
    const bn = $('bottom-nav');
    bn.innerHTML = routes.map(([k, l, ic]) => `<a href="#${k}" data-route="${k}" class="bnav-btn"><i class="fa-solid ${ic} text-base"></i>${l}</a>`).join('');
    bn.classList.toggle('hidden', routes.length < 2); bn.classList.toggle('flex', routes.length >= 2);
    document.querySelector('main').classList.toggle('pb-24', routes.length >= 2);
  }

  // ------------------------------------------------------------ ROUTER
  function route() {
    const r = (location.hash.replace(/^#\/?/, '') || 'home').split('?')[0];
    const sess = getSession(), allowed = allowedRoutes(sess);
    if (!sess) {
      if (!PORTALS[r]) {
        const role = roleOfRoute(r);
        if (role) ui.pending = r;
        location.replace('#' + (role ? PORTAL_OF[role] : 'home')); return;
      }
    } else if (!allowed.includes(r)) {
      if (!PORTALS[r] && ROUTES.includes(r)) toast(`Энэ хэсэг "${ROLES[sess.role].title}" эрхэд хамаарахгүй.`, 'warning');
      location.replace('#' + allowed[0]); return;
    }
    ui.route = sess ? r : 'home';
    if (!sess) ui.portal = PORTALS[r];
    renderChrome(sess);
    document.querySelectorAll('.view').forEach(v => v.classList.add('hidden'));
    $('view-' + ui.route).classList.remove('hidden');
    document.querySelectorAll('[data-route]').forEach(a => a.classList.toggle('active', a.dataset.route === ui.route));
    const navActive = document.querySelector(`header [data-route="${ui.route}"]`);
    if (navActive) navActive.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    render();
    window.scrollTo(0, 0);
    if (ui.route === 'chatbot') setTimeout(() => $('chat-input').focus({ preventScroll: true }), 50);
  }
  function render() {
    ({ home: renderHome, owner: renderOwner, advisor: renderAdvisor, agronomist: renderAgronomist,
       admin: renderAdmin, sysadmin: renderSysadmin, learning: renderLearning, chatbot: renderChat })[ui.route]();
  }

  // ------------------------------------------------------------ SYSTEM ADMIN
  const sa = { users: [], stats: {}, loaded: false };
  async function refreshSysadmin(silent) {
    try { [sa.users, sa.stats] = await Promise.all([Cloud.adminUsers(), Cloud.adminStats()]); sa.loaded = true; if (!silent) toast('Мэдээлэл шинэчлэгдлээ.', 'info'); }
    catch (err) { toast('Админ мэдээлэл татаж чадсангүй: ' + err.message, 'error'); }
    if (ui.route === 'sysadmin') drawSysadmin();
  }
  function renderSysadmin() {
    mountImgManager('sysadmin');
    $('sa-greet').textContent = `Сайн байна уу, ${(Cloud.profile && Cloud.profile.full_name) || 'Админ'}`;
    drawSysadmin();
    refreshSysadmin(true);
  }
  const fmtDate = (t) => t ? new Date(t).toLocaleDateString('mn-MN', { year: 'numeric', month: '2-digit', day: '2-digit' }) : '—';
  function drawSysadmin() {
    const st = sa.stats || {}, br = st.by_role || {};
    const kpis = [['Нийт хэрэглэгч', st.users, 'fa-users', 'text-slate-700'], ['Хүлэмж эрхлэгч', br.owner || 0, 'fa-user', 'text-brand-700'],
      ['Ажилтан', (br.advisor || 0) + (br.agronomist || 0) + (br.admin || 0), 'fa-id-badge', 'text-sky-700'], ['Хүлээгдэж буй', br.pending || 0, 'fa-user-clock', 'text-amber-600'],
      ['Нийт хүсэлт', st.requests, 'fa-inbox', 'text-slate-700'], ['Хариугүй (24ц+)', st.req_late, 'fa-triangle-exclamation', 'text-red-600'],
      ['Шинэ хүсэлт', st.req_new, 'fa-envelope', 'text-red-600'], ['Агрономичид очсон', st.req_expert, 'fa-microscope', 'text-purple-700'],
      ['Хариулсан', st.req_answered, 'fa-check-double', 'text-brand-700'], ['Тусалсан / үгүй', `${st.helpful ?? 0} / ${st.unhelpful ?? 0}`, 'fa-heart', 'text-rose-600'],
      ['Мэдлэгийн сан', st.kb, 'fa-book', 'text-slate-700'], ['Хаагдсан', st.blocked, 'fa-ban', 'text-slate-500']];
    $('sa-kpis').innerHTML = kpis.map(([l, v, ic, c]) => `
      <div class="card p-4"><div class="flex items-center justify-between gap-2"><span class="text-xs font-bold text-slate-500">${l}</span><i class="fa-solid ${ic} ${c}"></i></div>
      <span class="text-2xl font-extrabold text-slate-900">${sa.loaded ? esc(v ?? 0) : '…'}</span></div>`).join('');
    const pend = sa.users.filter(u => u.role === 'pending' && !u.blocked);
    $('sa-pending-card').classList.toggle('hidden', !pend.length);
    $('sa-pending-count').textContent = pend.length;
    $('sa-pending').innerHTML = pend.map(u => `
      <div class="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-2">
        <div class="font-extrabold text-slate-900">${esc(u.full_name || '(нэргүй)')}</div>
        <div class="text-xs text-slate-600 break-all"><i class="fa-solid fa-envelope mr-1"></i>${esc(u.email)}</div>
        <div class="text-xs text-slate-600">Хүссэн эрх: <strong>${esc(ROLE_LABEL[u.requested_role] || u.requested_role || '—')}</strong> • ${fmtDate(u.created_at)}</div>
        <div class="flex gap-2 pt-1">
          ${u.requested_role && u.requested_role !== 'superadmin' ? `<button onclick="App.saApprove('${u.id}')" class="flex-1 bg-brand-600 hover:bg-brand-700 text-white font-bold py-2 rounded-xl text-xs"><i class="fa-solid fa-check mr-1"></i> Зөвшөөрөх</button>`
            : '<span class="flex-1 text-[11px] text-slate-500">Системийн админ эрхийг зөвхөн SQL-ээр олгоно.</span>'}
          <button onclick="App.saBlock('${u.id}', true)" class="flex-1 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold py-2 rounded-xl text-xs"><i class="fa-solid fa-xmark mr-1"></i> Татгалзах</button>
        </div>
      </div>`).join('');
    renderSaUsers();
  }
  function renderSaUsers() {
    const q = ($('sa-search').value || '').trim().toLowerCase(), f = $('sa-filter').value, me = Cloud.profile && Cloud.profile.id;
    const list = sa.users.filter(u => (!f || (f === 'blocked' ? u.blocked : u.role === f))
      && (!q || [u.full_name, u.phone, u.email, u.code, u.soum].join(' ').toLowerCase().includes(q)));
    $('sa-user-count').textContent = `${list.length} / ${sa.users.length}`;
    const isPhone = (e) => /@phone\./.test(e || '');
    $('sa-users').innerHTML = list.length ? list.map(u => {
      const self = u.id === me, locked = self || u.role === 'superadmin';
      const roleSel = locked ? `<span class="text-xs font-bold px-2 py-1 rounded-lg bg-rose-100 text-rose-800">${esc(ROLE_LABEL[u.role])}</span>`
        : `<select onchange="App.saSetRole('${u.id}', this.value)" aria-label="Эрх" class="input text-xs py-1.5 w-40">${['owner', 'advisor', 'agronomist', 'admin'].concat(u.role === 'pending' ? ['pending'] : [])
            .map(r => `<option value="${r}" ${r === u.role ? 'selected' : ''} ${r === 'pending' ? 'disabled' : ''}>${ROLE_LABEL[r]}</option>`).join('')}</select>`;
      return `<tr class="${u.blocked ? 'bg-slate-50 text-slate-400' : ''}">
        <td class="py-3 px-3"><div class="font-bold ${u.blocked ? 'line-through' : 'text-slate-900'}">${esc(u.full_name || '(нэргүй)')}${self ? ' <span class="text-[10px] font-bold text-rose-600">(Та)</span>' : ''}</div>
          <div class="text-[11px] text-slate-500">Бүртгэсэн: ${fmtDate(u.created_at)}</div></td>
        <td class="py-3 px-3 text-xs">${u.phone ? `<div><i class="fa-solid fa-phone mr-1 text-slate-400"></i>${esc(u.phone)}</div>` : ''}${isPhone(u.email) ? '' : `<div class="break-all"><i class="fa-solid fa-envelope mr-1 text-slate-400"></i>${esc(u.email)}</div>`}</td>
        <td class="py-3 px-3 text-xs">${esc(u.soum || '—')}${u.code ? `<div class="font-bold text-slate-700">${esc(u.code)}</div>` : ''}</td>
        <td class="py-3 px-3">${roleSel}${u.blocked ? '<div class="text-[11px] font-bold text-red-600 mt-1">Хаагдсан</div>' : ''}</td>
        <td class="py-3 px-3 text-xs">${u.last_sign_in_at ? timeAgo(new Date(u.last_sign_in_at).getTime()) : '—'}</td>
        <td class="py-3 px-3 text-right whitespace-nowrap">
          <button onclick="App.saEdit('${u.id}')" class="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-600" title="Засах" aria-label="Засах"><i class="fa-solid fa-pen text-xs"></i></button>
          ${locked ? '' : `<button onclick="App.saBlock('${u.id}', ${!u.blocked})" class="px-2.5 py-1.5 rounded-lg text-xs font-bold ${u.blocked ? 'bg-brand-50 text-brand-700 hover:bg-brand-100' : 'bg-red-50 text-red-700 hover:bg-red-100'}">${u.blocked ? 'Нээх' : 'Хаах'}</button>`}
        </td></tr>`;
    }).join('') : '<tr><td colspan="6" class="py-8 text-center text-slate-500">Хэрэглэгч олдсонгүй.</td></tr>';
  }
  async function saAction(promise, msg) {
    try { await promise; toast(msg, 'success'); } catch (err) { toast(err.message, 'error'); }
    await refreshSysadmin(true);
  }
  function saApprove(id) {
    const u = sa.users.find(x => x.id === id); if (!u) return;
    saAction(Cloud.adminSetRole(id, u.requested_role), `${u.full_name || u.email} — ${ROLE_LABEL[u.requested_role]} эрх олгогдлоо.`);
  }
  function saSetRole(id, role) {
    const u = sa.users.find(x => x.id === id);
    saAction(Cloud.adminSetRole(id, role), `${(u && u.full_name) || 'Хэрэглэгч'} — ${ROLE_LABEL[role]} болгов.`);
  }
  function saBlock(id, blocked) {
    const u = sa.users.find(x => x.id === id);
    saAction(Cloud.adminSetBlocked(id, blocked), `${(u && (u.full_name || u.email)) || 'Хэрэглэгч'} ${blocked ? 'хаагдлаа' : 'дахин нээгдлээ'}.`);
  }
  function saEdit(id) {
    const u = sa.users.find(x => x.id === id); if (!u) return;
    $('sa-edit-id').value = id; $('sa-edit-name').value = u.full_name || ''; $('sa-edit-phone').value = u.phone || ''; $('sa-edit-soum').value = u.soum || '';
    openModal('modal-sa-edit');
  }
  function saveSaEdit(e) {
    e.preventDefault(); closeModal('modal-sa-edit');
    saAction(Cloud.adminUpdateProfile($('sa-edit-id').value, $('sa-edit-name').value.trim(), $('sa-edit-phone').value.replace(/\D/g, ''), $('sa-edit-soum').value.trim()), 'Мэдээлэл хадгалагдлаа.');
  }

  // ------------------------------------------------------------ KNOWLEDGE SEARCH
  const STOP = ['байна', 'байгаа', 'байх', 'бай', 'яах', 'юу', 'вэ', 'уу', 'үү', 'юм', 'гэж', 'энэ', 'тэр', 'манай', 'миний', 'хүлэмж', 'хэрхэн', 'яаж', 'болох', 'болж', 'зураг', 'явууллаа', 'сайн', 'ямар', 'бол', 'нь', 'их', 'маш'];
  function tokens(text) {
    return String(text).toLowerCase().split(/[^a-zа-яөүё0-9]+/i).filter(w => w.length >= 3 && !STOP.some(s => w.startsWith(s) && s.length >= 4 || w === s));
  }
  function kbSearch(query, withDrafts) {
    const toks = tokens(query);
    if (!toks.length) return [];
    return state.kb.filter(a => withDrafts || a.verified !== false).map(a => {
      const hay = `${a.topic} ${a.cause} ${a.action} ${a.crop}`.toLowerCase();
      let score = 0;
      toks.forEach(t => {
        const p = t.slice(0, Math.min(5, Math.max(4, t.length - 2)));
        if ((a.tags || []).some(tag => tag.toLowerCase().startsWith(p) || t.startsWith(tag.toLowerCase().slice(0, 4)))) score += 3;
        else if (a.topic.toLowerCase().includes(p)) score += 3;
        else if (hay.includes(p)) score += 1;
      });
      const crop = a.crop.toLowerCase().split(' ')[0];
      if (a.crop !== 'Нийтлэг' && String(query).toLowerCase().includes(crop.slice(0, 4))) score += 2;
      return { a, score };
    }).filter(x => x.score >= 3).sort((x, y) => y.score - x.score);
  }

  // ------------------------------------------------------------ HOME
  function renderHome() {
    const p = ui.portal || 'owner';
    document.querySelectorAll('#view-home [data-portal]').forEach(f => f.classList.toggle('hidden', f.dataset.portal !== p));
    $('home-title').textContent = PORTAL_TEXT[p][0];
    $('home-lead').textContent = PORTAL_TEXT[p][1];
    $('staff-hint').classList.toggle('hidden', p === 'owner');
    if (ui.staffRegister) toggleStaffRegister(p, false);
    $('home-howto').classList.toggle('hidden', p !== 'owner');
    $('header-sub').textContent = p === 'owner' ? 'Зөвлөх үйлчилгээ' : PORTAL_TEXT[p][0];
  }

  // ------------------------------------------------------------ OWNER
  const ALERT_STYLE = {
    frost: ['fa-temperature-arrow-down', 'Хүйтрэлтийн анхааруулга'], wind: ['fa-wind', 'Шуурганы анхааруулга'],
    pest: ['fa-bug', 'Хортон шавжийн анхааруулга'], info: ['fa-circle-info', 'Мэдээлэл']
  };
  function renderOwner() {
    const al = state.alerts.find(a => a.soum === 'Бүх сум' || a.soum === 'Мөрөн');
    $('owner-alert').innerHTML = al ? `
      <div class="bg-gradient-to-r from-amber-50 to-orange-50 border-l-4 border-amber-500 rounded-2xl p-4 shadow-sm fade-in">
        <div class="flex items-start gap-3">
          <div class="w-10 h-10 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center shrink-0 text-lg mt-0.5"><i class="fa-solid ${ALERT_STYLE[al.type][0]}"></i></div>
          <div class="flex-1">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-extrabold uppercase tracking-wider text-amber-800 bg-amber-200/70 px-2 py-0.5 rounded-md">${ALERT_STYLE[al.type][1]}</span>
              <span class="text-xs text-slate-500 font-medium">${timeAgo(al.at)}</span>
            </div>
            <p class="text-sm text-slate-800 font-semibold mt-1.5 leading-snug">${esc(al.text)}</p>
          </div>
        </div>
      </div>` : '';
    const p = Cloud.profile || {};
    $('owner-initials').textContent = initials(p.full_name); $('owner-name').textContent = p.full_name || '';
    $('owner-code').textContent = p.code || '—'; $('owner-location').textContent = p.soum ? p.soum.replace(/\s*(\d+)\s*-?\s*р\s*баг/i, ', $1-р баг').replace(/^,\s*/, '') : 'Байршил оруулаагүй';
    // Шинээр ирсэн зөвлөгөөг онцолж харуулна
    const fresh = state.requests.filter(r => r.status === 'answered' && r.helpful === null);
    $('owner-news').innerHTML = fresh.length ? `
      <button onclick="App.switchOwnerTab('history'); document.getElementById('owner-tabs').scrollIntoView({behavior:'smooth'})"
        class="w-full flex items-center gap-3 bg-brand-50 border-2 border-brand-500 rounded-2xl p-4 text-left fade-in">
        <span class="w-11 h-11 rounded-full bg-brand-600 text-white flex items-center justify-center text-lg shrink-0"><i class="fa-solid fa-envelope-open-text"></i></span>
        <span class="flex-1"><span class="block font-extrabold text-brand-900">Танд ${fresh.length} зөвлөгөө ирсэн байна</span>
        <span class="block text-xs text-brand-800">Энд дарж уншаарай</span></span><i class="fa-solid fa-chevron-right text-brand-700"></i></button>` : '';
    const waiting = state.requests.filter(r => r.status !== 'answered').length;
    if (!fresh.length && waiting) $('owner-news').innerHTML = `
      <button onclick="App.switchOwnerTab('history'); document.getElementById('owner-tabs').scrollIntoView({behavior:'smooth'})"
        class="w-full flex items-center gap-3 bg-white border border-slate-200 rounded-2xl p-4 text-left">
        <span class="w-11 h-11 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center text-lg shrink-0"><i class="fa-solid fa-hourglass-half"></i></span>
        <span class="flex-1"><span class="block font-extrabold text-slate-900">${waiting} асуулт хариу хүлээж байна</span>
        <span class="block text-xs text-slate-500">Хариу ирэхэд энд мэдэгдэнэ</span></span><i class="fa-solid fa-chevron-right text-slate-400"></i></button>`;
    const total = SEED.modules.reduce((s, m) => s + m.lessons.length, 0);
    const pct = Math.round(Object.keys(state.learning.done).length / total * 100);
    $('owner-learning-progress').textContent = `${pct}% дууссан`;
    $('owner-learning-bar').style.width = pct + '%';
    let next = null;
    SEED.modules.some((m, mi) => m.lessons.some((l, li) => !state.learning.done[lessonKey(m.id, li)] && (next = { mi, li, l })));
    $('owner-learning-next').innerHTML = next
      ? `<button onclick="App.openLesson(${next.mi}, ${next.li})" class="btn-primary w-full mt-3 py-2.5 text-sm text-left px-3.5 flex items-center gap-2"><i class="fa-solid fa-play"></i><span class="flex-1 truncate">Дараагийн хичээл: ${esc(next.l.title)}</span><span class="text-xs text-brand-100 shrink-0">${next.l.min} мин</span></button>`
      : `<a href="#learning" class="block mt-3 text-sm font-bold text-brand-700"><i class="fa-solid fa-award mr-1"></i>Бүх хичээл дууссан — шалгалт өгөх →</a>`;
    if (!$('harvest-date').value) $('harvest-date').value = new Date().toISOString().slice(0, 10);
    switchOwnerTab(ui.ownerTab);
    renderOwnerRequests(); renderHarvests(); renderCalendar(); renderOwnerAds(); renderWeather(); renderOwnerBoard(); loadWeather();
  }
  // Табууд анхандаа хаалттай; дарахад нээгдэж, дахин дарахад хаагдана
  function toggleOwnerTab(tab) { switchOwnerTab(ui.ownerTab === tab ? null : tab); }
  function switchOwnerTab(tab) {
    ui.ownerTab = tab;
    const counts = { history: state.requests.length, harvest: state.harvests.length };
    document.querySelectorAll('.owner-tab').forEach(b => {
      const on = b.dataset.otab === tab;
      b.setAttribute('aria-expanded', String(on));
      b.querySelector('.otab-chev').classList.toggle('rotate-180', on);
      const n = counts[b.dataset.otab]; b.querySelector('.otab-count').textContent = n ? ` (${n})` : '';
      b.classList.toggle('bg-white', on); b.classList.toggle('text-brand-800', on); b.classList.toggle('shadow-sm', on);
      b.classList.toggle('text-slate-600', !on);
    });
    document.querySelectorAll('.owner-panel').forEach(p => p.classList.toggle('hidden', p.id !== 'owner-content-' + tab));
  }
  function renderOwnerRequests() {
    const reqs = state.requests;
    $('owner-req-count').textContent = reqs.length ? `Нийт ${reqs.length} хүсэлт` : '';
    $('owner-requests-list').innerHTML = reqs.length ? reqs.map(req => {
      const answered = req.status === 'answered';
      const badge = answered ? '<span class="text-xs font-bold px-2.5 py-1 rounded-lg bg-brand-100 text-brand-800"><i class="fa-solid fa-check-circle mr-1"></i> Зөвлөгөө ирсэн</span>'
        : req.status === 'expert' ? '<span class="text-xs font-bold px-2.5 py-1 rounded-lg bg-purple-100 text-purple-800"><i class="fa-solid fa-microscope mr-1"></i> Агрономич хянаж байна</span>'
        : '<span class="text-xs font-bold px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800"><i class="fa-solid fa-clock mr-1"></i> Зөвлөх хянаж байна</span>';
      return `
        <div class="card p-4 space-y-3 fade-in">
          <div class="flex items-center justify-between gap-2">${badge}<span class="text-xs text-slate-400 font-medium">${timeAgo(req.createdAt)}</span></div>
          <p class="text-sm font-semibold text-slate-800">${esc(req.text)}</p>
          ${req.photoUrl ? `<img src="${req.photoUrl}" alt="Илгээсэн зураг" class="w-full max-h-40 object-cover rounded-xl border border-slate-200">` : ''}
          ${answered ? `
            <div class="bg-brand-50 border border-brand-200 rounded-xl p-3.5 space-y-2">
              <div class="flex items-center gap-1.5 text-xs font-extrabold text-brand-800"><i class="fa-solid fa-user-doctor"></i> Зөвлөхийн хариу:</div>
              <p class="text-sm text-slate-800 leading-relaxed">${nl2br(req.finalAdvice)}</p>
              <div class="pt-2 border-t border-brand-200/70 flex items-center justify-between gap-2">
                <span class="text-xs font-bold text-slate-700">Энэ зөвлөгөө тусалсан уу?</span>
                ${req.helpful === null ? `
                  <div class="flex gap-1.5">
                    <button onclick="App.rateAdvice(${req.id}, true)" class="px-3 py-1 rounded-lg bg-brand-600 text-white text-xs font-bold hover:bg-brand-700">Тийм</button>
                    <button onclick="App.rateAdvice(${req.id}, false)" class="px-3 py-1 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-100">Үгүй</button>
                  </div>` : `<span class="text-xs font-bold ${req.helpful ? 'text-brand-700' : 'text-slate-500'}"><i class="fa-solid ${req.helpful ? 'fa-heart' : 'fa-comment'} mr-1"></i>${req.helpful ? 'Баярлалаа!' : 'Зөвлөх тантай холбогдоно'}</span>`}
              </div>
            </div>` : ''}
        </div>`;
    }).join('') : `<div class="text-center py-10 px-4 border-2 border-dashed border-slate-200 rounded-2xl bg-white">
        <span class="w-16 h-16 mx-auto rounded-full bg-brand-50 text-brand-600 flex items-center justify-center text-2xl"><i class="fa-solid fa-seedling"></i></span>
        <p class="font-extrabold text-slate-900 mt-4">Та одоогоор асуулт илгээгээгүй байна</p>
        <p class="text-sm text-slate-500 mt-1 max-w-sm mx-auto">Ургамлын өвчин, хортон, усалгаа, бордооны талаар асуухад зөвлөх таны хүсэлтийг хүлээн авч хариулна. Зураг хавсаргавал илүү оновчтой зөвлөгөө авна.</p>
        <button onclick="App.openModal('modal-ask-advice')" class="mt-5 inline-flex items-center gap-2 bg-brand-600 hover:bg-brand-700 text-white font-bold px-5 py-3 rounded-xl transition"><i class="fa-solid fa-camera"></i> Эхний асуултаа илгээх</button>
      </div>`;
  }
  function rateAdvice(id, ok) {
    const r = state.requests.find(x => x.id === id); if (!r) return;
    r.helpful = ok; renderOwnerRequests();
    sync(Cloud.rateRequest(id, ok)).then(done => { if (done) toast(ok ? 'Таны үнэлгээ бүртгэгдлээ. Баярлалаа!' : 'Зөвлөх тантай дахин холбогдоно.', ok ? 'success' : 'info'); });
  }

  async function attachRequestPhoto(input) {
    const f = input.files && input.files[0]; if (!f) return;
    try {
      const { url, kb } = await compressImage(f);
      ui.reqPhoto = url;
      $('req-photo-preview').src = url; $('req-photo-preview').classList.remove('hidden');
      $('photo-attach-text').textContent = `Зураг хавсаргасан (${kb} KB)`;
      $('photo-attach-btn').classList.add('bg-brand-100', 'border-brand-600');
      toast(`Зураг ${kb} KB болж шахагдлаа (дата хэмнэлт).`, 'info');
    } catch (e) { toast('Зургийг уншиж чадсангүй.', 'error'); }
    input.value = '';
  }

  function speechRecognizer(onText, onEnd) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return null;
    const r = new SR(); r.lang = 'mn-MN'; r.interimResults = false; r.maxAlternatives = 1;
    r.onresult = e => onText(e.results[0][0].transcript);
    r.onerror = () => {}; r.onend = onEnd;
    return r;
  }
  function toggleVoiceRecord() {
    const btn = $('voice-record-btn'), txt = $('voice-record-text'), input = $('req-text-input');
    const setRec = (on) => { btn.classList.toggle('bg-red-100', on); btn.classList.toggle('border-red-500', on); btn.classList.toggle('text-red-700', on); };
    if (ui.recognizing) { ui.recognizing.stop(); return; }
    const rec = speechRecognizer(t => { input.value = (input.value ? input.value + ' ' : '') + t; toast('Дуут мессеж бичвэр рүү хөрвүүлэгдлээ.', 'success'); },
      () => { ui.recognizing = null; setRec(false); txt.textContent = 'Дуу бичигдлээ ✓'; });
    if (rec) {
      try { rec.start(); ui.recognizing = rec; setRec(true); txt.textContent = 'Сонсож байна... (Зогсоох)'; return; } catch (e) { /* fallthrough */ }
    }
    // Хөтөч дэмжихгүй бол жишээ хөрвүүлэлт
    setRec(true); txt.textContent = 'Бичиж байна...';
    setTimeout(() => {
      setRec(false); txt.textContent = 'Дуу бичигдлээ ✓';
      input.value = 'Сайн байна уу, манай хүлэмжийн өргөст хэмхийн оройн навч хумигдаад байна. Яах вэ?';
      toast('Таны дуут мессеж бичвэр рүү хөрвүүлэгдлээ (жишээ).', 'info');
    }, 1500);
  }

  function newRequest(text, category, photoUrl, channel) {
    const p = Cloud.profile || {};
    const r = { id: Cloud.newId(), code: p.code || '', owner: p.full_name || '', soum: p.soum || '', phone: p.phone || '',
      channel, category, status: 'new', createdAt: Date.now(), text, photoUrl: photoUrl || '',
      internalNote: channel === 'chatbot' ? 'Чатбот итгэлтэй хариулж чадаагүй тул шилжүүлсэн.' : '', expertOpinion: '', finalAdvice: '', helpful: null };
    state.requests.unshift(r); ui.selReq = r.id;
    sync(Cloud.addRequest(r), 'Таны хүсэлт зөвлөх рүү илгээгдлээ!');
    return r;
  }
  function submitNewAdviceRequest(e) {
    e.preventDefault();
    const cat = document.querySelector('input[name="req-cat"]:checked').value;
    newRequest($('req-text-input').value.trim(), cat, ui.reqPhoto, 'app');
    closeModal('modal-ask-advice');
    $('req-text-input').value = ''; ui.reqPhoto = null;
    $('req-photo-preview').classList.add('hidden');
    $('photo-attach-text').textContent = 'Зураг дарах';
    $('photo-attach-btn').classList.remove('bg-brand-100', 'border-brand-600');
    $('voice-record-text').textContent = 'Дуугаар хэлэх';
    if (ui.route !== 'owner') location.hash = '#owner';
    ui.ownerTab = 'history'; render();
  }

  function renderHarvests() {
    const h = [...state.harvests].sort((a, b) => b.date.localeCompare(a.date));
    const total = h.reduce((s, x) => s + Number(x.kg), 0), sold = h.reduce((s, x) => s + Number(x.sold), 0);
    $('total-harvest-badge').textContent = `Нийт: ${+total.toFixed(1)} кг`;
    if ($('owner-board') && ui.route === 'owner') renderOwnerBoard();
    const byCrop = {};
    h.forEach(x => byCrop[x.crop] = (byCrop[x.crop] || 0) + Number(x.kg));
    const max = Math.max(1, ...Object.values(byCrop));
    $('harvest-chart').innerHTML = `
      <div class="grid grid-cols-2 gap-2 mb-3 text-center">
        <div class="bg-brand-50 rounded-xl p-2"><span class="block text-lg font-extrabold text-brand-800">${+total.toFixed(1)} кг</span><span class="text-[11px] text-slate-500">Хураасан</span></div>
        <div class="bg-amber-50 rounded-xl p-2"><span class="block text-lg font-extrabold text-amber-800">${+sold.toFixed(1)} кг</span><span class="text-[11px] text-slate-500">Борлуулсан (${total ? Math.round(sold / total * 100) : 0}%)</span></div>
      </div>` + Object.entries(byCrop).map(([c, kg]) => `
      <div class="flex items-center gap-2 text-xs mb-1.5"><span class="w-24 font-semibold text-slate-600 truncate">${esc(c)}</span>
        <div class="flex-1 h-3 bg-slate-100 rounded-full overflow-hidden"><div class="h-full bg-brand-500 rounded-full" style="width:${kg / max * 100}%"></div></div>
        <span class="w-12 text-right font-bold text-slate-700">${+kg.toFixed(1)}</span></div>`).join('');
    $('harvest-list').innerHTML = h.map(x => `
      <div class="py-3 flex items-center justify-between gap-2">
        <div><span class="font-bold text-sm text-slate-900 block">${esc(x.crop)}</span><span class="text-xs text-slate-500">${esc(x.date)}</span></div>
        <div class="flex items-center gap-3">
          <div class="text-right"><span class="font-extrabold text-sm text-brand-700 block">+${x.kg} кг</span><span class="text-xs text-slate-500">Борлуулсан: ${x.sold} кг</span></div>
          <button onclick="App.deleteHarvest(${x.id})" class="w-8 h-8 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Устгах"><i class="fa-solid fa-trash-can text-xs"></i></button>
        </div>
      </div>`).join('');
  }
  function addHarvest(e) {
    e.preventDefault();
    const kg = Number($('harvest-kg').value), sold = Number($('harvest-sold').value);
    if (sold > kg) { toast('Борлуулсан кг хураасан кг-аас их байж болохгүй.', 'error'); return; }
    const h = { id: Cloud.newId(), crop: $('harvest-crop').value, date: $('harvest-date').value, kg, sold };
    state.harvests.push(h); renderHarvests();
    $('harvest-kg').value = ''; $('harvest-sold').value = '';
    sync(Cloud.addHarvest(h), 'Ургацын бүртгэл амжилттай нэмэгдлээ!');
  }
  function deleteHarvest(id) {
    
    state.harvests = state.harvests.filter(h => h.id !== id); renderHarvests();
    sync(Cloud.deleteHarvest(id));
  }
  // Хуанли: өнөөдрийн огноогоор одоо хийх ажлыг олж, түүнээс эхлэн жилийн дарааллаар харуулна
  function calRange(c) {
    const f = c.from, t = c.to;
    return f[0] === t[0] ? `${f[0]}-р сарын ${f[1]} – ${t[1]}` : `${f[0]}-р сарын ${f[1]} – ${t[0]}-р сарын ${t[1]}`;
  }
  function calendarFromToday(today = new Date()) {
    const md = (today.getMonth() + 1) * 100 + today.getDate(), key = a => a[0] * 100 + a[1];
    const list = SEED.calendar;
    let i = list.findIndex(c => key(c.from) <= md && md <= key(c.to));
    if (i < 0) i = Math.max(0, list.findIndex(c => key(c.from) > md));
    return list.slice(i).concat(list.slice(0, i));
  }
  function renderCalendar() {
    const items = calendarFromToday();
    $('calendar-list').innerHTML = items.map((c, i) => {
      const badge = i === 0 ? '<span class="text-xs font-extrabold px-2 py-0.5 rounded text-white bg-brand-600">Одоо</span>'
        : i === 1 ? '<span class="text-xs font-extrabold px-2 py-0.5 rounded text-amber-900 bg-amber-100">Дараагийн ажил</span>'
        : '<span class="text-xs font-bold px-2 py-0.5 rounded text-slate-500 bg-slate-100">Удахгүй</span>';
      return `
      <div class="p-4 rounded-xl ${i === 0 ? 'bg-brand-50 border-2 border-brand-300' : 'bg-white border border-slate-200'}">
        <div class="flex items-center justify-between mb-1.5 gap-2">${badge}
          <span class="text-xs font-semibold text-slate-500">${calRange(c)}</span>
        </div>
        <h4 class="font-bold text-base text-slate-900">${c.title}</h4>
        <p class="text-sm text-slate-600 mt-1 leading-relaxed">${c.text}</p>
      </div>`; }).join('');
    renderNowCard(items[0]);
  }


  // ------------------------------------------------------------ ЭРХЛЭГЧИЙН САМБАР
  const fmtNum = (n) => Number(n || 0).toLocaleString('mn-MN', { maximumFractionDigits: 1 });
  const fmtDay = (d) => { const x = new Date(d); return `${x.getMonth() + 1}-р сарын ${x.getDate()}`; };
  const taskKey = (c, i) => `${new Date().getFullYear()}|${c.title}|${i}`;
  function renderNowCard(c) {
    const tasks = c.tasks || [], done = tasks.filter((_, i) => state.tasksDone[taskKey(c, i)]).length;
    $('owner-now').innerHTML = `
      <div class="card p-4">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-extrabold px-2 py-0.5 rounded text-white bg-brand-600 whitespace-nowrap"><i class="fa-solid fa-list-check mr-1"></i>Одоо хийх ажил</span>
          <span class="text-xs font-semibold text-slate-500 text-right">${calRange(c)}</span>
        </div>
        <h3 class="font-extrabold text-slate-900 mt-2">${c.title}</h3>
        <p class="text-sm text-slate-600 mt-1 leading-relaxed">${c.text}</p>
        ${tasks.length ? `<div class="mt-3 space-y-1.5">${tasks.map((t, i) => { const ok = !!state.tasksDone[taskKey(c, i)]; return `
          <label class="flex items-center gap-3 p-2.5 rounded-xl border ${ok ? 'bg-brand-50 border-brand-200' : 'bg-white border-slate-200'} cursor-pointer select-none">
            <input type="checkbox" ${ok ? 'checked' : ''} onchange="App.toggleTask('${esc(c.title)}', ${i})" class="w-5 h-5 accent-green-600 shrink-0">
            <span class="text-sm font-semibold ${ok ? 'text-slate-400 line-through' : 'text-slate-800'}">${esc(t)}</span></label>`; }).join('')}</div>
          <p class="text-xs text-slate-500 mt-2">${done} / ${tasks.length} хийсэн</p>` : ''}
        <button onclick="App.switchOwnerTab('calendar'); document.getElementById('owner-tabs').scrollIntoView({behavior:'smooth'})" class="mt-2 text-xs font-bold text-brand-700">Бүтэн хуанли харах →</button>
      </div>`;
  }
  function toggleTask(title, i) {
    const c = SEED.calendar.find(x => x.title === title); if (!c) return;
    const k = taskKey(c, i);
    if (state.tasksDone[k]) delete state.tasksDone[k]; else state.tasksDone[k] = Date.now();
    save(); renderNowCard(c);
  }

  // Цаг агаар: Open-Meteo (түлхүүргүй). Сүүлийн мэдээг төхөөрөмж дээр хадгалж, интернэтгүй үед харуулна.
  const WMO = (c) => c === 0 ? ['fa-sun', 'Цэлмэг'] : c <= 3 ? ['fa-cloud-sun', 'Багавтар үүлтэй'] : c <= 48 ? ['fa-smog', 'Манантай']
    : c <= 67 ? ['fa-cloud-rain', 'Бороотой'] : c <= 77 ? ['fa-snowflake', 'Цастай'] : c <= 82 ? ['fa-cloud-showers-heavy', 'Аадар'] : c <= 86 ? ['fa-snowflake', 'Цасан шуурга'] : ['fa-cloud-bolt', 'Аянга'];
  function weatherPlace() {
    const soum = ((Cloud.profile && Cloud.profile.soum) || '').split(/[,\s]/)[0];
    const known = SEED.weatherPlaces[soum];
    return known ? { name: soum, ll: known } : { name: 'Мөрөн', ll: SEED.weatherPlaces['Мөрөн'], approx: soum && soum !== 'Мөрөн' };
  }
  async function loadWeather() {
    const pl = weatherPlace(), w = state.weather;
    if (w && w.place === pl.name && Date.now() - w.at < 30 * 60000) return;
    if (isOffline()) return;
    try {
      const u = `https://api.open-meteo.com/v1/forecast?latitude=${pl.ll[0]}&longitude=${pl.ll[1]}&current=temperature_2m,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=Asia%2FUlaanbaatar&forecast_days=4&wind_speed_unit=ms`;
      const d = await (await fetch(u)).json();
      if (!d.current) return;
      state.weather = { place: pl.name, at: Date.now(), now: d.current, daily: d.daily }; save();
      if (ui.route === 'owner') renderWeather();
    } catch (e) { /* сүлжээгүй: хуучин мэдээг үлдээнэ */ }
  }
  function renderWeather() {
    const w = state.weather, pl = weatherPlace(), el = $('owner-weather');
    if (!w) { el.innerHTML = `<div class="card p-4 text-sm text-slate-500"><i class="fa-solid fa-cloud mr-1"></i>Цаг агаарын мэдээ ачаалж байна...</div>`; return; }
    const d = w.daily, [ic, txt] = WMO(w.now.weather_code);
    const minNext = Math.min(...d.temperature_2m_min.slice(0, 3));
    const warn = minNext <= -25 ? `Ойрын 3 хоногт ${Math.round(minNext)}°C хүртэл хүйтэрнэ. Хүлэмжийн хальс, дээврийн цасаа шалгаарай.`
      : (new Date().getMonth() >= 3 && new Date().getMonth() <= 8 && minNext <= 0) ? `Шөнө ${Math.round(minNext)}°C хүйтэрнэ — ургамлаа хучаарай!` : '';
    const dayName = (iso, i) => i === 0 ? 'Өнөөдөр' : i === 1 ? 'Маргааш' : ['Ням', 'Дав', 'Мяг', 'Лха', 'Пүр', 'Баа', 'Бям'][new Date(iso).getDay()];
    el.innerHTML = `
      <div class="card p-4">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-bold text-slate-500"><i class="fa-solid fa-location-dot mr-1"></i>${esc(w.place)}${pl.approx ? ' орчим' : ''} • ${timeAgo(w.at)}</span>
          <span class="text-xs font-semibold text-slate-500">Салхи ${Math.round(w.now.wind_speed_10m)} м/с</span>
        </div>
        <div class="flex flex-wrap sm:flex-nowrap items-center gap-x-4 gap-y-3 mt-2">
          <i class="fa-solid ${ic} text-4xl text-sky-500"></i>
          <div><span class="text-4xl font-extrabold text-slate-900">${Math.round(w.now.temperature_2m)}°</span><span class="block text-sm font-semibold text-slate-600">${txt}</span></div>
          <div class="w-full sm:w-auto sm:flex-1 grid grid-cols-3 gap-1.5 text-center">
            ${d.time.slice(1, 4).map((t, i) => `<div class="bg-slate-50 rounded-xl py-1.5"><span class="block text-[11px] font-bold text-slate-500">${dayName(t, i + 1)}</span>
              <i class="fa-solid ${WMO(d.weather_code[i + 1])[0]} text-slate-500 text-sm"></i>
              <span class="block text-xs font-extrabold text-slate-800">${Math.round(d.temperature_2m_max[i + 1])}° / ${Math.round(d.temperature_2m_min[i + 1])}°</span></div>`).join('')}
          </div>
        </div>
        ${warn ? `<div class="mt-3 bg-red-50 border border-red-200 text-red-800 text-sm font-bold rounded-xl p-3"><i class="fa-solid fa-temperature-arrow-down mr-1"></i>${warn}</div>` : ''}
      </div>`;
  }

  const boardOf = (k) => state.board.filter(b => b.kind === k);
  // Зар мэдээ: сүүлийн 30 хоногийн 3 мэдээ, цаг агаарын дээр
  function renderOwnerAds() {
    const ads = boardOf('news').filter(n => Date.now() - n.at < 30 * 86400000).sort((a, b) => b.at - a.at).slice(0, 3);
    $('owner-ads').innerHTML = ads.length ? `
      <div class="card overflow-hidden border-sky-200">
        <div class="bg-sky-600 text-white px-4 py-2 text-sm font-extrabold flex items-center gap-2"><i class="fa-solid fa-bullhorn"></i>Зар мэдээ</div>
        <div class="divide-y divide-slate-100">${ads.map((n, i) => `
          <div class="p-4 ${i === 0 ? 'bg-sky-50/60' : ''}">
            <p class="font-extrabold text-slate-900 ${i === 0 ? 'text-base' : 'text-sm'}">${esc(n.title)}</p>
            ${n.body ? `<p class="text-sm text-slate-700 mt-1 leading-relaxed">${nl2br(n.body)}</p>` : ''}
            <p class="text-xs text-slate-400 mt-1.5"><i class="fa-solid fa-user-tie mr-1"></i>${esc(n.author || 'Зөвлөх')} • ${timeAgo(n.at)}</p>
          </div>`).join('')}</div>
      </div>` : '';
  }
  function boardCard(icon, color, title, inner, extra = '') {
    return `<div class="card p-4 ${extra}"><h3 class="font-extrabold text-slate-900 flex items-center gap-2 mb-3"><span class="w-8 h-8 rounded-lg ${color} flex items-center justify-center text-sm"><i class="fa-solid ${icon}"></i></span>${title}</h3>${inner}</div>`;
  }
  const emptyLine = (t) => `<p class="text-sm text-slate-500">${t}</p>`;
  function renderOwnerBoard() {
    // Зах дээрх үнэ: таримал бүрийн хамгийн сүүлийн үнэ ба өмнөхтэй харьцуулалт
    const byCrop = {};
    boardOf('price').sort((a, b) => b.at - a.at).forEach(p => (byCrop[p.crop] = byCrop[p.crop] || []).push(p));
    const prices = Object.entries(byCrop).map(([crop, ps]) => {
      const cur = ps[0], prev = ps[1], diff = prev && prev.price ? Math.round((cur.price - prev.price) / prev.price * 100) : null;
      const arrow = diff === null || diff === 0 ? '' : diff > 0 ? `<span class="text-xs font-bold text-brand-700"><i class="fa-solid fa-arrow-up"></i> ${diff}%</span>` : `<span class="text-xs font-bold text-red-600"><i class="fa-solid fa-arrow-down"></i> ${Math.abs(diff)}%</span>`;
      return `<div class="flex items-center justify-between py-2"><span class="font-semibold text-slate-800">${esc(crop)}</span><span class="flex items-center gap-2">${arrow}<span class="font-extrabold text-slate-900">${fmtNum(cur.price)}₮</span><span class="text-xs text-slate-500">/кг</span></span></div>`;
    });
    const lastP = boardOf('price').sort((a, b) => b.at - a.at)[0];
    const priceCard = boardCard('fa-tags', 'bg-amber-100 text-amber-700', 'Зах дээрх үнэ', prices.length
      ? `<div class="divide-y divide-slate-100">${prices.join('')}</div><p class="text-xs text-slate-500 mt-2">${esc(lastP.place || 'Зах')} • ${esc(lastP.author)} • ${timeAgo(lastP.at)}</p>`
      : emptyLine('Зөвлөх захын үнийн судалгаагаа оруулахаар энд харагдана.'));

    // Миний зөвлөх
    const adv = state.advisors[0];
    const advCard = boardCard('fa-headset', 'bg-sky-100 text-sky-700', 'Миний зөвлөх', adv
      ? `<p class="font-extrabold text-slate-900 text-lg">${esc(adv.full_name)}</p><p class="text-sm text-slate-500">${esc(adv.soum || 'Хөвсгөл')}</p>
         <div class="grid grid-cols-2 gap-2 mt-3">
           ${adv.phone ? `<a href="tel:${esc(adv.phone)}" class="btn-primary py-2.5 text-sm text-center"><i class="fa-solid fa-phone mr-1"></i>Залгах</a>` : '<span></span>'}
           <button onclick="App.openModal('modal-ask-advice')" class="py-2.5 text-sm font-bold rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800"><i class="fa-solid fa-message mr-1"></i>Асуух</button></div>`
      : `${emptyLine('Таны сумын зөвлөхийн мэдээлэл удахгүй гарна.')}<button onclick="App.openModal('modal-ask-advice')" class="btn-primary w-full mt-3 py-2.5 text-sm"><i class="fa-solid fa-message mr-1"></i>Зөвлөхөөс асуух</button>`);

    // Миний ургац
    const yr = String(new Date().getFullYear()), hs = state.harvests.filter(h => String(h.date).startsWith(yr));
    const kg = hs.reduce((a, h) => a + h.kg, 0), sold = hs.reduce((a, h) => a + h.sold, 0);
    const top = Object.entries(hs.reduce((m, h) => (m[h.crop] = (m[h.crop] || 0) + h.kg, m), {})).sort((a, b) => b[1] - a[1])[0];
    const harvCard = boardCard('fa-basket-shopping', 'bg-brand-100 text-brand-700', `Миний ургац (${yr})`, hs.length
      ? `<div class="grid grid-cols-2 gap-2"><div class="bg-slate-50 rounded-xl p-3"><span class="block text-xs text-slate-500">Хураасан</span><span class="text-2xl font-extrabold text-slate-900">${fmtNum(kg)}</span> <span class="text-xs text-slate-500">кг</span></div>
         <div class="bg-slate-50 rounded-xl p-3"><span class="block text-xs text-slate-500">Зарсан</span><span class="text-2xl font-extrabold text-brand-700">${fmtNum(sold)}</span> <span class="text-xs text-slate-500">кг</span></div></div>
         ${top ? `<p class="text-sm text-slate-600 mt-2">Хамгийн их: <strong>${esc(top[0])}</strong> (${fmtNum(top[1])} кг)</p>` : ''}
         <button onclick="App.switchOwnerTab('harvest'); document.getElementById('owner-tabs').scrollIntoView({behavior:'smooth'})" class="mt-2 text-xs font-bold text-brand-700">Ургац нэмэх →</button>`
      : `${emptyLine('Энэ жил ургац бүртгээгүй байна.')}<button onclick="App.switchOwnerTab('harvest'); document.getElementById('owner-tabs').scrollIntoView({behavior:'smooth'})" class="mt-3 w-full py-2.5 text-sm font-bold rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800"><i class="fa-solid fa-plus mr-1"></i>Ургац бүртгэх</button>`);

    // Худалдан авагч
    const buyers = boardOf('buyer').slice(0, 3);
    const buyerCard = boardCard('fa-handshake', 'bg-emerald-100 text-emerald-700', 'Ногоо авах хүсэлт', buyers.length
      ? `<div class="space-y-2">${buyers.map(b => `<div class="border border-slate-200 rounded-xl p-3">
          <div class="flex items-start justify-between gap-2"><div><p class="font-bold text-slate-900">${esc(b.title)}</p><p class="text-sm text-slate-600">${esc(b.crop)}${b.body ? ' — ' + esc(b.body) : ''}</p></div>
          ${b.phone ? `<a href="tel:${esc(b.phone)}" class="shrink-0 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold px-3 py-2 rounded-xl"><i class="fa-solid fa-phone"></i></a>` : ''}</div>
          <p class="text-xs text-slate-400 mt-1">${timeAgo(b.at)}</p></div>`).join('')}</div>`
      : emptyLine('Сургууль, дэлгүүр ногоо авах хүсэлт ирэхэд энд харагдана.'));

    // Цаг үеийн мэдээлэл (зурагтай): зөвлөх, агрономич, хяналт оруулна
    const evs = boardOf('event').sort((a, b) => b.at - a.at).slice(0, 4);
    const evDate = (e) => e.eventDate ? `<span class="inline-flex items-center gap-1 text-xs font-bold text-violet-700 bg-violet-50 px-2 py-0.5 rounded-md"><i class="fa-solid fa-calendar-day"></i>${fmtDay(e.eventDate)}</span>` : '';
    const evMeta = (e) => `<p class="text-xs text-slate-400 mt-1.5">${e.place ? esc(e.place) + ' • ' : ''}${esc(e.author || '')} • ${timeAgo(e.at)}</p>`;
    const eventCard = boardCard('fa-newspaper', 'bg-violet-100 text-violet-700', 'Цаг үеийн мэдээлэл', evs.length
      ? `<div class="space-y-4">${evs.map((e, i) => i === 0 ? `
          <article>
            ${e.photoUrl ? `<img src="${e.photoUrl}" alt="${esc(e.title)}" loading="lazy" class="w-full max-h-72 object-cover rounded-xl border border-slate-200 mb-3">` : ''}
            ${evDate(e)}
            <h4 class="font-extrabold text-slate-900 text-lg mt-1 leading-snug">${esc(e.title)}</h4>
            ${e.body ? `<p class="text-sm text-slate-700 mt-1 leading-relaxed">${nl2br(e.body)}</p>` : ''}${evMeta(e)}
          </article>` : `
          <article class="flex gap-3 items-start pt-4 border-t border-slate-100">
            ${e.photoUrl ? `<img src="${e.photoUrl}" alt="" loading="lazy" class="w-20 h-20 rounded-xl object-cover border border-slate-200 shrink-0">` : '<span class="w-20 h-20 rounded-xl bg-violet-50 text-violet-400 flex items-center justify-center text-2xl shrink-0"><i class="fa-solid fa-newspaper"></i></span>'}
            <div class="min-w-0">${evDate(e)}<h4 class="font-bold text-slate-900 mt-0.5">${esc(e.title)}</h4>
              ${e.body ? `<p class="text-sm text-slate-600 mt-0.5 line-clamp-2">${esc(e.body)}</p>` : ''}${evMeta(e)}</div>
          </article>`).join('')}</div>`
      : emptyLine('Зөвлөх, агрономич, аймгийн мэргэжилтнүүдийн мэдээ, сургалт, үзэсгэлэн энд гарна.'), 'sm:col-span-2');

    // Шилдэг туршлага
    const st = boardOf('story')[0];
    const storyCard = boardCard('fa-trophy', 'bg-yellow-100 text-yellow-700', 'Шилдэг туршлага', st
      ? `<p class="font-bold text-slate-900">${esc(st.title)}</p><p class="text-sm text-slate-600 mt-1 leading-relaxed">${nl2br(st.body)}</p><p class="text-xs text-slate-400 mt-2">${esc(st.place)}${st.place ? ' • ' : ''}${timeAgo(st.at)}</p>`
      : emptyLine('Бусад эрхлэгчдийн амжилттай туршлага энд хуваалцагдана.'));

    $('owner-board').innerHTML = [eventCard, priceCard, advCard, harvCard, buyerCard, storyCard].join('');
  }

  // ------------------------------------------------------------ САЙТЫН ЗУРАГ (нүүр, сургалтын модуль)
  const siteImg = (key) => (state.siteImages || {})[key] || '';
  function renderHero() {
    const el = $('home-hero'), url = siteImg('hero');
    if (!el) return;
    el.style.backgroundImage = url ? `linear-gradient(90deg, rgba(5,46,22,.92) 0%, rgba(5,46,22,.75) 45%, rgba(5,46,22,.25) 100%), url("${url}")` : '';
    el.style.backgroundSize = url ? 'cover' : ''; el.style.backgroundPosition = url ? 'center' : '';
    el.querySelectorAll('.hero-deco').forEach(d => d.classList.toggle('hidden', !!url));
  }
  async function loadSiteImages() {
    const imgs = await Cloud.loadSiteImages().catch(() => null);
    if (!imgs) return;
    state.siteImages = imgs; save(); renderHero();
    if (ui.route === 'learning') renderLearning();
    if ($('img-manager') && !$('img-manager').closest('.hidden')) renderImgManager();
  }
  function imgSlots() {
    return [['hero', 'Нүүр / нэвтрэх хуудас', 'Хүлэмжийн ерөнхий, тод зураг. Хэвтээ зураг хамгийн сайн.']]
      .concat(SEED.modules.map((m, i) => ['module:' + m.id, `Модуль ${i + 1}: ${m.title}`, 'Сургалтын модулийн толгой зураг']));
  }
  function renderImgManager() {
    $('img-manager-list').innerHTML = imgSlots().map(([key, label, hint]) => { const url = siteImg(key); return `
      <div class="flex items-center gap-3 p-3 rounded-xl border border-slate-200 bg-white">
        ${url ? `<img src="${url}" alt="" class="w-24 h-16 rounded-lg object-cover border border-slate-200 shrink-0">` : '<span class="w-24 h-16 rounded-lg bg-slate-100 text-slate-400 flex items-center justify-center text-xl shrink-0"><i class="fa-regular fa-image"></i></span>'}
        <div class="flex-1 min-w-0"><p class="font-bold text-sm text-slate-900 truncate">${esc(label)}</p><p class="text-xs text-slate-500">${url ? '<i class="fa-solid fa-check text-brand-600 mr-1"></i>Зурагтай' : esc(hint)}</p></div>
        <label class="cursor-pointer shrink-0 px-3 py-2 rounded-xl text-xs font-bold ${url ? 'bg-slate-100 hover:bg-slate-200 text-slate-800' : 'bg-brand-600 hover:bg-brand-700 text-white'}">
          <i class="fa-solid fa-upload mr-1"></i>${url ? 'Солих' : 'Оруулах'}<input type="file" accept="image/*" class="hidden" onchange="App.uploadSiteImage('${key}', this)"></label>
        ${url ? `<button onclick="App.removeSiteImage('${key}')" class="shrink-0 w-9 h-9 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50" aria-label="Устгах"><i class="fa-solid fa-trash"></i></button>` : ''}
      </div>`; }).join('');
  }
  function mountImgManager(view) {
    const slot = document.querySelector(`#view-${view} .img-slot`), card = $('img-manager');
    if (slot && card && card.parentElement !== slot) slot.appendChild(card);
    renderImgManager();
  }
  async function uploadSiteImage(key, input) {
    const f = input.files && input.files[0]; input.value = ''; if (!f) return;
    try {
      const { url, kb } = await compressImage(f, key === 'hero' ? 1600 : 1000, 0.75);
      await Cloud.setSiteImage(key, url);
      state.siteImages = Object.assign({}, state.siteImages, { [key]: url }); save();
      renderImgManager(); renderHero();
      toast(`Зураг хадгалагдлаа (${kb} KB). Бүх хэрэглэгчид харагдана.`, 'success');
    } catch (err) {
      toast('Хадгалж чадсангүй: ' + (err.message || err) + (/permission|row-level|schema cache|does not exist/i.test(err.message || '') ? ' (supabase/site_images.sql-ийг ажиллуулна уу)' : ''), 'error');
    }
  }
  async function removeSiteImage(key) {
    if (!confirm('Энэ зургийг устгах уу?')) return;
    try {
      await Cloud.removeSiteImage(key);
      const next = Object.assign({}, state.siteImages); delete next[key]; state.siteImages = next; save();
      renderImgManager(); renderHero(); toast('Зураг устгагдлаа.', 'success');
    } catch (err) { toast('Устгаж чадсангүй: ' + err.message, 'error'); }
  }

  // ------------------------------------------------------------ ЗӨВЛӨХ: САМБАРТ МЭДЭЭ ОРУУЛАХ
  const POST_KINDS = {
    news: ['fa-bullhorn', 'Зар мэдээ'], price: ['fa-tags', 'Захын үнэ'], buyer: ['fa-handshake', 'Худалдан авагч'], event: ['fa-newspaper', 'Цаг үеийн мэдээ'], story: ['fa-trophy', 'Туршлага']
  };
  const CROPS = ['Өргөст хэмх', 'Улаан лооль', 'Чинжүү', 'Байцаа', 'Төмс', 'Лууван', 'Сонгино', 'Навчит ногоо'];
  function renderPostForm() {
    const k = ui.postKind || 'news';
    $('post-kinds').innerHTML = Object.entries(POST_KINDS).map(([key, [ic, l]]) =>
      `<button type="button" onclick="App.setPostKind('${key}')" class="py-2.5 px-2 rounded-xl text-xs sm:text-sm font-bold transition ${key === k ? 'bg-white text-brand-800 shadow-sm' : 'text-slate-600'}"><i class="fa-solid ${ic} mr-1"></i>${l}</button>`).join('');
    const cropSel = `<select id="post-crop" class="input">${CROPS.map(c => `<option>${c}</option>`).join('')}</select>`;
    const f = (id, label, html) => `<div><label class="block text-xs font-bold text-slate-700 mb-1" for="${id}">${label}</label>${html}</div>`;
    const fields = {
      news: `${f('post-title', 'Гарчиг', '<input id="post-title" required maxlength="120" class="input" placeholder="Жишээ: Үр, бордоо тараах хуваарь гарлаа">')}
        ${f('post-body', 'Мэдээлэл', '<textarea id="post-body" rows="3" class="input font-medium" placeholder="Дэлгэрэнгүй: хэзээ, хаана, юу хийх вэ"></textarea>')}
        <p class="text-xs text-slate-500">Эрхлэгчийн нүүр хуудасны хамгийн дээд хэсэгт, цаг агаарын дээр гарна.</p>`,
      price: `<div class="grid grid-cols-2 gap-3">${f('post-crop', 'Таримал', cropSel)}${f('post-price', 'Үнэ (₮/кг)', '<input id="post-price" type="number" min="1" step="1" required class="input" placeholder="Жишээ: 6500">')}</div>
        ${f('post-place', 'Зах / дэлгүүр', '<input id="post-place" class="input" placeholder="Жишээ: Мөрөнгийн төв зах" value="Мөрөнгийн төв зах">')}
        <p class="text-xs text-slate-500">Таримал бүрийг тусад нь оруулна. Эрхлэгчид хамгийн сүүлийн үнэ, өмнөхөөс өссөн/буурсан хувь харагдана.</p>`,
      buyer: `${f('post-title', 'Хэн авах вэ', '<input id="post-title" required class="input" placeholder="Жишээ: Мөрөнгийн 3-р сургуулийн гал тогоо">')}
        <div class="grid grid-cols-2 gap-3">${f('post-crop', 'Таримал', cropSel)}${f('post-phone', 'Холбогдох утас', '<input id="post-phone" type="tel" class="input" placeholder="99xxxxxx">')}</div>
        ${f('post-body', 'Хэмжээ, нөхцөл', '<input id="post-body" class="input" placeholder="Жишээ: 7 хоногт 50 кг, 6000₮/кг">')}`,
      event: `${f('post-title', 'Гарчиг', '<input id="post-title" required maxlength="120" class="input" placeholder="Жишээ: Хүлэмжийн өвөлжилтийн сургалт боллоо">')}
        <div>
          <span class="block text-xs font-bold text-slate-700 mb-1">Зураг (сонголттой)</span>
          <label class="cursor-pointer flex items-center gap-3 p-3 rounded-xl border-2 border-dashed ${ui.postPhoto ? 'border-brand-500 bg-brand-50' : 'border-slate-300 hover:bg-slate-50'}">
            ${ui.postPhoto ? `<img src="${ui.postPhoto}" alt="" class="w-16 h-16 rounded-lg object-cover">` : '<span class="w-16 h-16 rounded-lg bg-slate-100 text-slate-400 flex items-center justify-center text-xl"><i class="fa-solid fa-camera"></i></span>'}
            <span class="text-sm font-semibold text-slate-700">${ui.postPhoto ? 'Зураг сонгосон — солих бол дарна уу' : 'Зураг авах эсвэл сонгох'}</span>
            <input type="file" accept="image/*" class="hidden" onchange="App.attachPostPhoto(this)">
          </label>
          ${ui.postPhoto ? '<button type="button" onclick="App.clearPostPhoto()" class="text-xs font-bold text-red-600 mt-1">Зургийг хасах</button>' : ''}
        </div>
        ${f('post-body', 'Мэдээлэл', '<textarea id="post-body" rows="3" class="input font-medium" placeholder="Юу болсон / болох вэ, хэнд хамаатай вэ"></textarea>')}
        <div class="grid grid-cols-2 gap-3">${f('post-date', 'Огноо (болох бол)', '<input id="post-date" type="date" class="input">')}${f('post-place', 'Хаана', '<input id="post-place" class="input" placeholder="Жишээ: Мөрөн, соёлын төв">')}</div>`,
      story: `${f('post-title', 'Гарчиг', '<input id="post-title" required class="input" placeholder="Жишээ: 6×12 м хүлэмжээс 800 кг улаан лооль">')}
        ${f('post-body', 'Туршлага', '<textarea id="post-body" rows="4" required class="input font-medium" placeholder="Юу хийснээр амжилтад хүрсэн бэ?"></textarea>')}
        ${f('post-place', 'Хэний туршлага', '<input id="post-place" class="input" placeholder="Жишээ: Тариалан сум, Д. Бат">')}`
    };
    $('post-fields').innerHTML = fields[k];
    const mine = state.board.filter(b => b.mine).slice(0, 8);
    $('post-list').innerHTML = mine.length ? mine.map(b => `
      <div class="flex items-center gap-3 py-2.5">
        <i class="fa-solid ${POST_KINDS[b.kind][0]} text-slate-400 w-5 text-center"></i>
        <div class="flex-1 min-w-0"><p class="text-sm font-semibold text-slate-800 truncate">${b.kind === 'price' ? `${esc(b.crop)} — ${fmtNum(b.price)}₮/кг` : esc(b.title)}</p>
        <p class="text-xs text-slate-400">${POST_KINDS[b.kind][1]} • ${timeAgo(b.at)}</p></div>
        <button onclick="App.deletePost(${b.id})" class="w-8 h-8 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50" aria-label="Устгах"><i class="fa-solid fa-trash"></i></button>
      </div>`).join('') : '<p class="text-sm text-slate-500 py-2">Одоогоор оруулсан мэдээ алга.</p>';
  }
  function setPostKind(k) { ui.postKind = k; renderPostForm(); }
  async function attachPostPhoto(input) {
    const f = input.files && input.files[0]; if (!f) return;
    try { const { url } = await compressImage(f); ui.postPhoto = url; rerenderKeepingInput(); }
    catch (e) { toast('Зургийг уншиж чадсангүй.', 'error'); }
  }
  function clearPostPhoto() { ui.postPhoto = null; rerenderKeepingInput(); }
  // Зураг сонгоход бичсэн текст арилахгүй байхаар хадгалж сэргээнэ
  function rerenderKeepingInput() {
    const vals = {}; document.querySelectorAll('#post-fields [id]').forEach(el => { if ('value' in el && el.type !== 'file') vals[el.id] = el.value; });
    renderPostForm();
    Object.entries(vals).forEach(([id, v]) => { const el = $(id); if (el) el.value = v; });
  }
  // Мэдээ оруулах хэсэг нэг л байна; зөвлөх, агрономич, хяналтын дэлгэц рүү зөөж харуулна
  function mountPostCard(view) {
    const slot = document.querySelector(`#view-${view} .post-slot`), card = $('post-card');
    if (slot && card && card.parentElement !== slot) slot.appendChild(card);
    renderPostForm();
  }
  async function submitPost(e) {
    e.preventDefault();
    const v = (id) => { const el = $(id); return el ? el.value.trim() : ''; };
    const k = ui.postKind || 'news';
    const b = { id: Cloud.newId(), kind: k, title: v('post-title'), body: v('post-body'), crop: v('post-crop'), place: v('post-place'),
      phone: v('post-phone'), eventDate: v('post-date') || null, price: k === 'price' ? Number(v('post-price')) : null,
      photoUrl: k === 'event' ? (ui.postPhoto || '') : '',
      author: (Cloud.profile && Cloud.profile.full_name) || 'Ажилтан' };
    try {
      const row = await Cloud.addBoard(b);
      state.board.unshift(row); if (k === 'event') ui.postPhoto = null; renderPostForm();
      toast('Эрхлэгчдийн самбарт нийтэллээ.', 'success');
    } catch (err) {
      const m = err.message || '';
      const hint = /schema cache|does not exist/i.test(m) ? ' (Supabase SQL Editor-т: notify pgrst, \'reload schema\'; ажиллуулна уу)'
        : /row-level security/i.test(m) ? ' (Таны бүртгэлд мэдээ оруулах эрх алга — админаар эрхээ баталгаажуулна уу)' : '';
      toast('Нийтэлж чадсангүй: ' + m + hint, 'error');
    }
  }
  async function deletePost(id) {
    if (!confirm('Энэ мэдээг устгах уу?')) return;
    state.board = state.board.filter(b => b.id !== id); renderPostForm();
    sync(Cloud.deleteBoard(id), 'Устгалаа.');
  }

  // ------------------------------------------------------------ ADVISOR
  const STATUS_BADGE = {
    new: '<span class="bg-red-100 text-red-700 text-[11px] font-extrabold px-2 py-0.5 rounded-md">Шинэ</span>',
    expert: '<span class="bg-amber-100 text-amber-800 text-[11px] font-extrabold px-2 py-0.5 rounded-md">Мэргэжилтэнд</span>',
    answered: '<span class="bg-brand-100 text-brand-800 text-[11px] font-extrabold px-2 py-0.5 rounded-md">Хариулсан</span>'
  };
  const CHANNEL_ICON = {
    app: '<i class="fa-solid fa-mobile-screen text-slate-500" title="Апп"></i>', telegram: '<i class="fa-brands fa-telegram text-sky-500" title="Telegram"></i>',
    phone: '<i class="fa-solid fa-phone text-emerald-600" title="Утас"></i>', chatbot: '<i class="fa-solid fa-robot text-violet-600" title="Чатбот"></i>'
  };
  function renderAdvisor() {
    const nm = (Cloud.profile && Cloud.profile.full_name) || 'Зөвлөх';
    $('advisor-initials').textContent = initials(nm); $('advisor-greet').textContent = `Сайн байна уу, ${nm}`;
    mountPostCard('advisor');
    const R = state.requests, cnt = s => R.filter(r => r.status === s).length;
    const kpis = [['Шинэ хүсэлт', cnt('new'), 'text-red-600', 'fa-inbox'], ['Агрономичид очсон', cnt('expert'), 'text-amber-600', 'fa-share-nodes'],
      ['Хариулсан', cnt('answered'), 'text-brand-700', 'fa-check-double'], ['Талбайн үзлэг', state.inspections.length, 'text-earth-600', 'fa-clipboard-check']];
    $('advisor-kpis').innerHTML = kpis.map(([l, v, c, ic]) => `
      <div class="card p-4"><div class="flex items-center justify-between"><span class="text-xs font-bold text-slate-500">${l}</span><i class="fa-solid ${ic} ${c}"></i></div>
      <span class="text-2xl font-extrabold text-slate-900">${v}</span></div>`).join('');
    const filters = [['all', `Бүгд (${R.length})`, 'bg-slate-900 text-white', 'bg-slate-100 text-slate-700 hover:bg-slate-200'],
      ['new', `Шинэ (${cnt('new')})`, 'bg-red-600 text-white', 'bg-red-50 text-red-700 hover:bg-red-100'],
      ['expert', `Мэргэжилтэнд (${cnt('expert')})`, 'bg-amber-500 text-white', 'bg-amber-50 text-amber-700 hover:bg-amber-100'],
      ['answered', `Хариулсан (${cnt('answered')})`, 'bg-brand-600 text-white', 'bg-brand-50 text-brand-700 hover:bg-brand-100']];
    $('advisor-filters').innerHTML = filters.map(([k, l, on, off]) =>
      `<button onclick="App.filterAdvisor('${k}')" class="px-3 py-1.5 rounded-xl text-xs font-bold ${ui.advFilter === k ? on : off}">${l}</button>`).join('');

    const list = ui.advFilter === 'all' ? R : R.filter(r => r.status === ui.advFilter);
    if (!ui.selReq || !R.some(r => r.id === ui.selReq)) ui.selReq = (list[0] || R[0] || {}).id;
    $('advisor-requests-list').innerHTML = list.length ? list.map(req => `
      <button onclick="App.selectAdvisorRequest(${req.id})" class="w-full text-left rounded-2xl p-4 border transition-all flex gap-3 ${req.id === ui.selReq ? 'bg-brand-50/60 border-brand-500 shadow-md' : 'bg-white border-slate-200 hover:border-brand-300 shadow-sm'}">
        ${req.photoUrl ? `<img src="${req.photoUrl}" alt="" class="w-16 h-16 rounded-xl object-cover border border-slate-200 shrink-0">` : `<div class="w-16 h-16 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center shrink-0"><i class="fa-solid fa-comment-dots text-xl"></i></div>`}
        <div class="min-w-0 flex-1">
          <div class="flex items-center justify-between gap-2 mb-1">
            <div class="flex items-center gap-1.5 min-w-0">${STATUS_BADGE[req.status]}<span class="font-extrabold text-sm text-slate-900 truncate">${req.code}</span></div>
            <div class="flex items-center gap-1.5 text-xs text-slate-400 shrink-0">${CHANNEL_ICON[req.channel] || ''}<span>${timeAgo(req.createdAt)}</span></div>
          </div>
          <p class="text-xs text-slate-500 font-semibold">${esc(req.owner)} • ${esc(req.category)}</p>
          <p class="text-sm text-slate-700 line-clamp-2 font-medium">${esc(req.text)}</p>
        </div>
      </button>`).join('') : '<div class="card p-6 text-center text-sm text-slate-500">Энэ ангилалд хүсэлт алга.</div>';
    renderAdvisorDetail(); renderInspections();
  }
  function filterAdvisor(k) { ui.advFilter = k; renderAdvisor(); }
  function selectAdvisorRequest(id) {
    ui.selReq = id; renderAdvisor();
    if (window.innerWidth < 1024) $('advisor-detail-panel').scrollIntoView({ behavior: 'smooth' });
  }
  function renderAdvisorDetail() {
    const req = state.requests.find(r => r.id === ui.selReq);
    const panel = $('advisor-detail-panel');
    if (!req) { panel.innerHTML = '<p class="text-sm text-slate-500">Хүсэлт сонгоно уу.</p>'; return; }
    const sugg = kbSearch(req.text)[0];
    panel.innerHTML = `
      <div class="space-y-4 fade-in">
        <div class="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-100">
          <div>
            <div class="flex items-center gap-2 flex-wrap"><h3 class="text-lg font-extrabold text-slate-900">${req.code} — ${esc(req.owner)}</h3>${STATUS_BADGE[req.status]}</div>
            <p class="text-xs text-slate-500 mt-0.5">${esc(req.soum)} • Утас: <a class="font-bold text-brand-700" href="tel:${esc(req.phone.replace(/\D/g, ''))}">${esc(req.phone)}</a> • ${esc(req.category)}</p>
          </div>
          ${req.status === 'new' ? `<button onclick="App.forwardToAgronomist(${req.id})" class="bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5 transition"><i class="fa-solid fa-share"></i> Агрономичоос асуух</button>` : ''}
        </div>
        <div class="bg-slate-50 rounded-2xl p-4 border border-slate-200/80 space-y-3">
          <span class="text-xs font-bold uppercase text-slate-400 block">Эрхлэгчийн ирүүлсэн хүсэлт • ${timeAgo(req.createdAt)}</span>
          <p class="text-base text-slate-900 font-medium leading-relaxed">${esc(req.text)}</p>
          ${req.photoUrl ? `<img src="${req.photoUrl}" alt="Хүлэмжийн зураг" class="w-full max-h-60 object-cover rounded-xl border border-slate-200">` : ''}
          ${req.internalNote ? `<p class="text-xs text-slate-600"><i class="fa-solid fa-note-sticky text-amber-500 mr-1"></i><strong>Дотоод тэмдэглэл:</strong> ${esc(req.internalNote)}</p>` : ''}
        </div>
        ${req.expertOpinion ? `
          <div class="bg-purple-50 border border-purple-200 rounded-2xl p-4 space-y-1">
            <div class="flex items-center justify-between gap-2 flex-wrap"><span class="text-xs font-extrabold text-purple-800"><i class="fa-solid fa-microscope mr-1"></i> Агрономич Др. Б. Энхтайваны дүгнэлт:</span><span class="text-[11px] text-purple-600 font-semibold">Эрхлэгчид харагдахгүй</span></div>
            <p class="text-sm text-purple-950 font-medium">${nl2br(req.expertOpinion)}</p>
          </div>` : req.status === 'expert' ? `<div class="bg-amber-50 border border-amber-200 rounded-2xl p-3 text-xs font-semibold text-amber-800"><i class="fa-solid fa-hourglass-half mr-1"></i>Агрономичийн дүгнэлтийг хүлээж байна.</div>` : ''}
        ${sugg && req.status !== 'answered' ? `
          <div class="bg-sky-50 border border-sky-200 rounded-2xl p-3 text-xs space-y-1.5">
            <div class="flex items-center justify-between gap-2"><span class="font-extrabold text-sky-900"><i class="fa-solid fa-lightbulb mr-1"></i>Мэдлэгийн сангаас: ${esc(sugg.a.crop)} • ${esc(sugg.a.topic)}</span>
            <button onclick="App.useKbSuggestion(${sugg.a.id})" class="bg-sky-600 text-white font-bold px-2.5 py-1 rounded-lg shrink-0">Оруулах</button></div>
            <p class="text-sky-950">${esc(sugg.a.action)}</p>
          </div>` : ''}
        <form onsubmit="App.sendFinalAdvice(event, ${req.id})" class="space-y-3 pt-1">
          <label class="block text-xs font-extrabold text-slate-800" for="advisor-final-input">Эрхлэгчид илгээх эцсийн зөвлөгөө (энгийн, ойлгомжтой хэлээр):</label>
          <textarea id="advisor-final-input" rows="4" required placeholder="Хүлэмж эрхлэгчид ойлгомжтой байдлаар зөвлөгөөгөө бичнэ үү..." class="w-full rounded-2xl border border-slate-300 p-3.5 text-sm font-medium focus:ring-2 focus:ring-brand-500 outline-none">${esc(req.finalAdvice || req.expertOpinion || '')}</textarea>
          <div class="flex items-center justify-between gap-3 flex-wrap">
            <span class="text-xs text-slate-500"><i class="fa-solid fa-bell mr-1 text-brand-600"></i>5 хоногийн дараа "Тусалсан уу?" гэж асууна</span>
            <button type="submit" class="btn-primary px-6 py-3 text-sm"><i class="fa-solid fa-paper-plane mr-1.5"></i>${req.status === 'answered' ? 'Дахин илгээх' : 'Эрхлэгчид илгээх'}</button>
          </div>
        </form>
        ${req.status === 'answered' ? (state.kb.some(k => k.sourceRequest === req.id)
          ? `<div class="bg-brand-50 border border-brand-200 rounded-2xl p-3 text-sm font-semibold text-brand-800"><i class="fa-solid fa-circle-check mr-1"></i>Мэдлэгийн санд санал болгосон — агрономич хянана.</div>`
          : `<button onclick="App.suggestKbFromRequest(${req.id})" class="w-full flex items-center gap-3 bg-white border-2 border-dashed border-brand-300 hover:bg-brand-50 rounded-2xl p-3.5 text-left transition">
              <span class="w-10 h-10 rounded-xl bg-brand-100 text-brand-700 flex items-center justify-center shrink-0"><i class="fa-solid fa-book-medical"></i></span>
              <span class="flex-1"><span class="block font-extrabold text-slate-900 text-sm">Мэдлэгийн санд санал болгох</span>
              <span class="block text-xs text-slate-500">Энэ асуулт, хариулт бусад эрхлэгчдэд хэрэгтэй бол — агрономич хянаж баталгаажуулна</span></span>
              <i class="fa-solid fa-chevron-right text-slate-400"></i></button>`) : ''}
      </div>`;
  }
  function useKbSuggestion(id) {
    const a = state.kb.find(k => k.id === id); if (!a) return;
    const ta = $('advisor-final-input');
    ta.value = `${a.topic}: ${a.cause}\n\nХийх зүйл: ${a.action}`; ta.focus();
  }
  function forwardToAgronomist(id) {
    const r = state.requests.find(x => x.id === id); if (!r) return;
    r.status = 'expert'; r.internalNote = (r.internalNote ? r.internalNote + ' ' : '') + 'Агрономич руу дамжуулсан.';
    renderAdvisor();
    sync(Cloud.updateRequest(id, { status: r.status, internalNote: r.internalNote }), 'Агрономич руу дамжууллаа. Эрхлэгчийн нэр, утас агрономичид харагдахгүй.');
  }
  function sendFinalAdvice(e, id) {
    e.preventDefault();
    const r = state.requests.find(x => x.id === id); if (!r) return;
    r.finalAdvice = $('advisor-final-input').value.trim(); r.status = 'answered'; r.helpful = null;
    renderAdvisor();
    sync(Cloud.updateRequest(id, { finalAdvice: r.finalAdvice, status: 'answered', helpful: null }), `${r.owner || 'Эрхлэгч'} (${r.code || 'утсаар'}) руу зөвлөгөө илгээгдлээ!`);
  }
  function openInspection() {
    const seen = new Map();
    state.requests.forEach(r => { if (r.code && !seen.has(r.code)) seen.set(r.code, r.owner); });
    $('insp-code').innerHTML = [...seen].map(([c, o]) => `<option value="${esc(c)}">${esc(c)} (${esc(o)})</option>`).join('') || '<option value="">Бүртгэлтэй хүлэмж алга</option>';
    $('inspection-timestamp').textContent = new Date().toLocaleTimeString('mn-MN', { hour: '2-digit', minute: '2-digit' });
    openModal('modal-inspection');
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(p => {
        $('inspection-gps').textContent = `${p.coords.latitude.toFixed(4)}° N, ${p.coords.longitude.toFixed(4)}° E`;
      }, () => {}, { timeout: 5000, maximumAge: 60000 });
    }
  }
  function submitInspection(e) {
    e.preventDefault();
    const code = $('insp-code').value;
    if (!code) { toast('Хүлэмжийн кодоо оруулна уу.', 'error'); return; }
    const i = { id: Cloud.newId(), code, status: $('insp-status').value, note: $('insp-note').value.trim(),
      gps: $('inspection-gps').textContent, at: Date.now(), synced: true };
    state.inspections.unshift(i);
    closeModal('modal-inspection'); $('insp-note').value = '';
    sync(Cloud.addInspection(i), `Талбайн үзлэг (${code}) амжилттай бүртгэгдлээ!`).then(() => { if (ui.route === 'advisor') renderAdvisor(); });
    renderAdvisor();
  }
  function renderInspections() {
    $('insp-count').textContent = `${state.inspections.length} үзлэг`;
    const col = s => s.startsWith('Сайн') ? 'bg-brand-100 text-brand-800' : s.startsWith('Дунд') ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-800';
    $('inspections-list').innerHTML = state.inspections.map(i => `
      <div class="py-3 flex items-start justify-between gap-3">
        <div class="min-w-0"><p class="font-bold text-sm text-slate-900">${esc(i.code)}</p><p class="text-xs text-slate-600">${esc(i.note)}</p>
          <p class="text-[11px] text-slate-400 mt-0.5"><i class="fa-solid fa-location-dot mr-1"></i>${esc(i.gps)} • ${fmtTime(i.at)}</p></div>
        <span class="text-[11px] font-bold px-2 py-0.5 rounded-md shrink-0 ${col(i.status)}">${esc(i.status.split(' (')[0])}</span>
      </div>`).join('') || '<p class="text-sm text-slate-500 py-3">Үзлэг бүртгэгдээгүй.</p>';
  }

  // ------------------------------------------------------------ AGRONOMIST
  function renderAgronomist() {
    $('agro-name').textContent = (Cloud.profile && Cloud.profile.full_name) || 'Агрономич';
    mountPostCard('agronomist'); mountImgManager('agronomist');
    const cases = state.requests.filter(r => r.status === 'expert');
    const pending = cases.filter(c => !c.expertOpinion);
    $('agro-case-count').textContent = `${pending.length} хүлээгдэж буй`;
    $('agro-cases').innerHTML = cases.length ? cases.map(c => `
      <div class="card p-5 space-y-4 fade-in">
        <div class="flex items-center justify-between border-b border-slate-100 pb-3 gap-2 flex-wrap">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-xs font-extrabold px-2.5 py-1 rounded-md ${c.expertOpinion ? 'bg-brand-100 text-brand-800' : 'bg-amber-100 text-amber-800'}">${c.expertOpinion ? 'Дүгнэлт өгсөн' : 'Хариу хүлээж буй'}</span>
            <span class="text-xs font-bold text-slate-500">Хүлэмж #${c.code} • ${esc(c.category)}</span>
          </div>
          <span class="text-xs text-slate-400">${timeAgo(c.createdAt)}</span>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
          ${c.photoUrl ? `<img src="${c.photoUrl}" alt="Ургамлын зураг" class="w-full h-36 object-cover rounded-xl border border-slate-200">` : '<div class="h-36 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400 text-xs font-semibold">Зураггүй</div>'}
          <div class="sm:col-span-2 space-y-2">
            <h4 class="font-bold text-base text-slate-900">${esc(c.text)}</h4>
            ${c.internalNote ? `<p class="text-sm text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-100"><strong>Зөвлөхийн тэмдэглэл:</strong> ${esc(c.internalNote)}</p>` : ''}
          </div>
        </div>
        <form onsubmit="App.submitAgronomistOpinion(event, ${c.id})" class="space-y-3 pt-2 border-t border-slate-100">
          <label class="block text-xs font-bold text-slate-700">Мэргэжлийн зөвлөмж бичих:</label>
          <div class="border border-slate-300 rounded-xl overflow-hidden focus-within:ring-2 focus-within:ring-brand-500">
            <div class="flex flex-wrap gap-1 p-1.5 bg-slate-50 border-b border-slate-200">
              ${[['Шалтгаан: ', 'fa-magnifying-glass'], ['Арга хэмжээ: ', 'fa-list-check'], ['Тун хэмжээ: ', 'fa-flask'], ['• ', 'fa-list-ul'], ['Анхаар: ', 'fa-triangle-exclamation']]
                .map(([t, ic]) => `<button type="button" onclick="App.insertText('op-${c.id}', '${t}')" class="px-2 py-1 rounded-md text-xs font-semibold text-slate-600 hover:bg-white hover:shadow-sm"><i class="fa-solid ${ic} mr-1"></i>${t.replace(': ', '').trim() || 'Жагсаалт'}</button>`).join('')}
            </div>
            <textarea id="op-${c.id}" rows="4" required placeholder="Асуудлын шалтгаан, хэрэглэх арга хэмжээ, тун хэмжээг тодорхой бичнэ үү..." class="w-full p-3 text-sm outline-none">${esc(c.expertOpinion)}</textarea>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <label class="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input type="checkbox" id="kbadd-${c.id}" ${c.expertOpinion ? '' : 'checked'} class="w-4 h-4 rounded accent-green-600"><span>Мэдлэгийн санд нэмэх</span>
            </label>
            <button type="submit" class="btn-primary px-5 py-2.5 text-sm"><i class="fa-solid fa-check mr-1"></i>${c.expertOpinion ? 'Шинэчлэх' : 'Дүгнэлт илгээх'}</button>
          </div>
        </form>
      </div>`).join('') : '<div class="card p-8 text-center text-sm text-slate-500"><i class="fa-solid fa-circle-check text-3xl text-brand-500 mb-2 block"></i>Одоогоор дамжуулсан асуудал алга.</div>';
    renderAgroKb();
  }
  function insertText(id, t) {
    const ta = $(id); const s = ta.selectionStart ?? ta.value.length;
    const pre = ta.value.slice(0, s), add = (pre && !pre.endsWith('\n') ? '\n' : '') + t;
    ta.value = pre + add + ta.value.slice(s); ta.focus(); ta.selectionStart = ta.selectionEnd = s + add.length;
  }
  function submitAgronomistOpinion(e, id) {
    e.preventDefault();
    const r = state.requests.find(x => x.id === id); if (!r) return;
    const op = $('op-' + id).value.trim();
    r.expertOpinion = op;
    const author = (Cloud.profile && Cloud.profile.full_name) || 'Агрономич';
    let kbItem = null;
    if ($('kbadd-' + id).checked) {
      const crop = /лоол/i.test(r.text) ? 'Улаан лооль' : /хэмх/i.test(r.text) ? 'Өргөст хэмх' : /чинжүү/i.test(r.text) ? 'Чинжүү' : 'Нийтлэг';
      const topic = /нунтаг|цагаан толбо/i.test(r.text + op) ? 'Нунтаг мөөг (агрономичийн дүгнэлт)' : /фитофтор|хүрэн/i.test(r.text + op) ? 'Хүрэн толбо, навч хуйлрах' : r.text.split(/[.?!]/)[0].slice(0, 50);
      kbItem = { id: Cloud.newId(), crop, category: r.category, topic, cause: r.text, action: op,
        tags: tokens(r.text).slice(0, 8), author, verified: true, isNew: true };
      state.kb.unshift(kbItem);
    }
    renderAgronomist();
    sync(Promise.all([Cloud.expertOpinion(id, op), kbItem && Cloud.saveKb(kbItem)]),
      kbItem ? 'Дүгнэлт зөвлөх рүү илгээгдэж, мэдлэгийн санд нэмэгдлээ!' : 'Дүгнэлт зөвлөх рүү илгээгдлээ!');
  }
  const guessCrop = (t) => /лоол/i.test(t) ? 'Улаан лооль' : /хэмх/i.test(t) ? 'Өргөст хэмх' : /чинжүү/i.test(t) ? 'Чинжүү' : /навчит|салат|байцаа/i.test(t) ? 'Навчит ногоо' : 'Нийтлэг';
  function renderAgroKb() {
    const cats = ['Бүгд', 'Өвчин, хортон', 'Услалт, бордоо', 'Дулаан, хөрс'];
    $('agro-kb-cats').innerHTML = cats.map(c => `<button onclick="App.setKbCat('${c}')" class="px-2.5 py-1 rounded-lg text-xs font-bold ${ui.kbCat === c ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}">${c}</button>`).join('');
    const q = $('agro-kb-search').value.trim();
    let items = q ? kbSearch(q, true).map(x => x.a) : state.kb.slice();
    if (q && !items.length) items = state.kb.filter(a => (a.topic + a.cause + a.action).toLowerCase().includes(q.toLowerCase()));
    if (ui.kbCat !== 'Бүгд') items = items.filter(a => a.category === ui.kbCat);
    // Зөвлөхийн санал болгосон ноорог эхэнд
    items.sort((a, b) => (a.verified === false ? 0 : 1) - (b.verified === false ? 0 : 1));
    const drafts = state.kb.filter(k => k.verified === false).length;
    $('agro-kb-drafts').innerHTML = drafts ? `<span class="text-xs bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">${drafts} хянах</span>` : '';
    $('agro-kb-list').innerHTML = items.map(a => {
      const draft = a.verified === false;
      return `
      <button onclick="App.openKbEditor(${a.id})" class="w-full text-left p-3.5 rounded-xl border transition hover:shadow-sm flex gap-3 ${draft ? 'bg-amber-50 border-amber-300' : a.isNew ? 'bg-brand-50 border-brand-300' : 'bg-slate-50 border-slate-200 hover:border-brand-300'}">
        ${a.photoUrl ? `<img src="${a.photoUrl}" alt="" loading="lazy" class="w-14 h-14 rounded-lg object-cover border border-slate-200 shrink-0">` : ''}
        <span class="flex-1 min-w-0 space-y-1.5 block">
          <span class="flex items-center justify-between gap-2">
            <span class="text-xs font-extrabold text-slate-800">${esc(a.crop)} • ${esc(a.topic)}</span>
            <span class="text-[11px] px-2 py-0.5 rounded font-semibold shrink-0 ${draft ? 'bg-amber-500 text-white' : a.isNew ? 'bg-brand-600 text-white' : 'bg-white border border-slate-200 text-brand-700'}">${draft ? '<i class="fa-solid fa-hourglass-half mr-0.5"></i>Хянах' : a.isNew ? 'Шинэ' : '<i class="fa-solid fa-check mr-0.5"></i>Баталгаажсан'}</span>
          </span>
          ${draft ? `<span class="block text-[11px] font-semibold text-amber-800"><i class="fa-solid fa-user-tie mr-1"></i>${esc(a.suggestedBy || 'Зөвлөх')} санал болгосон</span>` : ''}
          <span class="block text-xs text-slate-700 line-clamp-2"><strong>Шалтгаан:</strong> ${esc(a.cause)}</span>
          <span class="block text-xs text-slate-700 line-clamp-2"><strong>Арга хэмжээ:</strong> ${esc(a.action)}</span>
        </span>
      </button>`; }).join('') || '<p class="text-sm text-slate-500 text-center py-4">Илэрц олдсонгүй.</p>';
  }
  function setKbCat(c) { ui.kbCat = c; renderAgroKb(); }
  const isAgro = () => Cloud.profile && ['agronomist', 'superadmin'].includes(Cloud.profile.role);
  function fillKbEditor(a, mode) {
    ui.kbMode = mode; ui.kbPhoto = (a && a.photoUrl) || null; ui.kbSource = (a && a.sourceRequest) || null;
    const draft = a && a.verified === false;
    $('kb-editor-title').textContent = mode === 'suggest' ? 'Мэдлэгийн санд санал болгох' : draft ? 'Зөвлөхийн санал — хянах' : a && a.id ? 'Нийтлэл засах' : 'Шинэ нийтлэл';
    $('kb-id').value = a && a.id ? a.id : '';
    $('kb-crop').value = a ? a.crop : 'Нийтлэг'; $('kb-cat').value = (a && a.category) || 'Өвчин, хортон';
    $('kb-topic').value = a ? a.topic : ''; $('kb-cause').value = a ? a.cause : ''; $('kb-action').value = a ? a.action : '';
    $('kb-tags').value = a ? (a.tags || []).join(', ') : '';
    $('kb-note').innerHTML = mode === 'suggest'
      ? '<i class="fa-solid fa-circle-info mr-1"></i>Хариултаас автоматаар бөглөгдсөн. Гарчгийг тодорхой болгоод, хэрэгтэй бол засаарай. Агрономич хянаж баталгаажуулсны дараа эрхлэгчид харагдана.'
      : draft ? `<i class="fa-solid fa-user-tie mr-1"></i><strong>${esc(a.suggestedBy || 'Зөвлөх')}</strong> санал болгосон. Шалгаад засаж, баталгаажуулна уу. Тохирохгүй бол устгана.` : '';
    $('kb-note').classList.toggle('hidden', !$('kb-note').innerHTML);
    $('kb-save-btn').innerHTML = mode === 'suggest' ? '<i class="fa-solid fa-paper-plane mr-1"></i>Агрономичид санал болгох' : draft ? '<i class="fa-solid fa-check mr-1"></i>Баталгаажуулж нийтлэх' : 'Хадгалах ба баталгаажуулах';
    $('kb-delete-btn').classList.toggle('hidden', !(a && a.id) || mode === 'suggest');
    renderKbPhoto();
    openModal('modal-kb-editor');
  }
  function renderKbPhoto() {
    $('kb-photo-box').innerHTML = `
      <label class="cursor-pointer flex items-center gap-3 p-3 rounded-xl border-2 border-dashed ${ui.kbPhoto ? 'border-brand-500 bg-brand-50' : 'border-slate-300 hover:bg-slate-50'}">
        ${ui.kbPhoto ? `<img src="${ui.kbPhoto}" alt="" class="w-16 h-16 rounded-lg object-cover">` : '<span class="w-16 h-16 rounded-lg bg-slate-100 text-slate-400 flex items-center justify-center text-xl"><i class="fa-solid fa-camera"></i></span>'}
        <span class="text-sm font-semibold text-slate-700">${ui.kbPhoto ? 'Зураг хавсаргасан — солих бол дарна уу' : 'Шинж тэмдгийн зураг нэмэх (сонголттой)'}</span>
        <input type="file" accept="image/*" class="hidden" onchange="App.attachKbPhoto(this)">
      </label>
      ${ui.kbPhoto ? '<button type="button" onclick="App.clearKbPhoto()" class="text-xs font-bold text-red-600 mt-1">Зургийг хасах</button>' : ''}`;
  }
  async function attachKbPhoto(input) {
    const f = input.files && input.files[0]; if (!f) return;
    try { const { url } = await compressImage(f); ui.kbPhoto = url; renderKbPhoto(); } catch (e) { toast('Зургийг уншиж чадсангүй.', 'error'); }
  }
  function clearKbPhoto() { ui.kbPhoto = null; renderKbPhoto(); }
  function openKbEditor(id) { fillKbEditor(state.kb.find(k => k.id === id) || null, 'edit'); }
  function suggestKbFromRequest(id) {
    const r = state.requests.find(x => x.id === id); if (!r) return;
    const first = String(r.text).split(/[.?!\n]/)[0].trim();
    fillKbEditor({ crop: guessCrop(r.text + ' ' + r.finalAdvice), category: r.category, topic: first.slice(0, 60),
      cause: r.text, action: r.finalAdvice, tags: tokens(r.text).slice(0, 8), photoUrl: r.photoUrl || '', sourceRequest: r.id }, 'suggest');
  }
  async function saveKb(e) {
    e.preventDefault();
    const id = Number($('kb-id').value), suggest = ui.kbMode === 'suggest';
    const me = (Cloud.profile && Cloud.profile.full_name) || (suggest ? 'Зөвлөх' : 'Агрономич');
    const data = { crop: $('kb-crop').value, category: $('kb-cat').value, topic: $('kb-topic').value.trim(), cause: $('kb-cause').value.trim(),
      action: $('kb-action').value.trim(), tags: $('kb-tags').value.split(',').map(s => s.trim().toLowerCase()).filter(Boolean),
      photoUrl: ui.kbPhoto || '' };
    let item = id && state.kb.find(k => k.id === id);
    if (suggest) {
      item = Object.assign({ id: Cloud.newId(), verified: false, author: me, suggestedBy: me, sourceRequest: ui.kbSource }, data);
      try {
        await Cloud.saveKb(item);
        state.kb.unshift(item); closeModal('modal-kb-editor'); renderAdvisor();
        toast('Агрономичид санал болголоо. Баталгаажсаны дараа эрхлэгчид харагдана.', 'success');
      } catch (err) { toast('Санал болгож чадсангүй: ' + err.message + (/row-level|permission/i.test(err.message) ? ' (supabase/kb_drafts.sql-ийг ажиллуулна уу)' : ''), 'error'); }
      return;
    }
    Object.assign(data, { verified: true, author: item && item.verified === false ? (item.suggestedBy || me) + ' / ' + me : me });
    if (item) Object.assign(item, data);
    else { item = Object.assign({ id: Cloud.newId(), isNew: true }, data); state.kb.unshift(item); }
    closeModal('modal-kb-editor'); renderAgroKb();
    sync(Cloud.saveKb(item), 'Мэдлэгийн сан шинэчлэгдлээ. Чатбот шууд ашиглана.');
  }
  function deleteKb() {
    const id = Number($('kb-id').value);
    if (!id) return;
    const a = state.kb.find(k => k.id === id);
    if (!confirm(a && a.verified === false ? 'Энэ саналыг татгалзаж устгах уу?' : 'Энэ нийтлэлийг устгах уу?')) return;
    state.kb = state.kb.filter(k => k.id !== id); closeModal('modal-kb-editor'); renderAgroKb();
    sync(Cloud.deleteKb(id), 'Устгагдлаа.');
  }

  // ------------------------------------------------------------ ADMIN
  const usageColor = u => u >= 92 ? '#15803d' : u >= 88 ? '#eab308' : '#ef4444';
  function renderAdmin() {
    mountPostCard('admin'); mountImgManager('admin');
    const R = state.requests, rated = R.filter(r => r.helpful !== null);
    const success = rated.length ? (94.6 * 50 + rated.filter(r => r.helpful).length * 100) / (50 + rated.length) : 94.6;
    const kpis = [
      ['Нийт бүртгэлтэй хүлэмж', '1,842', '24 сум', 'QR коджуулалт: <strong>100%</strong>', 'fa-warehouse', 'bg-brand-100 text-brand-700', 'text-brand-600'],
      ['Ашиглалтын хувь', '91.4%', '+14.2% өссөн', '1,684 хүлэмж тариалалттай', 'fa-seedling', 'bg-emerald-100 text-emerald-700', 'text-emerald-600'],
      ['Нийт хураасан ургац', '142.8 тн', 'Энэ улиралд', 'Гол таримал: Өргөст хэмх, Лооль', 'fa-weight-hanging', 'bg-amber-100 text-amber-700', 'text-amber-700'],
      ['Зөвлөгөөний үр дүн', `${success.toFixed(1)}%`, 'Тусалсан', `Нээлттэй хүсэлт: <strong>${R.filter(r => r.status !== 'answered').length}</strong> • Дундаж хариу: <strong>2.4 цаг</strong>`, 'fa-thumbs-up', 'bg-sky-100 text-sky-700', 'text-sky-700']
    ];
    $('admin-kpis').innerHTML = kpis.map(([l, v, s, f, ic, cl, sc]) => `
      <div class="card p-5">
        <div class="flex items-center justify-between"><span class="text-xs font-bold text-slate-500 uppercase">${l}</span><div class="w-9 h-9 rounded-xl ${cl} flex items-center justify-center"><i class="fa-solid ${ic}"></i></div></div>
        <div class="mt-3 flex items-baseline gap-2 flex-wrap"><span class="text-3xl font-extrabold text-slate-900">${v}</span><span class="text-xs font-bold ${sc}">${s}</span></div>
        <p class="text-xs text-slate-500 mt-1">${f}</p>
      </div>`).join('');

    // Газрын зураг
    const pins = SEED.soums.map((s, i) => {
      const r = 6 + Math.sqrt(s.count) / 3;
      return `<g class="cursor-pointer" onclick="App.selectSoum(${i})" tabindex="0" role="button" aria-label="${s.name}">
        ${i === 0 ? `<circle cx="${s.x}" cy="${s.y}" r="${r + 6}" fill="${usageColor(s.usage)}" fill-opacity=".25" class="pulse-ring"/>` : ''}
        <circle cx="${s.x}" cy="${s.y}" r="${r}" fill="${usageColor(s.usage)}" stroke="#fff" stroke-width="2"/>
        <text x="${s.x}" y="${s.y + r + 12}" text-anchor="middle" font-size="10" font-weight="700" fill="#334155">${s.name} (${s.count})</text></g>`;
    }).join('');
    $('admin-map').innerHTML = `
      <rect width="400" height="300" fill="#f1f5f9"/>
      <path d="M40 90 L95 40 L170 22 L260 18 L340 45 L375 110 L365 190 L380 260 L300 292 L180 290 L80 285 L30 220 L22 150Z" fill="#ecfdf5" stroke="#86efac" stroke-width="2" stroke-dasharray="5 4"/>
      <path d="M205 25 C222 45 220 85 214 112 C209 132 196 136 191 115 C186 88 194 45 205 25Z" fill="#bae6fd" stroke="#7dd3fc" stroke-width="2"/>
      <text x="222" y="70" font-size="10" fill="#0369a1" font-weight="700">Хөвсгөл нуур</text>
      ${pins}`;
    selectSoum(0);

    // Хүснэгт
    const { key, dir } = ui.soumSort;
    const rows = [...SEED.soums].sort((a, b) => (a[key] > b[key] ? 1 : a[key] < b[key] ? -1 : 0) * dir);
    const badge = u => u >= 92 ? 'bg-brand-100 text-brand-800' : u >= 88 ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-800';
    $('soum-tbody').innerHTML = rows.map(s => `
      <tr class="hover:bg-slate-50 cursor-pointer" onclick="App.selectSoum(${SEED.soums.indexOf(s)})">
        <td class="py-3 px-2 font-bold text-slate-900">${s.name}</td><td class="py-3 px-2 font-semibold">${s.count}</td>
        <td class="py-3 px-2"><span class="${badge(s.usage)} px-2 py-0.5 rounded-md text-xs font-bold">${s.usage}%</span></td>
        <td class="py-3 px-2">${s.advice}</td><td class="py-3 px-2 font-bold text-slate-800">${s.harvest} тн</td>
        <td class="py-3 px-2 text-xs text-slate-600">${s.advisor}</td></tr>`).join('');
    document.querySelectorAll('#soum-thead [data-sort]').forEach(th => {
      th.onclick = () => { ui.soumSort = { key: th.dataset.sort, dir: ui.soumSort.key === th.dataset.sort ? -ui.soumSort.dir : -1 }; renderAdmin(); };
      th.querySelector('i')?.remove();
      if (th.dataset.sort === key) th.insertAdjacentHTML('beforeend', ` <i class="fa-solid fa-sort-${dir > 0 ? 'up' : 'down'}"></i>`);
    });

    // График
    const max = Math.max(...SEED.monthly.map(m => m.t)), W = 520, H = 220, pad = 30, bw = (W - pad * 2) / SEED.monthly.length;
    $('admin-chart').innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="w-full" role="img" aria-label="Сар бүрийн ургацын график">
      ${[0, 0.25, 0.5, 0.75, 1].map(f => { const y = H - pad - f * (H - pad * 2); return `<line x1="${pad}" x2="${W - pad}" y1="${y}" y2="${y}" stroke="#e2e8f0"/><text x="${pad - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="#94a3b8">${Math.round(max * f)}</text>`; }).join('')}
      ${SEED.monthly.map((m, i) => { const h = m.t / max * (H - pad * 2), x = pad + i * bw + bw * 0.2, y = H - pad - h;
        return `<rect x="${x}" y="${y}" width="${bw * 0.6}" height="${h}" rx="6" fill="${m.t === max ? '#15803d' : '#4ade80'}"><title>${m.m} сар: ${m.t} тн</title></rect>
        <text x="${x + bw * 0.3}" y="${y - 6}" text-anchor="middle" font-size="11" font-weight="700" fill="#334155">${m.t}</text>
        <text x="${x + bw * 0.3}" y="${H - pad + 16}" text-anchor="middle" font-size="11" fill="#64748b">${m.m} сар</text>`; }).join('')}
    </svg>`;
    renderAlertsLog();
  }
  function selectSoum(i) {
    const s = SEED.soums[i];
    $('map-soum-name').textContent = s.name + ' сум';
    $('map-soum-stats').textContent = `${s.count} хүлэмж • ${s.usage}% ашиглалт`;
    $('map-soum-harvest').textContent = `Ургац: ${s.harvest} тн • Зөвлөх: ${s.advisor}`;
  }
  function renderAlertsLog() {
    $('alerts-log').innerHTML = state.alerts.slice(0, 4).map(a => `
      <div class="text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5">
        <div class="flex justify-between gap-2 font-bold text-slate-700"><span><i class="fa-solid ${ALERT_STYLE[a.type][0]} text-amber-600 mr-1"></i>${a.soum}</span><span class="text-slate-400 font-medium">${timeAgo(a.at)}</span></div>
        <p class="text-slate-600 mt-0.5 line-clamp-2">${esc(a.text)}</p>
      </div>`).join('');
  }
  function sendAlert(e) {
    e.preventDefault();
    const a = { id: Cloud.newId(), type: $('alert-type').value, soum: $('alert-soum').value, text: $('alert-text').value.trim(), at: Date.now() };
    state.alerts.unshift(a); $('alert-text').value = ''; renderAlertsLog();
    sync(Cloud.addAlert(a), `Анхааруулга (${a.soum}) нийтлэгдлээ. Эрхлэгчид апп-аа нээхэд харагдана.`);
  }
  function exportCsv() {
    const head = ['Сум', 'Хүлэмж', 'Ашиглалт %', 'Зөвлөгөө', 'Ургац (тн)', 'Хариуцсан зөвлөх'];
    const rows = SEED.soums.map(s => [s.name, s.count, s.usage, s.advice, s.harvest, s.advisor]);
    const csv = '\ufeff' + [head, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `khuvsgul-hulemj-tailan-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    toast('Сумдын тайлан Excel-д нээгдэх CSV хэлбэрээр татагдлаа.', 'success');
  }

  // ------------------------------------------------------------ LEARNING
  const lessonKey = (m, l) => `${m}:${l}`;
  const totalLessons = () => SEED.modules.reduce((s, m) => s + m.lessons.length, 0);
  function renderLearning() {
    const done = Object.keys(state.learning.done).length, total = totalLessons(), pct = Math.round(done / total * 100);
    $('learning-sub').textContent = `${SEED.modules.length} модуль • ${total} хичээл • ${done} дууссан`;
    $('learning-pct').textContent = pct + '%'; $('learning-bar').style.width = pct + '%';
    $('learning-offline').checked = !!state.learning.offline;
    document.querySelectorAll('.learn-tab').forEach(b => {
      const on = b.dataset.ltab === ui.learnTab;
      b.classList.toggle('bg-white', on); b.classList.toggle('text-brand-800', on); b.classList.toggle('shadow-sm', on); b.classList.toggle('text-slate-600', !on);
    });
    document.querySelectorAll('.learn-panel').forEach(p => p.classList.toggle('hidden', p.id !== 'learn-panel-' + ui.learnTab));

    $('learn-panel-modules').innerHTML = SEED.modules.map((m, mi) => {
      const d = m.lessons.filter((_, li) => state.learning.done[lessonKey(m.id, li)]).length, p = Math.round(d / m.lessons.length * 100);
      return `
        <div class="card p-4">
          ${siteImg('module:' + m.id) ? `<img src="${siteImg('module:' + m.id)}" alt="${esc(m.title)}" loading="lazy" class="w-full h-36 sm:h-44 object-cover rounded-xl mb-3 border border-slate-200">` : ''}
          <div class="flex items-center gap-3">
            <div class="w-14 h-14 rounded-2xl ${p === 100 ? 'bg-brand-600 text-white' : 'bg-brand-50 text-brand-700'} flex items-center justify-center text-xl shrink-0"><i class="fa-solid ${p === 100 ? 'fa-check' : m.icon}"></i></div>
            <div class="flex-1 min-w-0">
              <span class="text-[11px] font-bold text-slate-400">Модуль ${mi + 1} • ${m.tag}</span>
              <h3 class="font-extrabold text-slate-900 leading-tight">${m.title}</h3>
              <div class="flex items-center gap-2 mt-1.5"><div class="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden"><div class="h-full bg-brand-500" style="width:${p}%"></div></div><span class="text-[11px] font-bold text-slate-500">${d}/${m.lessons.length}</span></div>
            </div>
          </div>
          <div class="mt-3 space-y-1.5">
            ${m.lessons.map((l, li) => { const ok = state.learning.done[lessonKey(m.id, li)]; return `
              <button onclick="App.openLesson(${mi}, ${li})" class="w-full flex items-center gap-3 p-2.5 rounded-xl hover:bg-slate-50 text-left">
                <span class="w-7 h-7 rounded-full flex items-center justify-center text-xs shrink-0 ${ok ? 'bg-brand-100 text-brand-700' : 'bg-slate-100 text-slate-500'}"><i class="fa-solid ${ok ? 'fa-check' : 'fa-play'}"></i></span>
                <span class="flex-1 text-sm font-semibold text-slate-800">${l.title}</span>
                <span class="text-xs text-slate-400">${l.min} мин</span>
              </button>`; }).join('')}
          </div>
        </div>`;
    }).join('');
    renderLearnKb(); renderCert();
  }
  function switchLearnTab(t) { ui.learnTab = t; renderLearning(); }
  function openLesson(mi, li) { ui.lesson = { mi, li }; showLesson(); openModal('modal-lesson'); }
  function showLesson() {
    const { mi, li } = ui.lesson, m = SEED.modules[mi], l = m.lessons[li];
    $('lesson-module').textContent = `Модуль ${mi + 1}: ${m.title} • Хичээл ${li + 1}/${m.lessons.length}`;
    $('lesson-title').textContent = l.title;
    $('lesson-body').innerHTML = `<div class="h-36 rounded-2xl bg-gradient-to-br from-brand-100 to-brand-50 flex items-center justify-center text-5xl text-brand-600"><i class="fa-solid ${m.icon}"></i></div>` +
      l.body.map(p => `<p>${esc(p)}</p>`).join('');
    $('lesson-prev').disabled = mi === 0 && li === 0;
    $('lesson-prev').classList.toggle('opacity-40', mi === 0 && li === 0);
    const ok = state.learning.done[lessonKey(m.id, li)];
    const last = mi === SEED.modules.length - 1 && li === m.lessons.length - 1;
    $('lesson-done').innerHTML = ok ? (last ? 'Дуусгах' : 'Дараагийн хичээл <i class="fa-solid fa-chevron-right ml-1"></i>') : '<i class="fa-solid fa-check mr-1"></i>Дууссан, дараагийнх';
  }
  function lessonNav(d) {
    let { mi, li } = ui.lesson; li += d;
    if (li < 0) { mi--; if (mi < 0) return; li = SEED.modules[mi].lessons.length - 1; }
    if (li >= SEED.modules[mi].lessons.length) { mi++; li = 0; if (mi >= SEED.modules.length) { closeModal('modal-lesson'); return; } }
    ui.lesson = { mi, li }; showLesson(); $('lesson-body').scrollTop = 0;
  }
  function completeLesson() {
    const { mi, li } = ui.lesson, k = lessonKey(SEED.modules[mi].id, li);
    if (!state.learning.done[k]) {
      state.learning.done[k] = Date.now(); save();
      const m = SEED.modules[mi];
      if (m.lessons.every((_, i) => state.learning.done[lessonKey(m.id, i)])) toast(`"${m.title}" модулийг дуусгалаа!`, 'success');
    }
    renderLearning(); lessonNav(1);
  }
  function renderLearnKb() {
    const q = $('learn-kb-search').value.trim();
    const items = q ? kbSearch(q).map(x => x.a) : state.kb.filter(a => a.verified !== false);
    $('learn-kb-list').innerHTML = items.map(a => `
      <div class="card p-4 space-y-2">
        ${a.photoUrl ? `<img src="${a.photoUrl}" alt="${esc(a.topic)}" loading="lazy" class="w-full max-h-56 object-cover rounded-xl border border-slate-200">` : ''}
        <div class="flex items-center justify-between gap-2"><span class="text-xs font-extrabold text-brand-800 bg-brand-50 px-2 py-0.5 rounded">${esc(a.crop)} • ${esc(a.category)}</span><span class="text-[11px] text-slate-400"><i class="fa-solid fa-circle-check text-brand-600 mr-1"></i>${esc(a.author)}</span></div>
        <h4 class="font-extrabold text-slate-900">${esc(a.topic)}</h4>
        <p class="text-sm text-slate-700"><strong>Шалтгаан:</strong> ${esc(a.cause)}</p>
        <p class="text-sm text-slate-700"><strong>Арга хэмжээ:</strong> ${esc(a.action)}</p>
      </div>`).join('') || `<div class="card p-6 text-center text-sm text-slate-500">Илэрц олдсонгүй. <a href="#chatbot" class="font-bold text-brand-700">Чатботоос асуух →</a></div>`;
  }
  function renderCert() {
    const done = Object.keys(state.learning.done).length, total = totalLessons(), best = state.learning.quizBest;
    const passed = best !== null && best >= 80, allDone = done >= total;
    $('learn-panel-cert').innerHTML = `
      <div class="card p-5 flex items-center gap-4">
        <div class="w-14 h-14 rounded-2xl bg-sky-100 text-sky-700 flex items-center justify-center text-2xl shrink-0"><i class="fa-solid fa-clipboard-question"></i></div>
        <div class="flex-1"><h3 class="font-extrabold text-slate-900">Мэдлэг шалгах тест</h3>
          <p class="text-xs text-slate-500">${SEED.quiz.length} асуулт • Тэнцэх босго 80%</p>
          ${best !== null ? `<div class="mt-2 flex items-center gap-2"><div class="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden"><div class="h-full ${passed ? 'bg-brand-500' : 'bg-amber-500'}" style="width:${best}%"></div></div><span class="text-xs font-bold">${best}%</span></div>` : ''}</div>
        <button onclick="App.startQuiz()" class="btn-primary px-4 py-2.5 text-sm shrink-0">${best === null ? 'Эхлэх' : 'Дахин өгөх'}</button>
      </div>
      <div class="card p-5 flex items-center gap-4 ${allDone && passed ? '' : 'opacity-80'}">
        <div class="w-14 h-14 rounded-2xl ${allDone && passed ? 'bg-amber-100 text-amber-600' : 'bg-slate-100 text-slate-400'} flex items-center justify-center text-2xl shrink-0"><i class="fa-solid ${allDone && passed ? 'fa-award' : 'fa-lock'}"></i></div>
        <div class="flex-1"><h3 class="font-extrabold text-slate-900">Гэрчилгээ авах</h3>
          <p class="text-xs text-slate-500">${allDone && passed ? 'Баяр хүргэе! Гэрчилгээгээ татаж аваарай.' : `Нөхцөл: бүх хичээл (${done}/${total}) ${allDone ? '✓' : ''} • тест ≥80% ${passed ? '✓' : ''}`}</p></div>
        <button onclick="App.showCert()" ${allDone && passed ? '' : 'disabled'} class="px-4 py-2.5 rounded-xl text-sm font-bold shrink-0 ${allDone && passed ? 'bg-amber-500 hover:bg-amber-600 text-slate-950' : 'bg-slate-200 text-slate-400 cursor-not-allowed'}">Гэрчилгээ</button>
      </div>`;
  }
  function startQuiz() { ui.quiz = { i: 0, correct: 0, picked: null }; showQuiz(); openModal('modal-quiz'); }
  function showQuiz() {
    const z = ui.quiz, Q = SEED.quiz;
    if (z.i >= Q.length) {
      const pct = Math.round(z.correct / Q.length * 100);
      state.learning.quizBest = Math.max(state.learning.quizBest ?? 0, pct); save();
      $('quiz-body').innerHTML = `
        <div class="text-center space-y-3 py-2">
          <div class="w-20 h-20 mx-auto rounded-full flex items-center justify-center text-4xl ${pct >= 80 ? 'bg-brand-100 text-brand-700' : 'bg-amber-100 text-amber-700'}"><i class="fa-solid ${pct >= 80 ? 'fa-trophy' : 'fa-rotate'}"></i></div>
          <h3 class="text-2xl font-extrabold">${pct}%</h3>
          <p class="text-sm text-slate-600">${Q.length} асуултаас ${z.correct}-д зөв хариулсан. ${pct >= 80 ? 'Та тэнцлээ!' : 'Хичээлээ давтаад дахин оролдоорой.'}</p>
          <div class="flex gap-2"><button onclick="App.closeModal('modal-quiz')" class="flex-1 py-3 rounded-xl bg-slate-100 font-bold text-sm">Хаах</button>
          <button onclick="App.startQuiz()" class="btn-primary flex-1 py-3 text-sm">Дахин өгөх</button></div>
        </div>`;
      renderLearning(); return;
    }
    const q = Q[z.i];
    $('quiz-body').innerHTML = `
      <div class="flex items-center justify-between"><span class="text-xs font-bold text-slate-500">Асуулт ${z.i + 1}/${Q.length}</span>
        <button onclick="App.closeModal('modal-quiz')" class="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-600" aria-label="Хаах"><i class="fa-solid fa-xmark"></i></button></div>
      <div class="h-1.5 bg-slate-100 rounded-full overflow-hidden"><div class="h-full bg-brand-500" style="width:${z.i / Q.length * 100}%"></div></div>
      <h3 class="text-lg font-extrabold text-slate-900">${q.q}</h3>
      <div class="space-y-2">${q.a.map((a, i) => {
        let cls = 'border-slate-200 hover:border-brand-400 hover:bg-brand-50';
        if (z.picked !== null) cls = i === q.c ? 'border-brand-600 bg-brand-50 text-brand-900' : i === z.picked ? 'border-red-400 bg-red-50 text-red-800' : 'border-slate-200 opacity-60';
        return `<button ${z.picked !== null ? 'disabled' : ''} onclick="App.answerQuiz(${i})" class="w-full text-left p-3.5 rounded-xl border-2 text-sm font-semibold transition ${cls}">${a}</button>`; }).join('')}</div>
      ${z.picked !== null ? `<button onclick="App.nextQuiz()" class="btn-primary w-full py-3 text-sm">${z.i + 1 < Q.length ? 'Дараагийн асуулт' : 'Үр дүн харах'}</button>` : ''}`;
  }
  function answerQuiz(i) { ui.quiz.picked = i; if (i === SEED.quiz[ui.quiz.i].c) ui.quiz.correct++; showQuiz(); }
  function nextQuiz() { ui.quiz.i++; ui.quiz.picked = null; showQuiz(); }
  function showCert() {
    $('cert-score').textContent = state.learning.quizBest + '%';
    $('cert-name').textContent = (Cloud.profile && Cloud.profile.full_name) || '';
    $('cert-date').textContent = new Date().toLocaleDateString('mn-MN');
    openModal('modal-cert');
  }
  function toggleLearningOffline(on) {
    state.learning.offline = on; save();
    if (on && navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage({ type: 'cache-all' });
    toast(on ? 'Сургалтын материал төхөөрөмж дээр хадгалагдлаа. Интернэтгүй үзэх боломжтой.' : 'Офлайн татах унтарлаа.', on ? 'success' : 'info');
  }

  // ------------------------------------------------------------ CHATBOT
  function chatGreeting() {
    return { role: 'bot', html: `Сайн байна уу${Cloud.profile && Cloud.profile.full_name ? ', ' + esc(Cloud.profile.full_name) : ''}! Би агрономичдын баталсан <strong>мэдлэгийн сангаас</strong> хариулна. Асуултаа бичих, зураг илгээх эсвэл дуугаар асуугаарай.`,
      chips: ['Навч шарлаад байна яах вэ?', 'Цагаан эрвээхэй устгах арга', 'Шөнө хүйтрэх гэж байна', 'Хэд хоног тутамд услах вэ?'] };
  }
  function renderChat() {
    if (!state.chat.length) state.chat.push(chatGreeting());
    $('chatbot-messages').innerHTML = state.chat.map((m, i) => bubble(m, i)).join('');
    scrollChat();
  }
  function bubble(m, i) {
    if (m.role === 'user') return `
      <div class="flex justify-end fade-in"><div class="bg-brand-600 text-white rounded-2xl rounded-tr-none p-3 text-sm font-medium max-w-[80%] shadow-sm space-y-2">
        ${m.photo ? `<img src="${m.photo}" alt="Илгээсэн зураг" class="rounded-xl max-h-48 w-full object-cover">` : ''}${m.text ? `<p>${esc(m.text)}</p>` : ''}</div></div>`;
    return `
      <div class="flex items-start gap-2.5 fade-in">
        <div class="w-8 h-8 rounded-lg bg-brand-600 text-white flex items-center justify-center text-xs shrink-0 mt-1"><i class="fa-solid fa-robot"></i></div>
        <div class="bg-white border border-slate-200 rounded-2xl rounded-tl-none p-3 text-sm text-slate-800 shadow-sm max-w-[85%] space-y-2">
          <div>${m.html}</div>
          ${m.chips ? `<div class="flex flex-wrap gap-1.5">${m.chips.map(c => `<button onclick="App.sendQuickChat(this.textContent)" class="chip">${esc(c)}</button>`).join('')}</div>` : ''}
          ${m.escalate && !m.escalated ? `<button onclick="App.escalateChat(${i})" class="bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold px-3 py-1.5 rounded-lg"><i class="fa-solid fa-user-doctor mr-1"></i>Зөвлөх рүү илгээх</button>` : ''}
          ${m.escalated ? '<span class="text-xs font-bold text-brand-700"><i class="fa-solid fa-check mr-1"></i>Зөвлөх рүү илгээгдсэн</span>' : ''}
        </div>
      </div>`;
  }
  function scrollChat() { const b = $('chatbot-messages'); b.scrollTop = b.scrollHeight; }
  function sendQuickChat(q) { $('chat-input').value = q; handleChatSubmit(); }

  async function attachChatPhoto(input) {
    const f = input.files && input.files[0]; if (!f) return;
    try {
      const { url, canvas } = await compressImage(f, 640, 0.7);
      ui.chatPhoto = { url, hint: analyzeLeafColors(canvas) };
      $('chat-photo-img').src = url; $('chat-photo-preview').classList.remove('hidden');
    } catch (e) { toast('Зургийг уншиж чадсангүй.', 'error'); }
    input.value = '';
  }
  function removeChatPhoto() { ui.chatPhoto = null; $('chat-photo-preview').classList.add('hidden'); }

  // Зургийн өнгөөр урьдчилсан таамаг (шар / хүрэн / цагаан толбо)
  function analyzeLeafColors(canvas) {
    try {
      const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
      let yellow = 0, brown = 0, white = 0, green = 0, n = 0;
      for (let i = 0; i < data.length; i += 16) {
        const r = data[i], g = data[i + 1], b = data[i + 2]; n++;
        if (r > 170 && g > 150 && b < 110 && Math.abs(r - g) < 70) yellow++;
        else if (r > 90 && r < 180 && g > 50 && g < 120 && b < 80 && r > g + 25) brown++;
        else if (r > 215 && g > 215 && b > 215) white++;
        else if (g > r + 15 && g > b + 15) green++;
      }
      const y = yellow / n, br = brown / n, w = white / n;
      if (br > 0.06) return 'brown'; if (y > 0.12) return 'yellow'; if (w > 0.08 && green / n > 0.2) return 'white';
    } catch (e) {}
    return null;
  }

  async function handleChatSubmit(e) {
    if (e) e.preventDefault();
    const input = $('chat-input'), text = input.value.trim(), photo = ui.chatPhoto;
    if (!text && !photo) return;
    state.chat.push({ role: 'user', text, photo: photo ? photo.url : null });
    input.value = ''; removeChatPhoto();
    renderChat();
    const box = $('chatbot-messages');
    box.insertAdjacentHTML('beforeend', `<div id="typing" class="flex items-start gap-2.5"><div class="w-8 h-8 rounded-lg bg-brand-600 text-white flex items-center justify-center text-xs shrink-0"><i class="fa-solid fa-robot"></i></div><div class="bg-white border border-slate-200 rounded-2xl rounded-tl-none px-4 py-3 typing"><span></span><span></span><span></span></div></div>`);
    scrollChat();

    let reply = null;
    if (state.settings.apiUrl && !isOffline()) reply = await remoteAnswer(text, photo);
    if (!reply) { await new Promise(r => setTimeout(r, 600)); reply = localAnswer(text, photo); }
    $('typing')?.remove();
    state.chat.push(reply);
    if (state.chat.length > 60) state.chat = state.chat.slice(-60);
    save(); renderChat();
  }

  function articleHtml(a, prefix) {
    return `${prefix ? `<p class="text-xs font-bold text-slate-500 mb-1">${prefix}</p>` : ''}
      <p class="font-extrabold text-slate-900">${esc(a.crop)} • ${esc(a.topic)}</p>
      <p class="mt-1"><strong>Шалтгаан:</strong> ${esc(a.cause)}</p>
      <p class="mt-1"><strong>Хийх зүйл:</strong> ${esc(a.action)}</p>
      <span class="text-[11px] text-brand-700 font-semibold mt-1.5 block"><i class="fa-solid fa-circle-check mr-1"></i>Эх сурвалж: ${esc(a.author)} (баталгаажсан)</span>`;
  }
  function localAnswer(text, photo) {
    const lower = text.toLowerCase();
    if (/^(сайн|сайхан|hi|hello|мэнд)/.test(lower) && text.length < 25)
      return { role: 'bot', html: 'Сайн байна уу! Хүлэмжийн ямар асуудал байна? Шинж тэмдгийг (навчны өнгө, толбо, хэзээнээс эхэлсэн) дэлгэрэнгүй бичвэл илүү зөв зөвлөнө.', chips: chatGreeting().chips };
    if (/баярлалаа|гоё|ойлголоо/.test(lower))
      return { role: 'bot', html: 'Танд амжилт хүсье! 5–7 хоногийн дараа үр дүнг надад эсвэл зөвлөхдөө хэлээрэй. 🌱' };
    if (/химийн|хор |хороор|пестицид|тун хэмжээ/.test(lower))
      return { role: 'bot', escalate: true, q: text, photo: photo && photo.url,
        html: 'Химийн бодисын сонголт, тун хэмжээг зөвхөн <strong>агрономич</strong> тогтооно — буруу хэрэглэвэл ургац, хүний эрүүл мэндэд хортой. Таны асуултыг зөвлөх рүү шилжүүлэх үү?' };

    const hits = text ? kbSearch(text) : [];
    if (hits.length) {
      const [best, second] = hits;
      return { role: 'bot', escalate: true, q: text, photo: photo && photo.url,
        html: articleHtml(best.a, 'Мэдлэгийн сангаас олдсон хариулт:') +
          (second && second.score >= best.score - 1 ? `<p class="mt-2 text-xs text-slate-500">Мөн холбоотой: <strong>${esc(second.a.topic)}</strong></p>` : '') +
          (photo ? '<p class="mt-2 text-xs text-slate-500">Зургийг тань зөвлөхөд хавсаргаж илгээх боломжтой.</p>' : '') +
          '<p class="mt-2 text-xs text-slate-500">3–5 хоногт сайжрахгүй бол зөвлөх рүү илгээгээрэй.</p>' };
    }
    if (photo && photo.hint) {
      const map = { yellow: 1, brown: 3, white: 5 };
      const a = state.kb.find(k => k.id === map[photo.hint]);
      if (a) return { role: 'bot', escalate: true, q: text || 'Зураг илгээсэн (тайлбаргүй)', photo: photo.url,
        html: `<p class="text-xs font-bold text-amber-700 mb-1"><i class="fa-solid fa-triangle-exclamation mr-1"></i>Зургийн өнгөөр гаргасан урьдчилсан таамаг — баталгаагүй</p>` + articleHtml(a, '') +
          '<p class="mt-2 text-xs text-slate-500">Зөв оношлохын тулд зургийг зөвлөх рүү илгээхийг зөвлөж байна.</p>' };
    }
    if (photo) return { role: 'bot', escalate: true, q: text || 'Зураг илгээсэн (тайлбаргүй)', photo: photo.url,
      html: 'Зургийг хүлээн авлаа. Зургаар л бүрэн оношлох боломжгүй тул шинж тэмдгийг (аль навч, ямар өнгө, хэзээнээс) бичнэ үү, эсвэл зургийг шууд <strong>зөвлөх рүү</strong> илгээгээрэй.' };
    return { role: 'bot', escalate: true, q: text,
      html: 'Уучлаарай, энэ асуултад баталгаажсан мэдлэгийн сангаас итгэлтэй хариулт олдсонгүй. Таны асуултыг <strong>зөвлөх Г. Сарантуяа</strong> руу шилжүүлэх үү? Ихэвчлэн 2–3 цагт хариулдаг.' };
  }
  async function remoteAnswer(text, photo) {
    try {
      const ctx = kbSearch(text).slice(0, 3).map(x => x.a);
      const res = await fetch(state.settings.apiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: text, hasPhoto: !!photo, context: ctx,
          history: state.chat.slice(-8).map(m => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.text || (m.html || '').replace(/<[^>]+>/g, ' ') })) }) });
      if (!res.ok) throw new Error(res.status);
      const data = await res.json();
      if (!data.answer) throw new Error('empty');
      return { role: 'bot', escalate: true, q: text, photo: photo && photo.url, html: nl2br(data.answer) + '<span class="text-[11px] text-violet-700 font-semibold mt-1.5 block"><i class="fa-solid fa-wand-magic-sparkles mr-1"></i>Claude AI</span>' };
    } catch (e) {
      toast('AI сервертэй холбогдож чадсангүй — мэдлэгийн сангаас хариулж байна.', 'warning');
      return null;
    }
  }
  function escalateChat(i) {
    const m = state.chat[i]; if (!m) return;
    const q = m.q || [...state.chat.slice(0, i)].reverse().find(x => x.role === 'user')?.text || 'Чатботоос шилжүүлсэн асуулт';
    newRequest(q, 'Өвчин, хортон', m.photo, 'chatbot');
    m.escalated = true; save(); renderChat();
  }
  function clearChat() { state.chat = []; save(); renderChat(); }
  function chatVoice() {
    const mic = $('chat-mic');
    if (ui.recognizing) { ui.recognizing.stop(); return; }
    const rec = speechRecognizer(t => { $('chat-input').value = t; handleChatSubmit(); },
      () => { ui.recognizing = null; mic.classList.remove('bg-red-100', 'text-red-600'); });
    if (!rec) { toast('Энэ хөтөч дуу таних боломжгүй. Chrome хөтөч ашиглана уу.', 'info'); return; }
    try { rec.start(); ui.recognizing = rec; mic.classList.add('bg-red-100', 'text-red-600'); toast('Сонсож байна... ярина уу.', 'info'); }
    catch (e) { toast('Микрофон ашиглах боломжгүй байна.', 'error'); }
  }
  function saveChatSettings() {
    const v = $('chat-api-url').value.trim();
    if (v && !/^https?:\/\//.test(v)) { toast('Хаяг http(s):// -ээр эхлэх ёстой.', 'error'); return; }
    state.settings.apiUrl = v; save(); closeModal('modal-chat-settings');
    toast(v ? 'Claude AI сервер холбогдлоо.' : 'Мэдлэгийн сангийн горимд шилжлээ.', 'success');
  }

  // ------------------------------------------------------------ PWA
  let deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); deferredPrompt = e;
    const b = $('install-btn'); b.classList.remove('hidden'); b.classList.add('flex');
  });
  function initPwa() {
    $('install-btn').onclick = async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt = null;
      $('install-btn').classList.add('hidden');
    };
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      // Шинэ хувилбар суухад хуудсыг нэг удаа автоматаар шинэчилнэ
      const hadController = !!navigator.serviceWorker.controller;
      let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
      navigator.serviceWorker.register('sw.js').then(r => r.update()).catch(() => {});
    }
  }

  // ------------------------------------------------------------ INIT
  async function init() {
    $('chat-api-url').value = state.settings.apiUrl || '';
    initPwa(); updateOfflineUi(); renderHero(); loadSiteImages();
    try { if (await Cloud.loadProfile()) await refreshData(); }
    catch (err) { toast('Сервертэй холбогдож чадсангүй: ' + err.message, 'error'); }
    window.addEventListener('hashchange', route);
    // Өөр табаас нэвтрэх/гарах үед
    Cloud.client.auth.onAuthStateChange((ev) => {
      if (ev === 'SIGNED_OUT' && getSession()) { Cloud.loadProfile().then(route); }
    });
    window.addEventListener('focus', () => { if (getSession() && ['owner', 'advisor', 'agronomist', 'admin'].includes(ui.route)) refreshData().then(render);
      else if (ui.route === 'sysadmin') refreshSysadmin(true); });
    route();
    // Цаг тутам "x минутын өмнө" шинэчлэх
    setInterval(() => { if (!document.querySelector('.modal.flex') && ['owner', 'advisor'].includes(ui.route)) render(); }, 60000);
  }
  document.addEventListener('DOMContentLoaded', init);

  return {
    toast, openModal, closeModal, toggleOffline, login, logout, toggleUserMenu, sendFeedback, toggleTask, toggleOwnerTab, uploadSiteImage, removeSiteImage, suggestKbFromRequest, attachKbPhoto, clearKbPhoto, setPostKind, attachPostPhoto, clearPostPhoto, submitPost, deletePost, toggleOwnerRegister, toggleStaffRegister,
    refreshSysadmin, renderSaUsers, saApprove, saSetRole, saBlock, saEdit, saveSaEdit,
    switchOwnerTab, rateAdvice, attachRequestPhoto, toggleVoiceRecord, submitNewAdviceRequest, addHarvest, deleteHarvest,
    filterAdvisor, selectAdvisorRequest, forwardToAgronomist, sendFinalAdvice, useKbSuggestion, openInspection, submitInspection,
    submitAgronomistOpinion, insertText, renderAgroKb, setKbCat, openKbEditor, saveKb, deleteKb,
    selectSoum, sendAlert, exportCsv,
    switchLearnTab, openLesson, lessonNav, completeLesson, renderLearnKb, startQuiz, answerQuiz, nextQuiz, showCert, toggleLearningOffline,
    sendQuickChat, handleChatSubmit, attachChatPhoto, removeChatPhoto, escalateChat, clearChat, chatVoice, saveChatSettings,
    _state: () => state, _kbSearch: kbSearch
  };
})();
