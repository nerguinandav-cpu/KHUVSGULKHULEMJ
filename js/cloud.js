/* Хөвсгөл Хүлэмж — Supabase-тэй холбогдох давхарга.
   Нийтийн (publishable) түлхүүр нь хөтөч дээр байж болно: өгөгдлийг RLS хамгаална. */
'use strict';

const CLOUD_CONFIG = {
  url: 'https://svibouapdllmshswtlhj.supabase.co',
  key: 'sb_publishable_DsKvUvOAlSYNpQkdJD6iNQ_o6gVthBn',
  // Эрхлэгч утасны дугаараар нэвтэрнэ. Supabase-д дотоод имэйл хэлбэрээр хадгална.
  phoneDomain: 'phone.khuvsgul-hulemj.mn'
};

const Cloud = (() => {
  const sb = window.supabase.createClient(CLOUD_CONFIG.url, CLOUD_CONFIG.key, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'khh-auth' }
  });
  let profile = null;

  const ms = (t) => (t ? new Date(t).getTime() : Date.now());
  const phoneEmail = (phone) => `${String(phone).replace(/\D/g, '')}@${CLOUD_CONFIG.phoneDomain}`;
  const pinPassword = (pin) => `khh-${pin}`;  // Supabase 6+ тэмдэгт шаарддаг

  // --------------------------------------------------------- ХӨРВҮҮЛЭГЧ (DB ⇄ апп)
  const fromReq = (r) => ({
    id: Number(r.id), code: r.code || '', owner: r.owner_name || '', soum: r.soum || '', phone: r.phone || '',
    channel: r.channel, category: r.category, status: r.status, createdAt: ms(r.created_at), text: r.text,
    photoUrl: r.photo_url || '', internalNote: r.internal_note || '', expertOpinion: r.expert_opinion || '',
    finalAdvice: r.final_advice || '', helpful: r.helpful ?? null
  });
  const fromHarvest = (h) => ({ id: Number(h.id), crop: h.crop, date: h.date, kg: Number(h.kg), sold: Number(h.sold) });
  const fromInsp = (i) => ({ id: Number(i.id), code: i.code, status: i.status, note: i.note, gps: i.gps, at: ms(i.created_at), synced: true });
  const fromAlert = (a) => ({ id: Number(a.id), type: a.type, soum: a.soum, text: a.text, at: ms(a.created_at) });
  const fromKb = (k) => ({ id: Number(k.id), crop: k.crop, category: k.category, topic: k.topic, cause: k.cause, action: k.action,
    tags: k.tags || [], author: k.author, verified: k.verified, createdAt: ms(k.created_at),
    photoUrl: k.photo_url || '', suggestedBy: k.suggested_by || '', sourceRequest: k.source_request ? Number(k.source_request) : null });
  const fromBoard = (b) => ({ id: Number(b.id), kind: b.kind, title: b.title, body: b.body, crop: b.crop,
    price: b.price === null ? null : Number(b.price), place: b.place, phone: b.phone, eventDate: b.event_date,
    author: b.author, photoUrl: b.photo_url || '', mine: b.created_by === (profile && profile.id), at: ms(b.created_at) });
  const toKb = (k) => ({ id: k.id, crop: k.crop, category: k.category || '', topic: k.topic, cause: k.cause || '', action: k.action || '',
    tags: k.tags || [], author: k.author || '', verified: k.verified !== false,
    ...(k.photoUrl !== undefined ? { photo_url: k.photoUrl || '' } : {}),
    ...(k.suggestedBy ? { suggested_by: k.suggestedBy } : {}), ...(k.sourceRequest ? { source_request: k.sourceRequest } : {}) });

  function check({ data, error }) {
    if (error) throw new Error(error.message || 'Сервертэй холбогдож чадсангүй');
    return data;
  }
  const newId = () => Date.now() * 1000 + Math.floor(Math.random() * 1000);

  // --------------------------------------------------------- НЭВТРЭЛТ
  async function loadProfile() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { profile = null; return null; }
    const { data, error } = await sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
    if (error) throw new Error(error.message);
    profile = data || null;
    return profile;
  }
  async function signInOwner(phone, pin) {
    check(await sb.auth.signInWithPassword({ email: phoneEmail(phone), password: pinPassword(pin) }));
    return loadProfile();
  }
  async function signUpOwner(phone, pin, fullName, soum) {
    const digits = String(phone).replace(/\D/g, '');
    const res = check(await sb.auth.signUp({ email: phoneEmail(digits), password: pinPassword(pin),
      options: { data: { full_name: fullName, phone: digits, soum } } }));
    if (!res.session) throw new Error('Бүртгэл үүссэн ч нэвтэрч чадсангүй. Supabase-ийн «Confirm email» тохиргоог унтраана уу.');
    return loadProfile();
  }
  async function signUpStaff(email, password, fullName, role) {
    const res = check(await sb.auth.signUp({ email: email.trim(), password,
      options: { data: { full_name: fullName, staff_request: role } } }));
    if (!res.session) throw new Error('Бүртгэл үүссэн ч нэвтэрч чадсангүй.');
    return loadProfile();
  }
  async function signInStaff(email, password) {
    check(await sb.auth.signInWithPassword({ email: email.trim(), password }));
    return loadProfile();
  }
  async function signOut() { await sb.auth.signOut(); profile = null; }

  // --------------------------------------------------------- АЧААЛАХ
  async function loadAll(role) {
    const out = {};
    const q = (t, sel = '*') => sb.from(t).select(sel).order('created_at', { ascending: false }).limit(500);
    const jobs = [q('kb').then(r => { out.kb = check(r).map(fromKb); }),
                  q('alerts').limit(20).then(r => { out.alerts = check(r).map(fromAlert); })];
    if (role === 'agronomist') {
      jobs.push(q('expert_cases').then(r => { out.requests = check(r).map(fromReq); }));
    } else {
      jobs.push(q('requests').then(r => { out.requests = check(r).map(fromReq); }));
    }
    // Самбар, зөвлөх: хүснэгт/функц хараахан үүсээгүй бол апп эвдрэхгүй, зүгээр хоосон харагдана
    jobs.push(q('board').limit(200).then(r => { out.board = r.error ? [] : r.data.map(fromBoard); }, () => { out.board = []; }));
    if (role === 'owner') jobs.push(sb.rpc('my_advisors').then(r => { out.advisors = r.error ? [] : (r.data || []); }, () => { out.advisors = []; }));
    if (role === 'owner' || role === 'admin') jobs.push(q('harvests').then(r => { out.harvests = check(r).map(fromHarvest); }));
    if (role === 'advisor' || role === 'admin') jobs.push(q('inspections').then(r => { out.inspections = check(r).map(fromInsp); }));
    await Promise.all(jobs);
    return out;
  }

  // --------------------------------------------------------- БИЧИХ
  const api = {
    async addRequest(r) {
      const row = check(await sb.from('requests').insert({ id: r.id, text: r.text, category: r.category, channel: r.channel,
        photo_url: r.photoUrl || '', internal_note: r.internalNote || '', code: r.code || '', owner_name: r.owner || '',
        soum: r.soum || '', phone: r.phone || '' }).select().single());
      return fromReq(row);
    },
    async updateRequest(id, patch) {
      const map = { status: 'status', internalNote: 'internal_note', finalAdvice: 'final_advice', helpful: 'helpful' };
      const p = {}; Object.keys(patch).forEach(k => { if (map[k]) p[map[k]] = patch[k]; });
      check(await sb.from('requests').update(p).eq('id', id));
    },
    async rateRequest(id, helpful) { check(await sb.rpc('rate_request', { p_id: id, p_helpful: helpful })); },
    async expertOpinion(id, text) { check(await sb.rpc('submit_expert_opinion', { p_id: id, p_opinion: text })); },
    async addHarvest(h) { check(await sb.from('harvests').insert({ id: h.id, crop: h.crop, date: h.date, kg: h.kg, sold: h.sold })); },
    async deleteHarvest(id) { check(await sb.from('harvests').delete().eq('id', id)); },
    async addInspection(i) { check(await sb.from('inspections').insert({ id: i.id, code: i.code, status: i.status, note: i.note, gps: i.gps })); },
    async addAlert(a) { check(await sb.from('alerts').insert({ id: a.id, type: a.type, soum: a.soum, text: a.text })); },
    async addBoard(b) {
      const row = check(await sb.from('board').insert({ id: b.id, kind: b.kind, title: b.title || '', body: b.body || '', crop: b.crop || '',
        price: b.price ?? null, place: b.place || '', phone: b.phone || '', event_date: b.eventDate || null, author: b.author || '', photo_url: b.photoUrl || '' }).select().single());
      return fromBoard(row);
    },
    async deleteBoard(id) { check(await sb.from('board').delete().eq('id', id)); },
    // Сайтын зураг: нэвтрээгүй үед ч уншина
    async loadSiteImages() {
      const r = await sb.from('site_images').select('key, photo_url');
      if (r.error) return null;
      return Object.fromEntries(r.data.filter(x => x.photo_url).map(x => [x.key, x.photo_url]));
    },
    async setSiteImage(key, url) {
      check(await sb.from('site_images').upsert({ key, photo_url: url, updated_by: (profile && profile.full_name) || '', updated_at: new Date().toISOString() }));
    },
    async removeSiteImage(key) { check(await sb.from('site_images').delete().eq('key', key)); },
    async saveKb(k) { check(await sb.from('kb').upsert(toKb(k))); },
    async deleteKb(id) { check(await sb.from('kb').delete().eq('id', id)); },
    // Системийн админ
    async adminUsers() { return check(await sb.rpc('admin_list_users')) || []; },
    async adminStats() { return check(await sb.rpc('admin_stats')) || {}; },
    async adminSetRole(id, role) { check(await sb.rpc('admin_set_role', { p_id: id, p_role: role })); },
    async adminSetBlocked(id, blocked) { check(await sb.rpc('admin_set_blocked', { p_id: id, p_blocked: blocked })); },
    async adminUpdateProfile(id, name, phone, soum) { check(await sb.rpc('admin_update_profile', { p_id: id, p_name: name, p_phone: phone, p_soum: soum })); }
  };

  return {
    client: sb, newId, loadProfile, signInOwner, signUpOwner, signUpStaff, signInStaff, signOut, loadAll,
    get profile() { return profile; }, ...api
  };
})();
