/* Общий слой: иллюстрации, переводы, запросы к API и состояние, которое приходит с сервера. */

const HEX = {amber:'#FFB000', pink:'#FFD6EC', bubblegum:'#FF7AC8', aqua:'#6FE3FF', lime:'#D6FF5C', mint:'#D9F5E2', gray:'#E2E2E2'};

// Мотив рисунка по стране. Страны без своего мотива получают «фонарь».
const MOTIF_OF = {
  'japan':'pagoda', 'thailand':'pagoda',
  'south-korea':'city', 'malaysia':'city', 'singapore':'city',
  'china':'lantern', 'vietnam':'lantern',
  'india':'lotus', 'nepal':'lotus', 'sri-lanka':'lotus',
  'indonesia':'mountains', 'philippines':'mountains', 'mongolia':'mountains', 'taiwan':'mountains',
  'kazakhstan':'arch', 'uzbekistan':'arch'
};
const MOTIFS = {
  pagoda:'<g fill="#FFF6D6" stroke="#111" stroke-width="2"><path d="M148 234H252L240 218H160Z"/><path d="M162 218H238L228 200H172Z"/><path d="M174 200H226L218 184H182Z"/><path d="M188 184H212L200 160Z"/></g>',
  lantern:'<g stroke="#111" stroke-width="2"><path d="M110 80V120M290 110V142"/><ellipse cx="110" cy="150" rx="26" ry="34" fill="#FF2E6E"/><rect x="100" y="182" width="20" height="6" fill="#111"/><ellipse cx="290" cy="172" rx="22" ry="28" fill="#FFF6D6"/><rect x="281" y="198" width="18" height="6" fill="#111"/></g>',
  lotus:'<g fill="#FFF6D6" stroke="#111" stroke-width="2"><path d="M200 236Q168 196 200 140Q232 196 200 236Z"/><path d="M200 236Q140 214 146 176Q186 190 200 236Z"/><path d="M200 236Q260 214 254 176Q214 190 200 236Z"/></g>',
  mountains:'<path d="M0 236L70 150L120 200L190 112L260 206L320 160L400 236Z" fill="#111"/><path d="M190 112L206 136L196 132L186 140Z" fill="#FFF6D6"/>',
  arch:'<path d="M136 236V150Q136 96 200 96Q264 96 264 150V236Z" fill="#111"/><path d="M200 128L212 150L200 172L188 150Z" fill="#FFF6D6"/>',
  city:'<g fill="#111"><rect x="70" y="150" width="34" height="86"/><rect x="108" y="120" width="26" height="116"/><rect x="138" y="170" width="30" height="66"/><rect x="236" y="130" width="30" height="106"/><rect x="270" y="96" width="24" height="140"/><rect x="298" y="160" width="36" height="76"/></g>'
};
/** Иллюстрация: ретро-солнце, полосы и сетка, мотив страны. */
function cover(key, color) {
  const bg = HEX[color] || HEX.amber;
  const motif = MOTIFS[MOTIF_OF[key]] || MOTIFS.lantern;
  return `<svg class="art" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect width="400" height="300" fill="${bg}"/>
    <circle cx="200" cy="150" r="84" fill="#FF2E6E"/>
    <rect x="100" y="150" width="200" height="5" fill="${bg}"/><rect x="100" y="166" width="200" height="5" fill="${bg}"/><rect x="100" y="182" width="200" height="6" fill="${bg}"/><rect x="100" y="198" width="200" height="8" fill="${bg}"/>
    <g stroke="#111" stroke-width="1.5" opacity=".3" fill="none"><path d="M0 240H400M0 258H400M0 276H400M0 296H400"/><path d="M200 240L-80 310M200 240L480 310M200 240L110 310M200 240L290 310"/></g>
    <circle cx="40" cy="40" r="2.5" fill="#111"/><circle cx="352" cy="58" r="2" fill="#111"/><circle cx="330" cy="30" r="1.5" fill="#111"/>
    ${motif}
  </svg>`;
}
const PRESET_KEYS = ['japan', 'china', 'india', 'kazakhstan', 'indonesia', 'south-korea'];
const PRESET_COLORS = ['amber', 'aqua', 'bubblegum', 'lime', 'mint', 'pink'];

