/* Интерфейс AKARI: маршруты, экраны и действия. Все данные приходят с сервера через S и api(). */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const DAY_MS = 86400000;
const plural = n => (n % 10 === 1 && n % 100 !== 11) ? 'место' : ([2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100)) ? 'места' : 'мест';
const seatsText = e => e.free > 0 ? (lang === 'en' ? `${e.free} seats left` : `Осталось ${e.free} ${plural(e.free)}`) : tr('noSeats');
const priceText = p => p ? Number(p).toLocaleString('ru-RU') + ' ₽' : '0 ₽';
const dateText = s => new Date(s + 'T00:00:00').toLocaleDateString(lang === 'en' ? 'en-GB' : 'ru-RU', {day: 'numeric', month: 'long', year: 'numeric'});
const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const yandexUrl = text => 'https://yandex.ru/maps/?text=' + encodeURIComponent(text);
const startsSoon = e => { const d = e.startsAt - Date.now(); return d <= DAY_MS && d > 0; };
const isEnded = e => e.endsAt <= Date.now();
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Состояние экрана (не серверное) */
let currentId = null, previewId = null, feedFocus = null, previousPage = null;
let editId = null, venuePick = null, platformPick = null, afterAuth = '';
let calY = new Date().getFullYear(), calM = new Date().getMonth(), calSel = null;
let region = 'all', filt = {from: '', to: '', avail: 'all', price: 'all', ltype: 'all'};
let newsFilter = 'all', factIdx = -1, quizRun = null, adminMode = false, admTab = 'types';
let rosters = {}, rosterPending = new Set(), akariRun = 0;
let qbDraft = null, qbSeq = 0;
const QB_MAX_Q = 10;
const QB_COLORS = ['amber', 'aqua', 'bubblegum', 'lime', 'mint', 'pink'];
const QB_KEYS = ['japan', 'china', 'india', 'thailand', 'indonesia', 'south-korea'];
const LT_ORDER_FILTER = 'all';

/* Удобные выборки */
const startMs = e => e.startsAt;
const canCreateNow = () => !!S.me && (S.organizerMin === 0 || S.stats.visited >= S.organizerMin);

/* Уведомления и ошибки */
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(t._t); t._t = setTimeout(() => { t.hidden = true; }, 2600);
}
async function run(action, okMsg) {
  try {
    const result = await action();
    if (okMsg) toast(okMsg);
    await refresh();
    return result;
  } catch (err) {
    toast(err.message);
    return null;
  }
}
/* Перечитать состояние с сервера и перерисовать открытый экран */
async function refresh() {
  await loadState();
  rosters = {};
  renderHeader();
  renderCurrent();
}

/* Маршруты */
const VIEW_OF = {index:'index', communities:'communities', event:'event', create:'create', cabinet:'cabinet', saved:'saved', quizzes:'quizzes', admin:'admin', login:'auth', register:'auth'};
function currentView() {
  const cur = $$('[data-view]').find(s => !s.hidden);
  return cur ? cur.dataset.view : '';
}
function route() {
  let h = location.hash.slice(1) || 'index';
  if (!VIEW_OF[h]) h = 'index';
  if (h === 'admin' && !S.isAdmin) { toast(tr('adminRole')); location.hash = 'index'; return; }
  if ((h === 'cabinet' || h === 'saved' || h === 'create') && !S.me) {
    afterAuth = '#' + h;
    toast(h === 'cabinet' ? 'Войдите, чтобы открыть личный кабинет' : 'Войдите в аккаунт, чтобы продолжить');
    location.hash = 'login';
    return;
  }
  if ((h === 'login' || h === 'register') && S.me) { location.hash = 'cabinet'; return; }
  const view = VIEW_OF[h];
  renderHeader();
  $$('[data-view]').forEach(s => { s.hidden = s.dataset.view !== view; });
  if (view === 'auth') renderAuth(h === 'login' ? 'login' : 'register');
  if (view === 'index') { runAkari(); renderUpcoming(); renderNews(); showFact(); }
  if (view === 'communities') renderCatalog();
  if (view === 'event') renderEvent();
  if (view === 'cabinet') {
    const now = new Date(); calY = now.getFullYear(); calM = now.getMonth(); calSel = null;
    renderCabinet();
  }
  if (view === 'saved') renderSaved();
  if (view === 'quizzes') renderQuizzes();
  if (view === 'admin') renderAdmin();
  if (view === 'create') { editId = editId && eventById(editId) ? editId : null; fillForm(editId ? eventById(editId) : null); }
  if (view !== 'create') editId = null;
  $$('[data-nav]').forEach(a => a.classList.toggle('is-active', a.dataset.nav === h));
  window.scrollTo(0, 0);
}
/* Перерисовка открытого экрана без сброса полей форм */
function renderCurrent() {
  const v = currentView();
  if (v === 'index') { renderUpcoming(); renderNews(); }
  if (v === 'communities') renderCatalog();
  if (v === 'event') renderEvent();
  if (v === 'cabinet') renderCabinet();
  if (v === 'saved') renderSaved();
  if (v === 'quizzes') renderQuizzes();
  if (v === 'admin') renderAdmin();
  if (v === 'create') renderCreateAccess();
  if (v === 'auth') { /* форма не перерисовывается, чтобы не стирать ввод */ }
}