/* Язык интерфейса. RU по умолчанию, переключатель RU / EN в шапке. */
let lang = 'ru';
const T = {
  ru: {
    nav_quizzes:'Тесты', quizzesHead:'Тесты', quizzesSub:'Короткие тесты про культуру Азии. Пройдите тест и сохраните результат в личный кабинет.', startQuiz:'Пройти тест', questionsCount:'вопросов', quizQ:'Вопрос', quitQuiz:'Выйти из теста', resultHead:'Ваш результат', saveDone:'Сохранено в личный кабинет', retake:'Пройти ещё раз', allQuizzes:'Все тесты', mustLogin:'Войдите, чтобы сохранить результат', myQuizResults:'Результаты тестов', quizResultsSub:'Пройденные тесты, значки и даты', noQuizResults:'Вы ещё не проходили тесты. Откройте раздел «Тесты».', quizHidden:'Тест пройден', quizHiddenText:'Результат скрыт. Зарегистрируйтесь или войдите, чтобы увидеть его и сохранить в личный кабинет.', registerBtn:'Зарегистрироваться', loginBtn:'Войти',
    login:'Войти', signup:'Регистрация', loginTitle:'Вход', submitReg:'Зарегистрироваться', submitLogin:'Войти', haveAcc:'Уже есть аккаунт?', noAcc:'Нет аккаунта?', cabinet:'Личный кабинет', logout:'Выйти',
    nav_all:'Все мероприятия', nav_saved:'Закладки', heroTitle:'Встречи по культуре Азии', heroText:'Фандомы, выставки и фестивали в Москве и рядом с вами. Выберите мероприятие или откройте случайную карточку.', randomCard:'Случайная карточка',
    upcomingHead:'Ваши ближайшие мероприятия', goCabinet:'В личный кабинет', upcomingEmpty:'Вы пока никуда не записаны. Откройте <a href="#communities">каталог мероприятий</a>.', cabinetLink:'Личный кабинет',
    factsHead:'Интересные факты о культуре', factsHint:'Нажмите, чтобы открыть следующий факт', factNext:'Следующий факт',
    newsHead:'Новости', tabAll:'Все', tabPartners:'Партнёры', tabCulture:'Культура',
    fieldNick:'Никнейм', fieldMail:'Логин (email)', fieldPass:'Пароль', fieldPass2:'Повторите пароль',
    cabHead:'Личный кабинет', cabSub:'Календарь ваших записей на встречи', profileHead:'Профиль', avatarLbl:'Аватар', uploadPhoto:'Загрузить фото', bioLabel:'О себе', bioPh:'Любимые фандомы, хобби, чай или еда', saveBtn:'Сохранить', guest:'Участник', nickSaved:'Никнейм обновлён', bioSaved:'Профиль сохранён', photoErr:'Выберите файл изображения',
    visited:'Посещено встреч', orgDone:'Подтверждено как организатор', nextBooking:'Ближайшая запись', myEvents:'Мои мероприятия', openAccess:'Открытый тестовый доступ: создавать встречи сейчас может каждый участник', createBtn:'+ Создать мероприятие', checkinHead:'Чек-ин встреч', checkinSub:'Отметьте участников, которые пришли', myBookings:'Мои записи', bookingsSub:'Подтвердите посещение кодом от организатора', edit:'Редактировать', del:'Удалить', statusOpen:'Запись открыта', booked:'Вы записаны', notBooked:'Вы не записаны', openBtn:'Открыть', linkBtn:'Посмотреть ссылку', attendedBtn:'Посещено', confirmAttend:'Подтвердить посещение', pending:'Ожидается', present:'Пришёл', markPresent:'Отметить присутствие', unmark:'Снять отметку', confirmEvent:'Подтвердить встречу', confirmedTag:'Подтверждено', organizerTag:'Организатор', demoTag:'демо', rosterEmpty:'Пока никто не записался', createFirst:'Создайте мероприятие, чтобы здесь появился код подтверждения.', notBookedYet:'Вы пока никуда не записаны.', noEvents:'Вы ещё не создали ни одного мероприятия.', noUpcoming:'Пока нет записей.', ticketBtn:'Открыть билет',
    catHead:'Все мероприятия', found:'Найдено', moscow:'Москва', feedFrom:'лента начинается с выбранного мероприятия', filtersBtn:'Фильтры', allRegions:'Все регионы', fromLbl:'С', toLbl:'По', availLbl:'Доступность', allLbl:'Все', openLbl:'Свободные', fullLbl:'Занятые', budgetLbl:'Бюджет', paidLbl:'Платные', freeLbl:'Бесплатные', ltypeLbl:'Тип локации', allTypes:'Все типы', resetBtn:'Сбросить', applyBtn:'Применить', nothingFound:'Ничего не найдено. Сбросьте фильтры.',
    backBtn:'← Назад', venueLbl:'Локация', partnerLbl:'Партнёр', priceLbl:'Бюджет', dateLbl:'Дата', durationLbl:'Продолжительность встречи', organizerLbl:'Организатор', similarHead:'Похожие мероприятия', savedHead:'Мои закладки', savedEmpty:'В закладках пока пусто. Нажмите на закладку в левом верхнем углу карточки мероприятия.', savedCountLbl:'В закладках',
    createHead:'Создание карточки мероприятия', editHead:'Редактирование мероприятия', createSubmit:'Создать мероприятие', saveChanges:'Сохранить изменения', cTitleLbl:'Мероприятие (1–2 предложения)', typeLbl:'Тип локации', entryLbl:'Условия входа', entryFree:'Бесплатно', entryPaid:'Платно', addrLbl:'Адрес площадки в Москве', mapLbl:'Ссылка на карту (Яндекс Карты / 2ГИС)', seatsLbl:'Количество участников', cRegionLbl:'Страна культуры', tagsLbl:'Тег', fromTime:'От', untilTime:'До', photoHint:'Фото необязательно. Пока его нет, на карточке показывается иллюстрация страны.', platformLbl:'Платформа', linkLbl:'Ссылка на беседу или созвон', pickVenue:'Выбрать площадку', pickedVenue:'Выбрана', noPartners:'Площадок-партнёров в этой категории пока нет. Укажите адрес вручную.', partnersLbl:'Площадки-партнёры Akari в Москве', partnerSite:'Сайт партнёра ↗',
    noSeats:'Мест нет', open:'Свободно', closedFull:'Занято · запись закрыта', bookingClosed:'Запись закрыта', partnerAkari:'Партнёр Akari', online:'Онлайн', cancelBook:'Отменить запись', joinBtn:'Записаться', loginToJoin:'Войдите, чтобы записаться', signupHint:'Запись открыта. Встреча состоится, если наберётся 3 участника.', cancelHint:'Вы записаны. Отписаться можно до 24 часов до начала.', cancelLocked:'Отписаться от мероприятия нельзя менее чем за 24 часа до начала', closedHint:'Запись закрыта: до начала меньше 24 часов.', fullHint:'Все места заняты.', ownerHint:'Вы организатор этого мероприятия', signupSaved:'Вы записаны на встречу', cancelDone:'Запись отменена',
    reviewsHead:'Отзывы', reviewLbl:'Ваша оценка встречи', reviewPh:'Что понравилось на встрече?', reviewBtn:'Оставить отзыв', reviewSaved:'Спасибо за отзыв', noReviews:'Отзывов пока нет', avgLbl:'Средняя оценка', reviewLocked:'Оставить отзыв можно после посещения встречи',
    footDesc:'Платформа для встреч по культуре Азии в Москве.', footRes:'Ресурсы', footPlat:'Платформа', footAcc:'Аккаунт', footCreate:'Создать мероприятие', about:'О проекте', rules:'Правила', contacts:'Контакты', tips:'Советы', footCopy:'© AKARI. Демо-версия на PHP и MySQL.',
    admHead:'Админ-панель', admSub:'Справочники платформы: типы локаций, партнёрские площадки и тесты.', admTabTypes:'Типы локаций', admTabPartners:'Партнёрские площадки', admTabQuizzes:'Управление тестами', addType:'Добавить тип', addPartner:'Добавить площадку', admQuizList:'Опубликованные тесты', admQuizNew:'Новый тест', admQuizHint:'Заполните название, исходы, вопросы и варианты. Каждый вариант связывается с исходом.', adminOnly:'Включите админ-режим в шапке, чтобы открыть эту страницу.',
    adminOn:'Админ-режим включён', adminOff:'Админ-режим выключен', adminRole:'Доступ только для администратора'
  },
  en: {
    nav_quizzes:'Quizzes', quizzesHead:'Quizzes', quizzesSub:'Short quizzes about Asian culture. Take one and save your result to your account.', startQuiz:'Start quiz', questionsCount:'questions', quizQ:'Question', quitQuiz:'Exit quiz', resultHead:'Your result', saveDone:'Saved to your account', retake:'Take again', allQuizzes:'All quizzes', mustLogin:'Log in to save your result', myQuizResults:'Quiz results', quizResultsSub:'Completed quizzes, badges and dates', noQuizResults:'You have not taken any quizzes yet. Open the "Quizzes" section.', quizHidden:'Quiz completed', quizHiddenText:'The result is hidden. Sign up or log in to see it and save it to your account.', registerBtn:'Sign up', loginBtn:'Log in',
    login:'Log in', signup:'Sign up', loginTitle:'Log in', submitReg:'Create account', submitLogin:'Log in', haveAcc:'Already have an account?', noAcc:'No account yet?', cabinet:'My account', logout:'Log out',
    nav_all:'All events', nav_saved:'Bookmarks', heroTitle:'Meetups about Asian culture', heroText:'Fandoms, exhibitions and festivals in Moscow and near you. Pick an event or open a random card.', randomCard:'Random card',
    upcomingHead:'Your upcoming events', goCabinet:'Go to my account', upcomingEmpty:'You have no bookings yet. Open the <a href="#communities">event catalogue</a>.', cabinetLink:'My account',
    factsHead:'Culture facts', factsHint:'Click to open the next fact', factNext:'Next fact',
    newsHead:'News', tabAll:'All', tabPartners:'Partners', tabCulture:'Culture',
    fieldNick:'Nickname', fieldMail:'Login (email)', fieldPass:'Password', fieldPass2:'Repeat password',
    cabHead:'My account', cabSub:'Calendar of your meetup bookings', profileHead:'Profile', avatarLbl:'Avatar', uploadPhoto:'Upload photo', bioLabel:'About me', bioPh:'Favourite fandoms, hobbies, tea or food', saveBtn:'Save', guest:'Member', nickSaved:'Nickname updated', bioSaved:'Profile saved', photoErr:'Please choose an image file',
    visited:'Meetups attended', orgDone:'Confirmed as organiser', nextBooking:'Next booking', myEvents:'My events', openAccess:'Open test access: every member can create meetups right now', createBtn:'+ Create event', checkinHead:'Meetup check-in', checkinSub:'Mark the participants who came', myBookings:'My bookings', bookingsSub:'Confirm your attendance with the organiser\'s code', edit:'Edit', del:'Delete', statusOpen:'Booking open', booked:'You are booked', notBooked:'Not booked', openBtn:'Open', linkBtn:'View link', attendedBtn:'Attended', confirmAttend:'Confirm attendance', pending:'Expected', present:'Attended', markPresent:'Mark attendance', unmark:'Remove mark', confirmEvent:'Confirm meetup', confirmedTag:'Confirmed', organizerTag:'Organiser', demoTag:'demo', rosterEmpty:'Nobody has booked yet', createFirst:'Create an event to see its confirmation code here.', notBookedYet:'You have no bookings yet.', noEvents:'You have not created any events yet.', noUpcoming:'No bookings yet.', ticketBtn:'Open ticket',
    catHead:'All events', found:'Found', moscow:'Moscow', feedFrom:'feed starts from the selected event', filtersBtn:'Filters', allRegions:'All regions', fromLbl:'From', toLbl:'To', availLbl:'Availability', allLbl:'All', openLbl:'Open', fullLbl:'Full', budgetLbl:'Budget', paidLbl:'Paid', freeLbl:'Free', ltypeLbl:'Venue type', allTypes:'All types', resetBtn:'Reset', applyBtn:'Apply', nothingFound:'Nothing found. Reset the filters.',
    backBtn:'← Back', venueLbl:'Venue', partnerLbl:'Partner', priceLbl:'Price', dateLbl:'Date', durationLbl:'Duration', organizerLbl:'Organiser', similarHead:'Similar events', savedHead:'My bookmarks', savedEmpty:'No bookmarks yet. Tap the bookmark in the top-left corner of an event card.', savedCountLbl:'Bookmarks',
    createHead:'Create event card', editHead:'Edit event', createSubmit:'Create event', saveChanges:'Save changes', cTitleLbl:'Event (1–2 sentences)', typeLbl:'Venue type', entryLbl:'Entry', entryFree:'Free', entryPaid:'Paid', addrLbl:'Venue address in Moscow', mapLbl:'Map link (Yandex Maps / 2GIS)', seatsLbl:'Number of participants', cRegionLbl:'Culture country', tagsLbl:'Tag', fromTime:'From', untilTime:'To', photoHint:'Photo is optional. Until you add one, the card shows a country illustration.', platformLbl:'Platform', linkLbl:'Chat or call link', pickVenue:'Choose venue', pickedVenue:'Selected', noPartners:'There are no partner venues in this category yet. Enter the address manually.', partnersLbl:'Akari partner venues in Moscow', partnerSite:'Partner website ↗',
    noSeats:'No seats left', open:'Open', closedFull:'Full · booking closed', bookingClosed:'Booking closed', partnerAkari:'Akari partner', online:'Online', cancelBook:'Cancel booking', joinBtn:'Join', loginToJoin:'Log in to join', signupHint:'Booking is open. The meetup goes ahead if 3 people join.', cancelHint:'You are booked. You can cancel up to 24 hours before the start.', cancelLocked:'You cannot cancel less than 24 hours before the start', closedHint:'Booking closed: less than 24 hours before the start.', fullHint:'All seats are taken.', ownerHint:'You are the organiser of this event', signupSaved:'You are booked for the meetup', cancelDone:'Booking cancelled',
    reviewsHead:'Reviews', reviewLbl:'Your rating of the meetup', reviewPh:'What did you enjoy at the meetup?', reviewBtn:'Leave a review', reviewSaved:'Thank you for your review', noReviews:'No reviews yet', avgLbl:'Average rating', reviewLocked:'You can leave a review after attending the meetup',
    footDesc:'A platform for meetups about Asian culture in Moscow.', footRes:'Resources', footPlat:'Platform', footAcc:'Account', footCreate:'Create event', about:'About', rules:'Rules', contacts:'Contacts', tips:'Tips', footCopy:'© AKARI. Demo version on PHP and MySQL.',
    admHead:'Admin panel', admSub:'Platform directories: venue types, partner venues and quizzes.', admTabTypes:'Venue types', admTabPartners:'Partner venues', admTabQuizzes:'Manage quizzes', addType:'Add type', addPartner:'Add venue', admQuizList:'Published quizzes', admQuizNew:'New quiz', admQuizHint:'Fill in the title, outcomes, questions and answers. Each answer is linked to an outcome.', adminOnly:'Turn on admin mode in the header to open this page.',
    adminOn:'Admin mode on', adminOff:'Admin mode off', adminRole:'Administrators only'
  }
};
const tr = k => (T[lang] && T[lang][k] !== undefined) ? T[lang][k] : (T.ru[k] !== undefined ? T.ru[k] : k);