/* Шапка: вход, выход, языки, админ-режим */
function renderHeader() {
  $$('.guest-only').forEach(el => { el.hidden = !!S.me; });
  $$('.auth-only').forEach(el => { el.hidden = !S.me; });
  const admin = $('#adminToggle');
  admin.hidden = !S.isAdmin;
  admin.textContent = adminMode ? 'Админ-режим: ВКЛ' : 'Админ-режим: ВЫКЛ';
  admin.setAttribute('aria-pressed', String(adminMode));
  $$('[data-lang]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
}
function applyLang() {
  document.documentElement.lang = lang;
  $$('[data-i18n]').forEach(el => { el.innerHTML = tr(el.dataset.i18n); });
  $$('[data-i18n-ph]').forEach(el => { el.placeholder = tr(el.dataset.i18nPh); });
  renderRegionPills();
  renderLtypeFilter();
  renderCreateOptions();
  renderHeader();
  renderCurrent();
  if (currentView() === 'auth') renderAuth(location.hash === '#register' ? 'register' : 'login');
}
function setLang(l) {
  lang = l;
  try { localStorage.setItem('akari-lang', l); } catch (e) { /* хранилище недоступно */ }
  applyLang();
}

/* Карточка мероприятия (общая для каталога, главной, закладок, календаря) */
function locBadge(e) {
  if (e.online) return `<span class="tag">${tr('online')}${e.onlinePlatform ? ' · ' + esc(e.onlinePlatform) : ''}</span>`;
  const p = e.partnerId ? partnerById(e.partnerId) : null;
  return p ? `<span class="tag">${tr('partnerAkari')} · ${esc(p.name)}</span>` : '';
}
function availBadge(e) {
  if (isEnded(e)) return `<span class="status status--closed">${tr('closedEv')}</span>`;
  return e.bookingOpen
    ? `<span class="status status--open">${tr('open')}</span>`
    : `<span class="status status--closed">${tr('closedFull')}</span>`;
}
function card(e) {
  const on = !!S.me && e.isSaved;
  return `<div class="card ev" data-open="${e.id}">
    <div class="ph ph--${e.color}" style="aspect-ratio:4/3">${cover(e.region, e.color)}<button class="bm ${on ? 'is-on' : ''}" type="button" data-save="${e.id}" aria-pressed="${on}" aria-label="${on ? 'Убрать из сохраненных' : 'Сохранить'}">${on ? '♥' : '♡'}</button></div>
    <div class="ev__body">
      <div class="ev__top"><span class="badge">${priceText(e.price)}</span><span class="muted" style="font-size:13px">${esc(regName(e.region))}</span></div>
      <h3>${esc(e.title)}</h3>
      <p class="meta">${dateText(e.date)}, ${e.from}–${e.to}</p>
      <p class="meta">${seatsText(e)} · ${e.count}/${e.seats}</p>
      ${locBadge(e)}
      ${availBadge(e)}
      <p class="meta">${e.tags.map(t => '#' + esc(t)).join(' ')}</p>
    </div></div>`;
}

/* Открытие карточки: запоминаем экран, с которого пришли */
function openEvent(id) {
  currentId = id;
  const here = location.hash.slice(1) || 'index';
  if (here !== 'event') previousPage = here;
  if (location.hash === '#event') route(); else location.hash = 'event';
}

/* Главная: ближайшие записи (только для вошедших) */
function renderUpcoming() {
  const sec = $('#upcomingSec');
  sec.hidden = !S.me;
  if (!S.me) return;
  const list = S.events.filter(e => e.isRegistered && e.startsAt > Date.now()).sort((a, b) => a.startsAt - b.startsAt).slice(0, 3);
  $('#upcomingList').innerHTML = list.length
    ? list.map(e => `<div class="upc-item">
        <div class="upc-date">${dateText(e.date)}<br><span class="muted" style="font-weight:500;font-size:13px">${e.from}</span></div>
        <div style="display:grid;gap:6px;min-width:0">
          <h3>${esc(e.title)}</h3>
          <p class="muted" style="font-size:13px">${esc(e.place)}</p>
          <div class="row" style="gap:8px">
            <button class="btn" type="button" data-ticket="${e.id}" style="min-height:36px;padding:0 14px">Открыть билет</button>
            <a class="btn" href="#cabinet" style="min-height:36px;padding:0 14px">${tr('cabinetLink')}</a>
          </div>
        </div></div>`).join('')
    : `<p class="empty" style="grid-column:1/-1">${tr('upcomingEmpty')}</p>`;
}

/* Новости и факты из базы */
function renderNews() {
  const news = S.content.filter(c => c.kind === 'partner' || c.kind === 'culture');
  const list = news.filter(n => newsFilter === 'all' || n.kind === newsFilter);
  $('#newsTrack').innerHTML = list.map(n => `<article class="card news-card">
      <div class="ph ph--${n.color}">${cover(n.key, n.color)}</div>
      <div class="news__body">
        <div class="row" style="gap:6px"><span class="badge badge--${n.kind}">${n.kind === 'culture' ? tr('tabCulture') : tr('tabPartners')}</span><span class="tag">${esc(n.tag)}</span></div>
        <h3>${esc(n.title)}</h3>
        <p>${esc(n.body)}</p>
      </div></article>`).join('');
  $$('#newsTabs [data-news]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.news === newsFilter)));
  $('#newsTrack').scrollLeft = 0;
}
function showFact() {
  const facts = S.content.filter(c => c.kind === 'fact');
  if (!facts.length) return;
  let n;
  do { n = Math.floor(Math.random() * facts.length); } while (n === factIdx && facts.length > 1);
  factIdx = n;
  const f = facts[n];
  $('#factArt').innerHTML = cover(f.key, f.color);
  $('#factTag').textContent = f.tag;
  $('#factText').textContent = f.body;
}

/* Лантерна и карусель афиш на главной */
const shuffle = a => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const posterHTML = e => `<div class="ph ph--${e.color}">${cover(e.region, e.color)}<span>${esc(e.title)}</span></div>`;
const slots = () => [...$$('#sideLeft .slot'), ...$$('#sideRight .slot')];
function fillSlot(slot, e) { slot.innerHTML = card(e); slot.classList.remove('is-in'); void slot.offsetWidth; slot.classList.add('is-in'); }
const PICK_POS = [[36, 38], [64, 38], [36, 66], [64, 66]];
// Телефон: после вращения шест плавно угасает, карточки свободно расходятся по экрану.
async function runAkari() {
  const run_ = ++akariRun;
  const ring = $('#ring'), lantern = $('#lantern');
  const pool = shuffle(S.events.filter(e => e.bookingOpen && !isEnded(e)));
  if (!pool.length) {
    ring.innerHTML = ''; lantern.classList.remove('is-on');
    slots().forEach(s => { s.innerHTML = ''; s.classList.remove('is-in'); });
    toast('Сейчас нет открытых мероприятий');
    return;
  }
  const items = Array.from({length: 10}, (_, i) => pool[i % pool.length]);
  ring.innerHTML = items.map((e, i) => `<div class="ring__item" data-open="${e.id}" style="--a:${i * 36}deg">${posterHTML(e)}</div>`).join('');
  slots().forEach(s => { s.innerHTML = ''; s.classList.remove('is-in'); });
  const front = [...items.keys()].sort((a, b) => Math.cos(b * 36 * Math.PI / 180) - Math.cos(a * 36 * Math.PI / 180)).slice(0, 4);
  const picks = front.map(i => items[i]);
  if (reduceMotion) { ring.innerHTML = ''; lantern.classList.remove('is-on'); slots().forEach((s, k) => picks[k] && fillSlot(s, picks[k])); return; }
  lantern.classList.add('is-on');
  const spin = ring.animate([{transform: 'rotateY(0deg)'}, {transform: 'rotateY(720deg)'}], {duration: 2600, easing: 'cubic-bezier(.2,.7,.2,1)'});
  lantern.animate([{transform: 'rotateY(0deg)'}, {transform: 'rotateY(1080deg)'}], {duration: 2600, easing: 'ease-in-out'});
  await spin.finished.catch(() => {});
  if (run_ !== akariRun) return;
  const ringEls = $$('.ring__item', ring);
  const flights = front.map((idx, k) => {
    const from = ringEls[idx].getBoundingClientRect();
    const to = slots()[k].getBoundingClientRect();
    const c = document.createElement('div');
    c.className = 'fly';
    c.style.cssText = `left:${from.left}px;top:${from.top}px;width:${from.width}px;height:${from.height}px`;
    c.innerHTML = posterHTML(picks[k]);
    document.body.appendChild(c);
    const anim = c.animate([
      {transform: 'translate(0px,0px) scale(1,1)'},
      {transform: `translate(${to.left - from.left}px,${to.top - from.top}px) scale(${to.width / from.width},${to.height / from.height})`}
    ], {duration: 900, delay: k * 140, easing: 'cubic-bezier(.3,.8,.3,1)', fill: 'forwards'});
    return {c, anim};
  });
  const ringFade = ring.animate([{opacity: 1}, {opacity: 0}], {duration: 500, fill: 'forwards'});
  lantern.classList.remove('is-on');
  await Promise.all([ringFade.finished, ...flights.map(f => f.anim.finished)]).catch(() => {});
  flights.forEach(f => f.c.remove());
  ringFade.cancel();
  ring.innerHTML = '';
  if (run_ !== akariRun) return;
  flights.forEach((f, k) => fillSlot(slots()[k], picks[k]));
}

/* Каталог */
function passes(e) {
  if (region !== 'all' && e.region !== region) return false;
  if (filt.from && e.date < filt.from) return false;
  if (filt.to && e.date > filt.to) return false;
  if (filt.avail === 'free' && !e.bookingOpen) return false;
  if (filt.avail === 'full' && e.bookingOpen) return false;
  if (filt.price === 'free' && e.price > 0) return false;
  if (filt.price === 'paid' && e.price === 0) return false;
  if (filt.ltype !== LT_ORDER_FILTER && e.venueType !== filt.ltype) return false;
  return true;
}
function renderCatalog() {
  const focusId = feedFocus; feedFocus = null;
  const list = S.events.filter(passes);
  const fi = list.findIndex(e => e.id === focusId);
  if (fi > 0) list.unshift(...list.splice(fi, 1));
  $('#catCount').textContent = `${tr('found')}: ${list.length} · ${tr('moscow')}` + (fi >= 0 ? ` · ${tr('feedFrom')}` : '');
  $('#catGrid').innerHTML = list.length ? list.map(card).join('') : `<p class="empty" style="grid-column:1/-1">${tr('nothingFound')}</p>`;
  $$('#regionPills [data-region]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.region === region)));
}
function renderRegionPills() {
  $('#regionPills').innerHTML = `<button class="pill" type="button" data-region="all" aria-pressed="${region === 'all'}">${tr('allRegions')}</button>` +
    S.regions.map(r => `<button class="pill" type="button" data-region="${r.code}" aria-pressed="${region === r.code}">${esc(regName(r.code))}</button>`).join('');
}
function renderLtypeFilter() {
  const cur = filt.ltype;
  $('#ltypeFilter').innerHTML = `<label><input type="radio" name="ltype" value="all" ${cur === 'all' ? 'checked' : ''}>${tr('allTypes')}</label>` +
    S.venueTypes.map(t => `<label><input type="radio" name="ltype" value="${t.code}" ${cur === t.code ? 'checked' : ''}>${esc(ltLabel(t.code))}</label>`).join('');
}

/* Карточка мероприятия */
function renderEvent() {
  const e = eventById(currentId) || S.events[0];
  if (!e) { location.hash = 'communities'; return; }
  currentId = e.id;
  $('#evTags').innerHTML = `<span class="pill pill--static">${esc(regName(e.region))}</span>` + e.tags.map(t => `<span class="tag">#${esc(t)}</span>`).join(' ');
  const poster = $('#evPoster');
  poster.className = `ph ph--${e.color} event__poster`;
  poster.querySelectorAll('svg.art').forEach(s => s.remove());
  poster.insertAdjacentHTML('afterbegin', cover(e.region, e.color));
  $('#evDesc').textContent = e.description || '';
  $('#evTitle').textContent = e.title;
  const p = e.partnerId ? partnerById(e.partnerId) : null;
  $('#evPartnerLbl').hidden = !p;
  $('#evPartner').hidden = !p;
  $('#evPartner').textContent = p ? p.name : '';
  $('#evPlace').textContent = e.online ? `${tr('online')}${e.onlinePlatform ? ' · ' + e.onlinePlatform : ''}` : e.place;
  $('#evPrice').textContent = priceText(e.price);
  $('#evDate').textContent = dateText(e.date);
  $('#evTime').textContent = `${e.from}–${e.to}`;
  $('#evOrg').textContent = e.organizer || '';
  $('#evFree').textContent = isEnded(e) ? tr('closedEv') : e.bookingOpen ? tr('open') + ' · ' + seatsText(e) : tr('closedFull');
  $('#evSeats').textContent = `${e.count}/${e.seats}`;
  const btn = $('#evBtn');
  const note = $('#evNote');
  btn.hidden = e.isOwner;
  if (isEnded(e)) { btn.hidden = false; btn.textContent = tr('closedEv'); btn.disabled = true; note.textContent = ''; }
  else if (e.isOwner) { note.innerHTML = `<span class="badge">${tr('ownerHint')}</span>`; }
  else if (e.isRegistered) {
    btn.textContent = tr('cancelBook');
    btn.disabled = !e.canCancel;
    note.textContent = e.canCancel ? tr('cancelHint') : tr('cancelLocked');
  } else if (e.bookingOpen) {
    btn.textContent = S.me ? tr('joinBtn') : tr('loginToJoin');
    btn.disabled = false;
    note.textContent = tr('signupHint');
  } else {
    btn.textContent = e.isFull ? tr('noSeats') : tr('bookingClosed');
    btn.disabled = true;
    note.textContent = e.isFull ? tr('fullHint') : tr('closedHint');
  }
  const bm = $('#evBookmark');
  const on = !!S.me && e.isSaved;
  bm.dataset.save = e.id;
  bm.classList.toggle('is-on', on);
  bm.textContent = on ? '♥' : '♡';
  bm.setAttribute('aria-pressed', String(on));
  bm.setAttribute('aria-label', on ? 'Убрать из сохраненных' : 'Сохранить');
  $('#evSimilar').innerHTML = S.events.filter(x => x.id !== e.id)
    .sort((a, b) => (b.region === e.region) - (a.region === e.region)).slice(0, 3).map(card).join('');
}
/* Запись, отмена, закладки, билет */
function requireAuth(msg) {
  if (S.me) return true;
  afterAuth = (location.hash && !['#login', '#register'].includes(location.hash)) ? location.hash : '#event';
  toast(msg || 'Войдите в аккаунт, чтобы продолжить');
  location.hash = 'login';
  return false;
}
function toggleSave(id) {
  if (!requireAuth('Войдите в аккаунт, чтобы сохранять мероприятия')) return;
  const e = eventById(id);
  if (!e) return;
  run(() => api('POST', `/events/${id}/save`, {saved: !e.isSaved}), e.isSaved ? 'Удалено из закладок' : 'Добавлено в закладки');
}
function signUp(id) {
  if (!requireAuth(tr('loginToJoin'))) return;
  run(() => api('POST', `/events/${id}/booking`, {action: 'join'}), tr('signupSaved'));
}
function cancelSignUp(id) {
  run(() => api('POST', `/events/${id}/booking`, {action: 'cancel'}), tr('cancelDone'));
}
async function openTicket(id) {
  try {
    const d = await api('GET', `/events/${id}/ticket`);
    $('#modalBody').innerHTML = ticketHTML(d.ticket);
    $('#modal').hidden = false;
    $('#modalClose').focus();
  } catch (err) {
    toast(err.message);
  }
}
function ticketHTML(t) {
  const where = t.online
    ? `<div class="tk-row"><span>Формат</span><b>Онлайн${t.platform ? ' · ' + esc(t.platform) : ''}</b></div>`
    : `<div class="tk-row"><span>Адрес</span><b>${esc(t.place)}</b></div>`;
  const action = t.online
    ? (t.link
        ? `<a class="btn btn--amber btn--block" href="${esc(t.link)}" target="_blank" rel="noopener">Перейти в беседу / созвон</a>`
        : `<p class="muted">${esc(t.linkNote || 'Ссылка на беседу появится здесь, когда организатор её добавит.')}</p>`)
    : `<a class="btn btn--amber btn--block" href="${esc(t.mapUrl || yandexUrl(t.place))}" target="_blank" rel="noopener">Открыть на Яндекс Картах</a>`;
  const coupon = t.partner
    ? `<div class="coupon"><span class="coupon__tag">Купон от партнёра Akari</span><b class="coupon__title">${esc(t.partner.name)}</b><p>${esc(t.partner.perk)}</p><div class="coupon__code"><span>Промокод</span><code>AKARI-VIP</code></div><p class="muted" style="font-size:12px">Покажите код на кассе. Один купон на участника.</p></div>`
    : '';
  return `<div class="tk">
    <p class="tk-note">Письмо с деталями встречи и купоном отправлено на вашу почту</p>
    <h2>${esc(t.title)}</h2>
    <div class="tk-row"><span>Дата</span><b>${dateText(t.date)}</b></div>
    <div class="tk-row"><span>Время</span><b>${t.from}–${t.to}</b></div>
    ${where}
    ${action}
    ${coupon}
    <p class="muted tk-prev">Это превью письма: в боевом режиме оно придёт за 24 часа до начала, если наберётся 3 участника.</p>
  </div>`;
}

/* Личный кабинет */
function renderCabinet() {
  if (!S.me) return;
  renderProfile();
  renderQuizResults();
  renderCalendar();
  renderDayList();
  renderNextBooking();
  renderStats();
  renderMyEvents();
  renderCheckin();
  renderBookings();
}
function renderStats() {
  $('#cabStats').innerHTML = `<span class="badge">${tr('visited')}: ${S.stats.visited}</span><span class="badge">${tr('orgDone')}: ${S.stats.orgConfirmed}</span>`;
}
function renderProfile() {
  const me = S.me;
  const box = $('#avatarBox');
  box.innerHTML = me.avatarPhoto ? `<img src="${me.avatarPhoto}" alt="">` : cover(PRESET_KEYS[me.avatarPreset] || PRESET_KEYS[0], PRESET_COLORS[me.avatarPreset] || PRESET_COLORS[0]);
  $('#profileNick').textContent = me.displayName || tr('guest');
  $('#profileHandle').textContent = me.displayName ? '@' + me.displayName : '';
  if (document.activeElement !== $('#nickEdit')) $('#nickEdit').value = me.displayName || '';
  $('#avatarPresets').innerHTML = PRESET_KEYS.map((k, i) => `<button class="avatar-preset" type="button" data-preset="${i}" aria-pressed="${!me.avatarPhoto && me.avatarPreset === i}" aria-label="${i + 1}">${cover(k, PRESET_COLORS[i])}</button>`).join('');
  if (document.activeElement !== $('#bioText')) $('#bioText').value = me.bio || '';
  $('#bioCount').textContent = `${($('#bioText').value || '').length}/150`;
}
function saveProfile(patch) {
  const me = S.me;
  const payload = {
    displayName: me.displayName, bio: me.bio, avatarPreset: me.avatarPreset, avatarPhoto: me.avatarPhoto,
    ...patch
  };
  return run(() => api('POST', '/profile', payload), null);
}
$('#avatarPresets').addEventListener('click', ev => {
  const b = ev.target.closest('[data-preset]'); if (!b) return;
  saveProfile({avatarPreset: Number(b.dataset.preset), avatarPhoto: null});
});
$('#avatarFile').addEventListener('change', ev => {
  const f = ev.target.files[0]; if (!f) return;
  if (!f.type.startsWith('image/')) { toast(tr('photoErr')); return; }
  const img = new Image();
  const url = URL.createObjectURL(f);
  img.onload = () => {
    // Уменьшаем фото до 256 пикселей, чтобы оно уместилось в лимит запроса
    const size = 256, canvas = document.createElement('canvas');
    canvas.width = size; canvas.height = size;
    const k = Math.max(size / img.width, size / img.height);
    const w = img.width * k, h = img.height * k;
    canvas.getContext('2d').drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
    URL.revokeObjectURL(url);
    saveProfile({avatarPhoto: canvas.toDataURL('image/jpeg', 0.85)});
  };
  img.src = url;
  ev.target.value = '';
});
$('#nickSave').addEventListener('click', async () => {
  const v = $('#nickEdit').value.trim();
  if (!/^[\p{L}\p{N}_]{3,20}$/u.test(v)) { $('#nickEditErr').textContent = 'От 3 до 20 символов: буквы, цифры и _'; return; }
  $('#nickEditErr').textContent = '';
  await saveProfile({displayName: v});
  toast(tr('nickSaved'));
});
$('#bioText').addEventListener('input', ev => {
  $('#bioText').value = ev.target.value.slice(0, 150);
  $('#bioCount').textContent = `${$('#bioText').value.length}/150`;
});
$('#bioSave').addEventListener('click', async () => {
  await saveProfile({bio: $('#bioText').value});
  toast(tr('bioSaved'));
});

/* Календарь: ваши записи и созданные мероприятия */
function renderCalendar() {
  const months = lang === 'en'
    ? ['January','February','March','April','May','June','July','August','September','October','November','December']
    : ['январь','февраль','март','апрель','май','июнь','июль','август','сентябрь','октябрь','ноябрь','декабрь'];
  $('#calTitle').textContent = `${months[calM]} ${calY}`;
  const first = new Date(calY, calM, 1);
  const offset = (first.getDay() + 6) % 7;
  const dows = (lang === 'en' ? ['Mo','Tu','We','Th','Fr','Sa','Su'] : ['Пн','Вт','Ср','Чт','Пт','Сб','Вс']).map(d => `<div class="cal__dow" role="columnheader">${d}</div>`).join('');
  const today = ymd(new Date());
  let cells = '';
  for (let i = 0; i < 42; i++) {
    const d = new Date(calY, calM, 1 - offset + i);
    const key = ymd(d);
    const out = d.getMonth() !== calM;
    const evs = S.events.filter(e => e.date === key && e.isRegistered);
    const chips = evs.map((e, j) => `<span class="cal__ev ${j % 2 ? 'cal__ev--b' : ''}" data-chip="${e.id}">${esc(e.title)}</span>`).join('');
    cells += `<div class="cal__day ${out ? 'is-out' : ''} ${calSel === key ? 'is-sel' : ''} ${key === today ? 'is-today' : ''}" data-date="${key}" ${out ? 'data-out="1"' : ''}><span class="cal__num">${d.getDate()}</span>${chips}</div>`;
  }
  $('#cal').innerHTML = dows + cells;
}
$('#calPrev').addEventListener('click', () => { calM--; if (calM < 0) { calM = 11; calY--; } calSel = null; renderCalendar(); });
$('#calNext').addEventListener('click', () => { calM++; if (calM > 11) { calM = 0; calY++; } calSel = null; renderCalendar(); });
$('#cal').addEventListener('click', ev => {
  const b = ev.target.closest('[data-date]'); if (!b || b.dataset.out) return;
  calSel = b.dataset.date;
  renderCalendar();
  renderDayList();
});

/* Мероприятия выбранного дня: записи и созданные мероприятия */
function renderDayList() {
  const box = $('#dayList');
  if (!calSel) {
    $('#dayTitle').textContent = tr('dayTitle');
    box.innerHTML = `<p class="empty">${tr('pickDay')}</p>`;
    return;
  }
  $('#dayTitle').textContent = dateText(calSel);
  const list = S.events.filter(e => e.date === calSel && e.isRegistered).sort((a, b) => a.from.localeCompare(b.from));
  box.innerHTML = list.length ? list.map(e => {
    const ended = isEnded(e);
    const label = ended ? tr('closedEv') : e.isOwner ? tr('organizerTag') : tr('booked');
    return `<div class="day-row"><button class="day-item" type="button" data-open="${e.id}">
      <span class="day-item__time">${e.from}–${e.to}</span>
      <span class="day-item__title">${esc(e.title)}</span>
      <span class="status ${ended ? 'status--closed' : 'status--open'}">${label}</span></button>
      <button class="btn" type="button" data-ticket="${e.id}" style="min-height:36px;padding:0 14px">Открыть билет</button></div>`;
  }).join('') : `<p class="empty">${tr('noDayEvents')}</p>`;
}

/* Ближайшая запись: превью в кабинете */
function renderNextBooking() {
  const today = ymd(new Date());
  const mine = S.events.filter(e => e.isRegistered || e.isOwner).sort((a, b) => a.date.localeCompare(b.date) || a.from.localeCompare(b.from));
  const e = mine.find(x => x.id === previewId) || mine.find(x => x.date === today) || mine.find(x => x.date >= today) || null;
  previewId = e ? e.id : null;
  if (!e) { $('#myCard').innerHTML = `<p class="empty" style="grid-column:1/-1">${tr('noUpcoming')}</p>`; return; }
  $('#myCard').innerHTML = `
    <div class="ph ph--${e.color}" style="position:relative">${cover(e.region, e.color)}${e.isSaved ? '<span class="saved-tag">♥</span>' : ''}</div>
    <div style="display:grid;gap:12px;align-content:start">
      ${isEnded(e) ? `<span class="status status--closed">${tr('closedEv')}</span>` : `<span class="status status--open">${tr('statusOpen')}</span>`}
      <h3>${esc(e.title)}</h3>
      <dl class="kv">
        <dt>${tr('dateLbl')}</dt><dd>${dateText(e.date)}</dd>
        <dt>${tr('durationLbl')}</dt><dd>${e.from}–${e.to}</dd>
        <dt>${lang === 'en' ? 'Participants' : 'Участники'}</dt><dd>${e.count}/${e.seats}</dd>
      </dl>
      ${isEnded(e) ? `<span class="status status--closed">${tr('closedEv')}</span>` : `<span class="status">${e.isRegistered ? tr('booked') : tr('notBooked')}</span>`}
      <button class="btn btn--amber btn--block" type="button" data-openbtn="${e.id}">${tr('openBtn')}</button>
      ${(e.isRegistered || e.canViewTicket) ? `<button class="btn btn--block" type="button" data-ticket="${e.id}">Открыть билет</button>` : ''}
      <p class="lock">${e.canViewTicket ? 'Билет доступен участникам.' : (e.isRegistered ? 'Билет доступен участникам.' : 'Ссылка доступна только записанным участникам.')}</p>
    </div>`;
}
$('#myCard').addEventListener('click', ev => {
  const t = ev.target.closest('[data-ticket]'); if (t) { openTicket(Number(t.dataset.ticket)); return; }
  const o = ev.target.closest('[data-openbtn]'); if (o) openEvent(Number(o.dataset.openbtn));
});

/* Мои мероприятия: карусель с ссылкой, редактированием и удалением */
function renderMyEvents() {
  const mine = S.events.filter(e => e.isOwner);
  $('#myEvents').innerHTML = mine.map(e => `
    <div class="card" data-open="${e.id}" style="cursor:pointer">
      <div class="ph ph--${e.color}" style="aspect-ratio:4/3">${cover(e.region, e.color)}</div>
      <div class="ev__body"><div class="row" style="justify-content:space-between"><h3>${esc(e.title)}</h3>${e.confirmed ? `<span class="status status--open">${tr('confirmedTag')}</span>` : ''}</div><p class="meta">${dateText(e.date)}</p></div>
      <div class="row" style="padding:0 14px 14px">
        <button class="btn" type="button" data-viewlink="${e.id}" style="margin:0">${tr('linkBtn')}</button>
        ${e.confirmed ? '' : `<button class="btn" type="button" data-edit="${e.id}" style="margin:0">${tr('edit')}</button><button class="btn" type="button" data-delete="${e.id}" style="margin:0">${tr('del')}</button>`}
      </div>
    </div>`).join('') || `<p class="empty">${tr('noEvents')}</p>`;
}
$('#myEvents').addEventListener('click', ev => {
  const v = ev.target.closest('[data-viewlink]');
  if (v) { openTicket(Number(v.dataset.viewlink)); return; }
  const ed = ev.target.closest('[data-edit]');
  if (ed) { openCreate(Number(ed.dataset.edit)); return; }
  const del = ev.target.closest('[data-delete]');
  if (del) confirmDelete(Number(del.dataset.delete));
});
function confirmDelete(id) {
  const e = eventById(id);
  if (!e) return;
  $('#modalBody').innerHTML = `<h2>Вы точно хотите удалить мероприятие?</h2><p>«${esc(e.title)}» пропадёт из «Моих мероприятий», календаря и общей ленты.</p>
    <div class="row"><button class="btn btn--dark" type="button" id="confirmDel">Удалить</button><button class="btn" type="button" id="cancelDel">Отмена</button></div>`;
  $('#confirmDel').addEventListener('click', async () => {
    closeModal();
    await run(() => api('POST', `/events/${id}/delete`, {}), 'Мероприятие удалено');
  });
  $('#cancelDel').addEventListener('click', closeModal);
  $('#modal').hidden = false;
}

/* Чек-ин: организатор отмечает участников и подтверждает встречу */
async function ensureRoster(id) {
  if (rosters[id] || rosterPending.has(id)) return;
  rosterPending.add(id);
  try {
    const d = await api('GET', `/events/${id}/roster`);
    rosters[id] = d.roster;
  } catch (err) {
    rosters[id] = {accessCode: '', confirmed: false, participants: [], error: true};
  } finally {
    rosterPending.delete(id);
  }
  renderCheckin();
}
function renderCheckin() {
  const mine = S.events.filter(e => e.isOwner && !e.confirmed);
  if (!mine.length) { $('#checkinList').innerHTML = `<p class="empty">${tr('createFirst')}</p>`; return; }
  $('#checkinList').innerHTML = mine.map(e => {
    const r = rosters[e.id];
    if (!r) { ensureRoster(e.id); return `<div class="panel"><h3>${esc(e.title)}</h3><p class="muted">…</p></div>`; }
    const rows = r.participants.length ? r.participants.map(p => {
      if (p.demo) return `<div class="agenda__item"><span>${esc(p.name)} <span class="tag">${tr('demoTag')}</span> · <b>${tr('pending')}</b></span></div>`;
      return `<div class="agenda__item"><span>${esc(p.name)}${p.isOrganizer ? ` <span class="tag">${tr('organizerTag')}</span>` : ''} · <b>${p.attended ? tr('present') : tr('pending')}</b></span><button class="btn" type="button" data-present="${e.id}|${p.userId}|${p.attended ? 0 : 1}" style="min-height:34px;padding:0 12px">${p.attended ? tr('unmark') : tr('markPresent')}</button></div>`;
    }).join('') : `<p class="muted" style="font-size:14px">${tr('rosterEmpty')}</p>`;
    return `<div class="panel">
      <div class="row" style="justify-content:space-between"><h3>${esc(e.title)}</h3><span class="badge">Код: ${esc(e.accessCode || r.accessCode)}</span></div>
      <p class="checkin-note">Введите код от организатора</p>
      ${rows}
      <div class="row" style="justify-content:flex-end"><button class="btn btn--amber" type="button" data-confirm="${e.id}">${tr('confirmEvent')}</button></div>
    </div>`;
  }).join('');
}
$('#checkinList').addEventListener('click', ev => {
  const p = ev.target.closest('[data-present]');
  if (p) {
    const [eid, uid, on] = p.dataset.present.split('|').map(Number);
    run(() => api('POST', `/events/${eid}/attendance`, {userId: uid, attended: on === 1}), null);
    return;
  }
  const c = ev.target.closest('[data-confirm]');
  if (c) run(() => api('POST', `/events/${Number(c.dataset.confirm)}/confirm`, {}), tr('confirmEvent'));
});

/* Мои записи: подтверждение посещения кодом */
function renderBookings() {
  const list = S.events.filter(e => e.isRegistered);
  $('#myBookings').innerHTML = list.length ? list.map(e => {
    const done = e.attended;
    return `<div class="panel">
      <div class="row" style="justify-content:space-between"><h3>${esc(e.title)}</h3><span class="status ${done ? '' : 'status--open'}">${done ? tr('attendedBtn') : tr('pending')}</span></div>
      <p class="muted" style="font-size:14px">${dateText(e.date)}, ${e.from}–${e.to}</p>
      <div class="row"><button class="btn" type="button" data-ticket="${e.id}" style="min-height:36px;padding:0 14px">Открыть билет</button></div>
      ${done ? '' : `<p class="checkin-note">Введите код от организатора</p>
        <div class="row">
          <input id="ci-${e.id}" inputmode="numeric" maxlength="4" placeholder="Код" style="max-width:180px">
          <button class="btn btn--amber" type="button" data-checkin="${e.id}">${tr('confirmAttend')}</button>
        </div>`}
    </div>`;
  }).join('') : `<p class="empty">${tr('notBookedYet')}</p>`;
}
$('#myBookings').addEventListener('click', ev => {
  const b = ev.target.closest('[data-checkin]'); if (!b) return;
  const id = Number(b.dataset.checkin);
  run(async () => {
    const r = await api('POST', `/events/${id}/checkin`, {code: $('#ci-' + id).value});
    if (r.already) toast('Посещение уже подтверждено');
    return r;
  }, null).then(r => { if (r) toast(r.already ? 'Посещение уже подтверждено' : 'Посещение подтверждено'); });
});

/* Результаты тестов в кабинете */
function renderQuizResults() {
  const box = $('#myQuizResults');
  box.innerHTML = S.quizResults.length
    ? S.quizResults.map(r => `<div class="panel"><div class="row" style="justify-content:space-between"><h3>${esc(r.quizTitle)}</h3><span class="badge">${esc(r.badge)}</span></div><p style="font-size:15px">${esc(r.outcome)}${r.score ? ' · ' + esc(r.score) : ''}</p><p class="muted" style="font-size:13px">${dateText(r.date)}</p></div>`).join('')
    : `<p class="empty" style="grid-column:1/-1">${tr('noQuizResults')}</p>`;
}

/* Закладки */
function renderSaved() {
  const list = S.events.filter(e => e.isSaved);
  $('#savedGrid').innerHTML = list.map(savedCard).join('');
  $('#savedEmpty').hidden = list.length > 0;
  $('#savedCount').textContent = `${tr('savedCountLbl')}: ${list.length}`;
}
function savedCard(e) {
  const cta = isEnded(e) ? `<span class="status status--closed">${tr('closedEv')}</span>` : e.isOwner ? `<span class="badge">${tr('ownerHint')}</span>`
    : e.isRegistered ? `<span class="status status--open">${tr('booked')}</span>`
    : `<button class="btn btn--amber btn--block" type="button" data-signup="${e.id}" ${e.bookingOpen ? '' : 'disabled'}>${e.bookingOpen ? tr('joinBtn') : (e.isFull ? tr('noSeats') : tr('bookingClosed'))}</button>`;
  return `<div style="display:grid;gap:10px;align-content:start">${card(e)}${cta}</div>`;
}
$('#savedGrid').addEventListener('click', ev => {
  const b = ev.target.closest('[data-signup]');
  if (b) signUp(Number(b.dataset.signup));
});

/* Тесты: вопросы по одному, результат и сохранение на сервере */
function renderQuizzes() {
  const list = $('#quizCards'), stage = $('#quizStage');
  if (!quizRun) {
    list.hidden = false; stage.hidden = true;
    list.innerHTML = S.quizzes.map(q => `<article class="card quiz-card">
      <div class="ph ph--${q.color}" style="aspect-ratio:16/9">${cover(q.key, q.color)}</div>
      <div class="ev__body"><h3>${esc(q.title)}</h3><p class="meta">${esc(q.desc)}</p><p class="meta">${q.questions.length} ${tr('questionsCount')}</p><button class="btn btn--amber" type="button" data-quiz="${q.id}">${tr('startQuiz')}</button></div></article>`).join('');
    return;
  }
  const q = S.quizzes.find(x => x.id === quizRun.quizId);
  if (!q) { quizRun = null; renderQuizzes(); return; }
  list.hidden = true; stage.hidden = false;
  const n = q.questions.length;
  if (quizRun.i < n) {
    const qq = q.questions[quizRun.i];
    stage.innerHTML = `<div class="panel quiz-panel">
      <div class="row" style="justify-content:space-between"><span class="badge">${tr('quizQ')} ${quizRun.i + 1} / ${n}</span><button class="btn" type="button" data-quiz-exit>${tr('quitQuiz')}</button></div>
      <div class="quiz-progress"><span style="width:${Math.round(quizRun.i / n * 100)}%"></span></div>
      <h2>${esc(qq.text)}</h2>
      <div class="quiz-opts">${qq.options.map((o, j) => `<button class="btn quiz-opt" type="button" data-opt="${j}">${esc(o.text)}</button>`).join('')}</div>
    </div>`;
    return;
  }
  if (!S.me) {
    stage.innerHTML = `<div class="panel quiz-panel quiz-result">
      <span class="muted" style="font-size:13px">${esc(q.title)}</span>
      <h2>${tr('quizHidden')}</h2>
      <p>${tr('quizHiddenText')}</p>
      <div class="row" style="justify-content:center">
        <button class="btn btn--amber" type="button" data-quiz-auth="register">${tr('registerBtn')}</button>
        <button class="btn" type="button" data-quiz-auth="login">${tr('loginBtn')}</button>
      </div></div>`;
    return;
  }
  if (!quizRun.result) {
    stage.innerHTML = `<div class="panel quiz-panel quiz-result"><p class="muted">…</p></div>`;
    return;
  }
  const o = quizRun.result.outcome;
  stage.innerHTML = `<div class="panel quiz-panel quiz-result">
    <span class="muted" style="font-size:13px">${tr('resultHead')} · ${esc(q.title)}</span>
    <div class="quiz-art ph ph--${o.color}">${cover(o.key, o.color)}<span>${esc(o.badge)}</span></div>
    <h2>${esc(o.title)}</h2>
    <p>${esc(o.text)}</p>
    <p class="muted" style="font-size:13px">${tr('saveDone')} · ${esc(quizRun.result.score)}</p>
    <div class="row" style="justify-content:center">
      <button class="btn btn--amber" type="button" data-quiz-again>${tr('retake')}</button>
      <button class="btn" type="button" data-quiz-exit>${tr('allQuizzes')}</button>
    </div></div>`;
}
function startQuiz(id) { quizRun = {quizId: id, i: 0, picks: [], result: null}; renderQuizzes(); window.scrollTo(0, 0); }
async function finishQuiz(q) {
  if (!S.me) { renderQuizzes(); return; }
  try {
    quizRun.result = await api('POST', `/quizzes/${q.id}/result`, {picks: quizRun.picks});
    toast(tr('saveDone'));
    await loadState();
    renderHeader();
  } catch (err) {
    toast(err.message);
    quizRun = null;
  }
  renderQuizzes();
}
$('#quizCards').addEventListener('click', ev => {
  const b = ev.target.closest('[data-quiz]'); if (b) startQuiz(Number(b.dataset.quiz));
});
$('#quizStage').addEventListener('click', ev => {
  if (!quizRun) return;
  const q = S.quizzes.find(x => x.id === quizRun.quizId);
  const opt = ev.target.closest('[data-opt]');
  if (opt) {
    quizRun.picks.push(q.questions[quizRun.i].options[Number(opt.dataset.opt)].id);
    quizRun.i++;
    if (quizRun.i >= q.questions.length) { finishQuiz(q); return; }
    renderQuizzes();
    return;
  }
  const au = ev.target.closest('[data-quiz-auth]');
  if (au) { afterAuth = '#quizzes'; location.hash = au.dataset.quizAuth; return; }
  if (ev.target.closest('[data-quiz-exit]')) { quizRun = null; renderQuizzes(); return; }
  if (ev.target.closest('[data-quiz-again]')) { startQuiz(q.id); }
});

/* Авторизация */
function setErr(id, msg) { $('#' + id).textContent = msg; }
function renderAuth(mode) {
  const reg = mode === 'register';
  $('#authTitle').textContent = reg ? tr('signup') : tr('loginTitle');
  $('#authSubmit').textContent = reg ? tr('submitReg') : tr('submitLogin');
  $('#nickField').hidden = !reg;
  $('#pass2Field').hidden = !reg;
  $('#pass').autocomplete = reg ? 'new-password' : 'current-password';
  $('#authSwitch').innerHTML = reg
    ? `${tr('haveAcc')} <button type="button" id="toLogin">${tr('login')}</button>`
    : `${tr('noAcc')} <button type="button" id="toReg">${tr('signup')}</button>`;
  const sw = $('#toLogin') || $('#toReg');
  sw.addEventListener('click', () => { location.hash = reg ? 'login' : 'register'; });
  ['nickErr', 'mailErr', 'passErr', 'pass2Err'].forEach(i => setErr(i, ''));
}
$('#authForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  const reg = location.hash === '#register';
  const nick = $('#nick').value.trim(), mail = $('#mail').value.trim(), pass = $('#pass').value, pass2 = $('#pass2').value;
  let ok = true;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) { setErr('mailErr', 'Введите email в формате name@site.ru'); ok = false; } else setErr('mailErr', '');
  if (reg) {
    if (!/^[\p{L}\p{N}_]{3,20}$/u.test(nick)) { setErr('nickErr', 'От 3 до 20 символов: буквы, цифры и _'); ok = false; } else setErr('nickErr', '');
    if (pass.length < 8) { setErr('passErr', 'Пароль: не менее 8 символов'); ok = false; } else setErr('passErr', '');
    if (pass2 !== pass) { setErr('pass2Err', 'Пароли не совпадают'); ok = false; } else setErr('pass2Err', '');
  } else if (!pass) { setErr('passErr', 'Введите пароль'); ok = false; } else setErr('passErr', '');
  if (!ok) return;
  try {
    if (reg) await api('POST', '/auth/register', {email: mail, password: pass, displayName: nick});
    else await api('POST', '/auth/login', {email: mail, password: pass});
  } catch (err) {
    if (reg && /email/i.test(err.message)) setErr('mailErr', err.message);
    else if (reg && /никнейм/i.test(err.message)) setErr('nickErr', err.message);
    else if (!reg) setErr('passErr', err.message);
    else setErr('pass2Err', err.message);
    return;
  }
  await loadState();
  if (!S.me) {
    // Сервер ответил успешно, но браузер не сохранил сессию (cookie не принята)
    setErr('passErr', 'Вход выполнен, но браузер не сохранил сессию. Откройте сайт через localhost или https и попробуйте снова.');
    return;
  }
  toast(reg ? 'Аккаунт создан' : 'Вход выполнен');
  renderHeader();
  location.hash = afterAuth || 'cabinet';
  afterAuth = '';
});
$('#logoutBtn').addEventListener('click', async () => {
  await api('POST', '/auth/logout', {}).catch(() => {});
  await loadState();
  renderHeader();
  toast('Вы вышли из аккаунта');
  location.hash = 'index';
});

/* Создание и редактирование мероприятия */
function openCreate(id) {
  const src = eventById(id);
  if (src && src.confirmed) { toast('Подтверждённое мероприятие нельзя редактировать'); return; }
  editId = id || null;
  if (location.hash === '#create') route(); else location.hash = 'create';
}
function renderCreateAccess() {
  const can = canCreateNow();
  $('#createBody').hidden = !can;
  const lock = $('#createLock');
  lock.hidden = can;
  lock.textContent = can ? '' : (!S.me
    ? 'Сначала войдите в аккаунт. Создавать свои мероприятия могут только проверенные участники.'
    : `Создавать свои мероприятия могут только проверенные участники. Посетите хотя бы ${S.organizerMin} мероприятия, чтобы открыть доступ.`);
}
function renderCreateOptions() {
  const cur = $('#cType').value;
  $('#cType').innerHTML = S.venueTypes.map(t => `<option value="${t.code}">${esc(ltLabel(t.code))}</option>`).join('');
  if (S.venueTypes.some(t => t.code === cur)) $('#cType').value = cur;
  const curRegion = $('#cRegion').value;
  $('#cRegion').innerHTML = S.regions.map(r => `<option value="${r.code}">${esc(regName(r.code))}</option>`).join('');
  if (S.regions.some(r => r.code === curRegion)) $('#cRegion').value = curRegion;
}
function fillForm(e) {
  renderCreateOptions();
  $('#createHead').textContent = e ? tr('editHead') : tr('createHead');
  $('#createSubmit').textContent = e ? tr('saveChanges') : tr('createSubmit');
  $('#cTitle').value = e ? e.title : '';
  venuePick = e && e.partnerId ? e.partnerId : null;
  platformPick = e && e.onlinePlatform ? e.onlinePlatform : null;
  const fallbackType = S.venueTypes.find(t => !t.online);
  $('#cType').value = e ? e.venueType : (fallbackType ? fallbackType.code : '');
  $('#cPlace').value = e && !e.online ? e.place : '';
  $('#cMap').value = e && e.mapUrl ? e.mapUrl : '';
  $('#cRegion').value = e ? e.region : (S.regions[0] ? S.regions[0].code : '');
  $('#cTags').value = e && e.tags[0] ? e.tags[0] : 'к-поп';
  $('#cEntry').value = e && e.price ? 'paid' : 'free';
  $('#cBudget').value = e ? e.price : 0;
  $('#cBudgetOut').textContent = priceText(Number($('#cBudget').value));
  $('#cDate').value = e ? e.date : '';
  $('#cFrom').value = e ? e.from : '';
  $('#cTo').value = e ? e.to : '';
  $$('input[name=seats]').forEach(r => { r.checked = Number(r.value) === (e ? e.seats : 3); });
  ['cTitleErr', 'cPlaceErr', 'cMapErr', 'cDateErr', 'cTimeErr', 'createErr'].forEach(i => { $('#' + i).textContent = ''; });
  renderVenue();
  updatePhoto();
}
function updatePhoto() {
  $('#cPhoto').innerHTML = cover($('#cRegion').value || 'japan', 'aqua') + '<span>Загрузить фото</span>';
}
function renderVenue() {
  const t = S.venueTypes.find(x => x.code === $('#cType').value);
  const online = !!(t && t.online);
  $('#addrBox').hidden = online;
  const box = $('#venueBox');
  if (online) {
    box.innerHTML = `<div class="field"><span class="label">${tr('platformLbl')}</span><div class="pills">${PLATFORM_LIST.map(p => `<button class="pill ${platformPick === p ? 'is-on' : ''}" type="button" data-platform="${esc(p)}">${esc(p)}</button>`).join('')}</div></div>
      <div class="field"><label for="cLink">${tr('linkLbl')}</label><input id="cLink" placeholder="https://..."><span class="err" id="cLinkErr"></span></div>`;
    return;
  }
  const pool = S.partners.filter(p => p.type === $('#cType').value);
  box.innerHTML = `<div class="field"><span class="label">${tr('partnersLbl')}</span><div class="partner-list">${pool.length
    ? pool.map(p => `<div class="partner ${venuePick === p.id ? 'is-on' : ''}"><div><strong>${esc(p.name)}</strong><p class="muted" style="font-size:13px">${esc(p.addr)}</p><p class="muted" style="font-size:13px">${esc(p.perk)}</p><a href="${esc(p.site)}" target="_blank" rel="noopener">${tr('partnerSite')}</a></div><button class="btn" type="button" data-pick="${p.id}">${venuePick === p.id ? tr('pickedVenue') : tr('pickVenue')}</button></div>`).join('')
    : `<p class="muted" style="font-size:14px">${tr('noPartners')}</p>`}</div></div>`;
}
const PLATFORM_LIST = ['Беседа в Telegram', 'Беседа в соцсетях', 'Яндекс Телемост', 'Discord', 'Zoom'];
$('#cType').addEventListener('change', () => { venuePick = null; platformPick = null; renderVenue(); });
$('#cRegion').addEventListener('change', updatePhoto);
$('#cPlace').addEventListener('input', () => { if (venuePick) { venuePick = null; renderVenue(); } });
$('#cBudget').addEventListener('input', e => { $('#cBudgetOut').textContent = priceText(Number(e.target.value)); });
$('#venueBox').addEventListener('click', ev => {
  const pick = ev.target.closest('[data-pick]');
  if (pick) {
    const p = partnerById(Number(pick.dataset.pick));
    if (!p) return;
    venuePick = p.id;
    $('#cPlace').value = p.addr;
    $('#cMap').value = yandexUrl(p.addr);
    renderVenue();
    toast('Площадка выбрана: ' + p.name);
    return;
  }
  const pl = ev.target.closest('[data-platform]');
  if (pl) { platformPick = pl.dataset.platform; renderVenue(); }
});
$('#createForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  if (!canCreateNow()) { toast('Создавать мероприятия могут только проверенные участники'); return; }
  const t = S.venueTypes.find(x => x.code === $('#cType').value);
  const online = !!(t && t.online);
  const title = $('#cTitle').value.trim();
  const place = $('#cPlace').value.trim();
  const link = $('#cLink') ? $('#cLink').value.trim() : '';
  const date = $('#cDate').value, from = $('#cFrom').value, to = $('#cTo').value;
  let ok = true;
  if (title.length < 10) { setErr('cTitleErr', 'Опишите мероприятие: не менее 10 символов'); ok = false; } else setErr('cTitleErr', '');
  if (!online && place.length < 3) { setErr('cPlaceErr', 'Укажите локацию'); ok = false; } else setErr('cPlaceErr', '');
  if (online && !/^https:\/\//.test(link)) { setErr('createErr', 'Укажите ссылку на беседу или созвон (https://)'); ok = false; }
  if (!date) { setErr('cDateErr', 'Выберите дату'); ok = false; } else setErr('cDateErr', '');
  if (!from || !to || to <= from) { setErr('cTimeErr', 'Время «до» должно быть позже «от»'); ok = false; } else setErr('cTimeErr', '');
  if (!ok) return;
  const current = editId ? eventById(editId) : null;
  const payload = {
    title, region: $('#cRegion').value, date, from, to, venueType: $('#cType').value,
    place: online ? 'Онлайн' : place,
    mapUrl: online ? '' : $('#cMap').value.trim(),
    onlinePlatform: online ? platformPick : null,
    onlineLink: online ? link : '',
    partnerId: online || !venuePick ? null : venuePick,
    price: $('#cEntry').value === 'paid' ? Number($('#cBudget').value) : 0,
    seats: Number($('input[name=seats]:checked').value),
    tag: $('#cTags').value,
    description: current ? current.description : ''
  };
  setErr('createErr', '');
  try {
    if (current) {
      await api('POST', `/events/${current.id}/update`, payload);
      editId = null;
      toast('Изменения сохранены');
      await loadState();
      location.hash = 'cabinet';
    } else {
      await api('POST', '/events', payload);
      toast('Мероприятие создано');
      await loadState();
      location.hash = 'communities';
    }
  } catch (err) {
    setErr('createErr', err.message);
  }
});

/* Админ-панель */
function renderAdmin() {
  $('#admTabTypes').setAttribute('aria-pressed', String(admTab === 'types'));
  $('#admTabPartners').setAttribute('aria-pressed', String(admTab === 'partners'));
  $('#admTabQuizzes').setAttribute('aria-pressed', String(admTab === 'quizzes'));
  $('#admTypes').hidden = admTab !== 'types';
  $('#admPartners').hidden = admTab !== 'partners';
  $('#admQuizzes').hidden = admTab !== 'quizzes';
  $('#admTabNews').setAttribute('aria-pressed', String(admTab === 'news'));
  $('#admNews').hidden = admTab !== 'news';
  $('#anKey').innerHTML = S.regions.map(r => `<option value="${r.code}">${esc(regName(r.code))}</option>`).join('');
  renderAdmNews();
  $('#admTypeList').innerHTML = S.venueTypes.map(t => `<div class="partner"><div><strong>${esc(ltLabel(t.code))}</strong><p class="muted" style="font-size:13px">${t.online ? 'Онлайн' : 'Офлайн, Москва'} · площадок: ${S.partners.filter(p => p.type === t.code).length}</p></div></div>`).join('');
  const offline = S.venueTypes.filter(t => !t.online);
  $('#apType').innerHTML = offline.map(t => `<option value="${t.code}">${esc(ltLabel(t.code))}</option>`).join('');
  $('#admPartnerList').innerHTML = offline.map(t => {
    const list = S.partners.filter(p => p.type === t.code);
    return `<h3 style="margin:8px 0">${esc(ltLabel(t.code))}</h3>` + (list.length
      ? list.map(p => `<div class="partner"><div><strong>${esc(p.name)}</strong><p class="muted" style="font-size:13px">${esc(p.addr)}</p><p class="muted" style="font-size:13px">${esc(p.perk)}</p><a href="${esc(p.site)}" target="_blank" rel="noopener">${esc(p.site)}</a></div></div>`).join('')
      : '<p class="muted" style="font-size:14px">Площадок пока нет</p>');
  }).join('');
  renderAdmQuizList();
  if (!qbDraft) qbReset();
  renderBuilder();
}
function renderAdmQuizList() {
  $('#admQuizList').innerHTML = S.quizzes.map(q => `<div class="partner"><div><strong>${esc(q.title)}</strong><p class="muted" style="font-size:13px">${q.questions.length} вопр. · ${q.outcomes.length} исх.</p></div>${q.custom ? `<button class="btn" type="button" data-qdel="${q.id}">${tr('del')}</button>` : ''}</div>`).join('');
}
$('#admTabTypes').addEventListener('click', () => { admTab = 'types'; renderAdmin(); });
$('#admTabPartners').addEventListener('click', () => { admTab = 'partners'; renderAdmin(); });
$('#admTabQuizzes').addEventListener('click', () => { admTab = 'quizzes'; renderAdmin(); });
$('#admTypeForm').addEventListener('submit', ev => {
  ev.preventDefault();
  const label = $('#admTypeName').value.trim();
  if (label.length < 2) { setErr('admTypeErr', 'Название: не менее 2 символов'); return; }
  setErr('admTypeErr', '');
  run(() => api('POST', '/admin/venue-types', {label}), 'Тип добавлен').then(r => { if (r) $('#admTypeName').value = ''; });
});
$('#admPartnerForm').addEventListener('submit', ev => {
  ev.preventDefault();
  const body = {type: $('#apType').value, name: $('#apName').value.trim(), site: $('#apSite').value.trim(), addr: $('#apAddr').value.trim(), perk: $('#apPerk').value.trim()};
  let ok = true;
  if (body.name.length < 2) { setErr('apNameErr', 'Укажите название площадки'); ok = false; } else setErr('apNameErr', '');
  if (!/^https:\/\/\S+$/.test(body.site)) { setErr('apSiteErr', 'Сайт должен начинаться с https://'); ok = false; } else setErr('apSiteErr', '');
  if (body.addr.length < 5 || !/Москва/.test(body.addr)) { setErr('apAddrErr', 'Укажите адрес площадки в Москве'); ok = false; } else setErr('apAddrErr', '');
  if (body.perk.length < 3) { setErr('apPerkErr', 'Опишите купон или выгоду'); ok = false; } else setErr('apPerkErr', '');
  if (!ok) return;
  run(() => api('POST', '/admin/partners', body), 'Площадка добавлена').then(r => {
    if (r) ['apName', 'apSite', 'apAddr', 'apPerk'].forEach(i => { $('#' + i).value = ''; });
  });
});
function qbNewOutcome() { qbSeq++; return {id: 'oc' + qbSeq, title: '', text: '', badge: ''}; }
function qbNewQuestion(outs) { return {q: '', opts: [{t: '', o: outs[0].id}, {t: '', o: outs[1].id}]}; }
function qbReset() {
  const a = qbNewOutcome(), b = qbNewOutcome();
  qbDraft = {title: '', desc: '', outcomes: [a, b], questions: [qbNewQuestion([a, b])]};
}
function qbSync() {
  const box = $('#qbBuilder'); if (!box || !qbDraft) return;
  const v = k => { const el = box.querySelector(`[data-k="${k}"]`); return el ? el.value : null; };
  qbDraft.title = v('title') ?? qbDraft.title;
  qbDraft.desc = v('desc') ?? qbDraft.desc;
  qbDraft.outcomes.forEach((o, i) => { o.title = v(`oc-title-${i}`) ?? o.title; o.badge = v(`oc-badge-${i}`) ?? o.badge; o.text = v(`oc-text-${i}`) ?? o.text; });
  qbDraft.questions.forEach((qq, i) => { qq.q = v(`q-${i}`) ?? qq.q; qq.opts.forEach((op, j) => { op.t = v(`opt-${i}-${j}`) ?? op.t; op.o = v(`map-${i}-${j}`) ?? op.o; }); });
}
function renderBuilder() {
  const box = $('#qbBuilder'); if (!box || !qbDraft) return;
  const d = qbDraft;
  box.innerHTML = `
    <div class="field"><label for="qbTitle">Название теста</label><input id="qbTitle" data-k="title" maxlength="80" value="${esc(d.title)}" placeholder="Например: Какой ты чайный мастер?"></div>
    <div class="field"><label for="qbDesc">Описание</label><textarea id="qbDesc" data-k="desc" maxlength="160" placeholder="Коротко, о чём тест">${esc(d.desc)}</textarea></div>
    <h3>Исходы (результаты)</h3>
    ${d.outcomes.map((o, i) => `<div class="qb-block">
      <div class="two-col"><input data-k="oc-title-${i}" maxlength="60" placeholder="Название результата" value="${esc(o.title)}"><input data-k="oc-badge-${i}" maxlength="30" placeholder="Значок" value="${esc(o.badge)}"></div>
      <textarea data-k="oc-text-${i}" maxlength="300" placeholder="Описание результата">${esc(o.text)}</textarea>
      <div><button class="btn" type="button" data-qb="rmOutcome" data-i="${i}">Удалить исход</button></div></div>`).join('')}
    <div><button class="btn" type="button" data-qb="addOutcome">+ Исход</button></div>
    <h3>Вопросы и варианты ответов</h3>
    ${d.questions.map((qq, i) => `<div class="qb-block">
      <input data-k="q-${i}" maxlength="160" placeholder="Текст вопроса" value="${esc(qq.q)}">
      ${qq.opts.map((op, j) => `<div class="two-col"><input data-k="opt-${i}-${j}" maxlength="120" placeholder="Вариант ответа" value="${esc(op.t)}"><select data-k="map-${i}-${j}" aria-label="Исход варианта">${d.outcomes.map((oc, k) => `<option value="${oc.id}" ${op.o === oc.id ? 'selected' : ''}>${esc(oc.title || 'Исход ' + (k + 1))}</option>`).join('')}</select></div>`).join('')}
      <div class="row"><button class="btn" type="button" data-qb="addOpt" data-i="${i}">+ Вариант</button><button class="btn" type="button" data-qb="rmQ" data-i="${i}">Удалить вопрос</button></div></div>`).join('')}
    <div><button class="btn" type="button" data-qb="addQ">+ Вопрос</button></div>
    <button class="btn btn--amber btn--lg btn--block" type="button" data-qb="publish">Опубликовать тест</button>`;
}
$('#qbBuilder').addEventListener('click', ev => {
  const b = ev.target.closest('[data-qb]'); if (!b) return;
  const act = b.dataset.qb, i = Number(b.dataset.i);
  qbSync();
  if (act === 'publish') { publishQuiz(); return; }
  if (act === 'addOutcome') qbDraft.outcomes.push(qbNewOutcome());
  if (act === 'rmOutcome') {
    if (qbDraft.outcomes.length <= 2) { $('#qbErr').textContent = 'Нужно минимум два исхода.'; return; }
    qbDraft.outcomes.splice(i, 1);
  }
  if (act === 'addQ') {
    if (qbDraft.questions.length >= QB_MAX_Q) { $('#qbErr').textContent = 'Максимум ' + QB_MAX_Q + ' вопросов в тесте.'; return; }
    qbDraft.questions.push(qbNewQuestion(qbDraft.outcomes));
  }
  if (act === 'rmQ') qbDraft.questions.splice(i, 1);
  if (act === 'addOpt') qbDraft.questions[i].opts.push({t: '', o: qbDraft.outcomes[0].id});
  renderBuilder();
});
function publishQuiz() {
  qbSync();
  const d = qbDraft;
  const err = $('#qbErr');
  err.textContent = '';
  if (d.title.trim().length < 3) { err.textContent = 'Укажите название теста (от 3 символов).'; return; }
  const outs = d.outcomes.filter(o => o.title.trim());
  if (outs.length < 2) { err.textContent = 'Добавьте минимум два исхода с названием.'; return; }
  for (const qq of d.questions) {
    if (qq.q.trim().length < 3) { err.textContent = 'У каждого вопроса должен быть текст.'; return; }
    if (qq.opts.filter(o => o.t.trim()).length < 2) { err.textContent = 'У каждого вопроса нужно минимум два варианта ответа.'; return; }
  }
  const body = {
    title: d.title.trim(), desc: d.desc.trim(),
    outcomes: outs.map(o => ({title: o.title.trim(), text: o.text.trim(), badge: o.badge.trim()})),
    questions: d.questions.map(qq => ({
      text: qq.q.trim(),
      options: qq.opts.filter(o => o.t.trim()).map(o => ({text: o.t.trim(), outcome: Math.max(0, outs.findIndex(x => x.id === o.o))}))
    }))
  };
  run(() => api('POST', '/admin/quizzes', body), 'Тест опубликован').then(r => {
    if (r) { qbReset(); renderBuilder(); }
  });
}
$('#admQuizList').addEventListener('click', ev => {
  const b = ev.target.closest('[data-qdel]'); if (!b) return;
  run(() => api('POST', `/admin/quizzes/${Number(b.dataset.qdel)}/delete`, {}), 'Тест удалён');
});
function renderAdmNews() {
  const list = S.content.filter(c => c.kind === 'partner' || c.kind === 'culture');
  $('#admNewsList').innerHTML = list.length ? list.map(n => `<div class="partner"><div><strong>${esc(n.title)}</strong><p class="muted" style="font-size:13px">${n.kind === 'culture' ? 'Культура' : 'Партнёры'} · ${esc(n.tag)}</p></div><button class="btn" type="button" data-cdel="${n.id}">Удалить</button></div>`).join('') : '<p class="empty">Новостей пока нет</p>';
}
$('#admTabNews').addEventListener('click', () => { admTab = 'news'; renderAdmin(); });
$('#admNewsForm').addEventListener('submit', ev => {
  ev.preventDefault();
  const body = {
    kind: $('#anKind').value, tag: $('#anTag').value.trim(), title: $('#anTitle').value.trim(),
    body: $('#anBody').value.trim(), color: $('#anColor').value, key: $('#anKey').value
  };
  setErr('anErr', '');
  if (body.title.length < 3) { setErr('anErr', 'Заголовок: от 3 символов'); return; }
  run(() => api('POST', '/admin/content', body), 'Новость опубликована').then(r => {
    if (r) { $('#anTag').value = ''; $('#anTitle').value = ''; $('#anBody').value = ''; renderAdmin(); }
  });
});
$('#admNewsList').addEventListener('click', ev => {
  const b = ev.target.closest('[data-cdel]'); if (!b) return;
  run(() => api('POST', `/admin/content/${Number(b.dataset.cdel)}/delete`, {}), 'Новость удалена');
});
$('#adminToggle').addEventListener('click', () => {
  adminMode = !adminMode;
  renderHeader();
  toast(adminMode ? tr('adminOn') : tr('adminOff'));
  if (adminMode) { if (location.hash === '#admin') route(); else location.hash = 'admin'; }
  else if (currentView() === 'admin') location.hash = 'index';
});

/* Экран «Все мероприятия» и фильтры */
$('#regionPills').addEventListener('click', ev => {
  const b = ev.target.closest('[data-region]'); if (!b) return;
  region = b.dataset.region; renderCatalog();
});
$('#filterToggle').addEventListener('click', () => {
  const f = $('#filters'); f.hidden = !f.hidden;
  $('#filterToggle').setAttribute('aria-expanded', String(!f.hidden));
});
$('#fApply').addEventListener('click', () => {
  filt = {
    from: $('#fFrom').value, to: $('#fTo').value,
    avail: $('input[name=avail]:checked').value,
    price: $('input[name=price]:checked').value,
    ltype: ($('input[name=ltype]:checked') || {value: 'all'}).value
  };
  renderCatalog();
});
$('#fReset').addEventListener('click', () => {
  filt = {from: '', to: '', avail: 'all', price: 'all', ltype: 'all'};
  region = 'all';
  $('#fFrom').value = ''; $('#fTo').value = '';
  $('input[name=avail][value=all]').checked = true;
  $('input[name=price][value=all]').checked = true;
  renderLtypeFilter();
  renderCatalog();
  renderRegionPills();
});

/* Закрепление и кнопки экрана события */
$('#evBtn').addEventListener('click', () => {
  const e = eventById(currentId); if (!e) return;
  if (!S.me) { requireAuth(tr('loginToJoin')); return; }
  if (e.isRegistered) cancelSignUp(e.id); else signUp(e.id);
});
$('#backBtn').addEventListener('click', () => { location.hash = previousPage || 'communities'; });

/* Модальные окна */
const MODALS = {
  ru: {
    about: `<h2>О проекте</h2><p>AKARI — платформа для культурных и фандом-встреч офлайн в Москве. Люди находят друг друга по интересам: к-поп, кино, арт, кухня и настолки.</p>
      <ul><li>Организаторы публикуют мероприятия, участники записываются и видят свободные места.</li><li>Безопасные встречи в общественных местах: кафе, выставки, парки.</li><li>Клубы по интересам и страны: от Японии и Кореи до Казахстана и Непала.</li></ul>`,
    rules: `<h2>Правила сообщества</h2><ul>
      <li>Уважайте участников: без травли, дискриминации и давления.</li>
      <li>Приходите вовремя. Отменить запись можно не позднее чем за 24 часа до начала.</li>
      <li>Встречайтесь только в общественных местах. Не зовите участников в личные пространства.</li>
      <li>Адрес открывается за 24 часа до начала, если записалось не меньше 3 участников.</li>
      <li>Не публикуйте фото и данные других участников без их согласия.</li></ul>`,
    contacts: `<h2>Контакты</h2><ul>
      <li>Поддержка участников: help@akari-meetups.ru</li><li>Telegram: @akari_support</li><li>Инстаграм: @akari.meetups</li>
      <li>Партнеры и организаторы: partners@akari-meetups.ru</li><li>Офис: Москва, ул. Покровка, 27, м. Чистые пруды</li></ul>
      <p>Мы отвечаем в течение 2 рабочих дней.</p>`,
    tips: `<h2>Советы</h2>
      <h3>Для первой встречи</h3><ul>
      <li>Придите за 5–10 минут до начала: проще найти свою группу и осмотреться.</li>
      <li>Начните знакомство с простого вопроса, например: «Какое корейское кино вы смотрели последним?»</li>
      <li>Не нужно знать весь фандом: интерес важнее знаний.</li></ul>
      <h3>Как выбрать кафе-партнёра в Москве</h3><ul>
      <li>Смотрите на станцию метро: удобно, когда до неё 5–7 минут пешком.</li>
      <li>Проверьте, есть ли бронь стола для группы от 3 человек.</li>
      <li>Уточните скидку или купон на карточке партнёра до оплаты.</li></ul>
      <h3>Как использовать купоны Akari</h3><ul>
      <li>Купон приходит в письме-билете за 24 часа до встречи, если набралось 3 участника.</li>
      <li>Покажите промокод на кассе. Один купон — на одного участника.</li>
      <li>Купон действует только на площадке, указанной в карточке мероприятия.</li></ul>
      <h3>Для организаторов</h3><ul>
      <li>Опишите встречу в 1–2 предложениях и напишите, что взять с собой.</li>
      <li>Выбирайте площадку-партнёра: там проще забронировать стол.</li></ul>`
  },
  en: {
    about: `<h2>About</h2><p>AKARI is a platform for offline cultural and fandom meetups in Moscow. People find each other by interest: K-pop, film, art, cooking and board games.</p>
      <ul><li>Organisers publish events, participants book seats and see free places.</li><li>Safe meetings in public places: cafés, exhibitions, parks.</li><li>Interest clubs and countries: from Japan and Korea to Kazakhstan and Nepal.</li></ul>`,
    rules: `<h2>Community rules</h2><ul>
      <li>Respect everyone: no bullying, discrimination or pressure.</li>
      <li>Arrive on time. You can cancel a booking up to 24 hours before the start.</li>
      <li>Meet only in public places. Do not invite participants into private spaces.</li>
      <li>The address opens 24 hours before the start if at least 3 people have booked.</li>
      <li>Do not publish photos or personal data of other participants without consent.</li></ul>`,
    contacts: `<h2>Contacts</h2><ul>
      <li>Participant support: help@akari-meetups.ru</li><li>Telegram: @akari_support</li><li>Instagram: @akari.meetups</li>
      <li>Partners and organisers: partners@akari-meetups.ru</li><li>Office: Moscow, Pokrovka St., 27, Chistye Prudy metro</li></ul>
      <p>We reply within 2 business days.</p>`,
    tips: `<h2>Tips</h2>
      <h3>For your first meetup</h3><ul>
      <li>Arrive 5–10 minutes early: it is easier to find your group and look around.</li>
      <li>Break the ice with a simple question, for example: “Which Korean film did you watch last?”</li>
      <li>You do not need to know the whole fandom. Curiosity matters more.</li></ul>
      <h3>How to choose a partner café in Moscow</h3><ul>
      <li>Check the metro station: it is easier when it is a 5–7 minute walk away.</li>
      <li>Check that a table can be booked for groups of 3 or more.</li>
      <li>Check the discount or coupon on the partner card before you pay.</li></ul>
      <h3>How to use Akari coupons</h3><ul>
      <li>The coupon arrives in the ticket email 24 hours before the meetup, once 3 people have booked.</li>
      <li>Show the promo code at the till. One coupon per participant.</li>
      <li>The coupon works only at the venue listed on the event card.</li></ul>
      <h3>For organisers</h3><ul>
      <li>Describe the meetup in 1–2 sentences and say what to bring.</li>
      <li>Choose a partner venue: it is easier to book a table there.</li></ul>`
  }
};
function openModal(key) {
  $('#modalBody').innerHTML = MODALS[lang][key] || '';
  $('#modal').hidden = false;
  $('#modalClose').focus();
}
function closeModal() { $('#modal').hidden = true; }
$$('[data-modal]').forEach(a => a.addEventListener('click', ev => { ev.preventDefault(); openModal(a.dataset.modal); }));
$('#modalClose').addEventListener('click', closeModal);
$('#modal').addEventListener('click', ev => { if (ev.target.id === 'modal') closeModal(); });
document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && !$('#modal').hidden) closeModal(); });

/* Главная: факты, новости, карусель */
$('#factNext').addEventListener('click', showFact);
$('#randomBtn').addEventListener('click', () => {
  if (matchMedia('(max-width: 860px)').matches) {
    const open = S.events.filter(e => !isEnded(e));
    if (!open.length) { toast('Сейчас нет мероприятий'); return; }
    openEvent(open[Math.floor(Math.random() * open.length)].id);
    return;
  }
  runAkari();
});
$('#newsTabs').addEventListener('click', ev => {
  const b = ev.target.closest('[data-news]'); if (!b) return;
  newsFilter = b.dataset.news; renderNews();
});
$('#newsPrev').addEventListener('click', () => $('#newsTrack').scrollBy({left: -320, behavior: 'smooth'}));
$('#newsNext').addEventListener('click', () => $('#newsTrack').scrollBy({left: 320, behavior: 'smooth'}));
$('#upcomingList').addEventListener('click', ev => {
  const b = ev.target.closest('[data-ticket]'); if (b) openTicket(Number(b.dataset.ticket));
});
$('#newEventBtn').addEventListener('click', () => openCreate(null));

/* Клики по карточкам и закладкам (закладка перехватывается, карточка не открывается) */
document.addEventListener('click', ev => {
  const bm = ev.target.closest('[data-save]');
  if (bm) { ev.preventDefault(); ev.stopPropagation(); toggleSave(Number(bm.dataset.save)); return; }
  const signup = ev.target.closest('[data-signup]');
  if (signup) { signUp(Number(signup.dataset.signup)); return; }
  const t = ev.target.closest('[data-open]');
  if (!t) return;
  const inner = ev.target.closest('a, button');
  if (inner && inner !== t) return;
  ev.preventDefault();
  openEvent(Number(t.dataset.open));
}, true);
document.addEventListener('click', ev => {
  const l = ev.target.closest('[data-lang]');
  if (l) setLang(l.dataset.lang);
});
$$('a.logo[href="#index"]').forEach(a => a.addEventListener('click', ev => {
  if (location.hash === '' || location.hash === '#index') { ev.preventDefault(); runAkari(); }
}));

/* Старт: состояние с сервера, затем маршрут */
(async function boot() {
  try { lang = localStorage.getItem('akari-lang') === 'en' ? 'en' : 'ru'; } catch (e) { lang = 'ru'; }
  try {
    await loadState();
  } catch (err) {
    toast('Не удалось загрузить данные: ' + err.message);
  }
  applyLang();
  renderHeader();
  renderRegionPills();
  renderLtypeFilter();
  renderCreateOptions();
  window.addEventListener('hashchange', route);
  route();
})();