/* Состояние, которое приходит с сервера (GET /api/state). Клиент его не меняет напрямую. */
const S = {
  me: null, isAdmin: false, organizerMin: 0,
  regions: [], venueTypes: [], partners: [], events: [], content: [], quizzes: [], quizResults: [],
  stats: {visited: 0, orgConfirmed: 0}
};
const regName = code => { const r = S.regions.find(x => x.code === code); return r ? (lang === 'en' ? r.nameEn : r.nameRu) : code; };
const ltLabel = code => { const t = S.venueTypes.find(x => x.code === code); return t ? (lang === 'en' ? t.labelEn : t.labelRu) : code; };
const partnerById = id => S.partners.find(p => p.id === id) || null;
const eventById = id => S.events.find(e => e.id === id) || null;

/** Запрос к API. Ошибки приходят как {error}; здесь они превращаются в исключение с текстом. */
async function api(method, path, body) {
  const res = await fetch('/api' + path, {
    method,
    credentials: 'same-origin',
    headers: body !== undefined ? {'Content-Type': 'application/json'} : {},
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  let data = {};
  try { data = await res.json(); } catch (e) { data = {}; }
  if (!res.ok) {
    const err = new Error(data.error || 'Сервис временно недоступен');
    err.status = res.status;
    throw err;
  }
  return data;
}
async function loadState() {
  Object.assign(S, await api('GET', '/state'));
}
