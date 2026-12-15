// Presentation data from the GoMeet Web R103 achievement catalogue.
// TrophiesScreen filters the streak metric from this catalogue.
const catalog = [
  {"id": "reward_first_paid", "group": "guest", "name": "Погнали!", "description": "Вы купили билет и пришли на событие GOMEET. Платёж и вход подтверждены.", "art": "pognali", "source": "badges/guest/pognali.svg", "image": "badges/guest/pognali.png"},
  {"id": "reward_first_attendance", "group": "guest", "name": "Дебют", "description": "Вы впервые пришли на событие GOMEET. Вход подтверждён чек-ином.", "art": "debut", "source": "badges/guest/debut.svg", "image": "badges/guest/debut.png"},
  {"id": "reward_three_categories", "group": "guest", "name": "Исследователь", "description": "Вы исследовали три категории событий. Каждое посещение подтверждено чек-ином.", "art": "explorer", "source": "badges/guest/explorer.svg", "image": "badges/guest/explorer.png"},
  {"id": "reward_one_organizer_three", "group": "guest", "name": "Завсегдатай", "description": "Вы вернулись к одному организатору на три разных события. Несколько билетов на одно событие считаются одним посещением.", "art": "regular", "source": "badges/guest/regular.svg", "image": "badges/guest/regular.png"},
  {"id": "reward_new_organizer_twenty", "group": "guest", "name": "Открыл движ", "description": "Вы были одним из первых 20 разных гостей организатора, который создал своё первое событие после запуска наград. Учитывался подтверждённый чек-ин оплаченного билета, а не время покупки.", "art": "opened", "source": "badges/guest/opened.svg", "image": "badges/guest/opened.png"},
  {"id": "reward_ambassador", "group": "guest", "name": "Амбассадор", "description": "Вы помогли десяти друзьям прийти на события GOMEET. Награда подтверждена после проверки.", "art": "ambassador", "source": "badges/guest/ambassador.svg", "image": "badges/guest/ambassador.png"},
  {"id": "reward_org_verified", "group": "organizer", "name": "Проверено", "description": "Ваша верификация организатора подтверждена командой GOMEET. Значок показывается, пока статус действует.", "art": "verified", "source": "verified-master.svg", "image": "verified-master.svg"},
  {"id": "reward_org_created", "group": "organizer", "name": "Готов к делу", "description": "Вы создали первое событие GOMEET. Можно готовить встречу гостей.", "art": "created", "source": "badges/organizer/created.svg", "image": "badges/organizer/created.svg"},
  {"id": "reward_org_first_admission", "group": "organizer", "name": "Первый движ", "description": "На ваше событие пришёл первый гость. Его вход подтверждён чек-ином.", "art": "first-admission", "source": "badges/organizer/first-admission.svg", "image": "badges/organizer/first-admission.svg"},
  {"id": "reward_org_100", "group": "organizer", "name": "Сотка", "description": "Гости использовали 100 оплаченных билетов на ваших событиях. Каждый вход подтверждён чек-ином.", "art": "100", "source": "badges/organizer/100.svg", "image": "badges/organizer/100.svg"},
  {"id": "reward_org_500", "group": "organizer", "name": "Пятьсот", "description": "Гости использовали 500 оплаченных билетов на ваших событиях. Каждый вход подтверждён чек-ином.", "art": "500", "source": "badges/organizer/500.svg", "image": "badges/organizer/500.svg"},
  {"id": "reward_org_1000", "group": "organizer", "name": "Тысяча", "description": "Гости использовали 1000 оплаченных билетов на ваших событиях. Каждый вход подтверждён чек-ином.", "art": "1000", "source": "badges/organizer/1000.svg", "image": "badges/organizer/1000.svg"},
  {"id": "reward_org_three_months", "group": "organizer", "name": "Без пауз", "description": "Ваши события проходили три календарных месяца подряд. Для каждого месяца подтверждён хотя бы один чек-ин; месяц определяется по дате начала события в Москве.", "art": "three-months", "source": "badges/organizer/three-months.svg", "image": "badges/organizer/three-months.svg"},
  {"id": "reward_org_sellout", "group": "organizer", "name": "Аншлаг", "description": "На одном вашем событии использовали все места: платные и бесплатные. Цель — не меньше 20 и равна наибольшей вместимости после первого оформленного билета. Уменьшение лимита не снижает цель; безлимитные события не участвуют.", "art": "sellout", "source": "badges/organizer/sellout.svg", "image": "badges/organizer/sellout.svg"},
  {"id": "first_step", "group": "guest", "name": "Первый шаг", "description": "Возьми билет на любое событие — даже бесплатный", "art": "flag", "source": "badges/feather/flag.svg", "image": "badges/feather/flag.svg", "legacy": true},
  {"id": "debut", "group": "guest", "name": "Дебют", "description": "Купи первый платный билет", "art": "tag", "source": "badges/feather/tag.svg", "image": "badges/feather/tag.svg", "legacy": true},
  {"id": "hooked", "group": "guest", "name": "Втянулся", "description": "Посети 5 событий", "art": "trending-up", "source": "badges/feather/trending-up.svg", "image": "badges/feather/trending-up.svg", "legacy": true},
  {"id": "svoi", "group": "guest", "name": "Свой", "description": "Посети 20 событий", "art": "zap", "source": "badges/feather/zap.svg", "image": "badges/feather/zap.svg", "legacy": true},
  {"id": "legend", "group": "guest", "name": "Легенда", "description": "Посети 100 событий", "art": "award", "source": "badges/feather/award.svg", "image": "badges/feather/award.svg", "legacy": true},
  {"id": "magnet", "group": "guest", "name": "Магнит", "description": "Приведи друга — он должен купить билет", "art": "user-plus", "source": "badges/feather/user-plus.svg", "image": "badges/feather/user-plus.svg", "legacy": true},
  {"id": "hub", "group": "guest", "name": "Точка сбора", "description": "Приведи 10 друзей", "art": "users", "source": "badges/feather/users.svg", "image": "badges/feather/users.svg", "legacy": true},
  {"id": "pioneer", "group": "guest", "name": "Первопроходец", "description": "Один из первых 500 пользователей", "art": "compass", "source": "badges/feather/compass.svg", "image": "badges/feather/compass.svg", "legacy": true},
  {"id": "zero", "group": "guest", "name": "Нулевой", "description": "Тестировал приложение до запуска", "art": "terminal", "source": "badges/feather/terminal.svg", "image": "badges/feather/terminal.svg", "legacy": true},
  {"id": "opening", "group": "organizer", "name": "Открытие", "description": "Проведи первое событие (от 10 участников)", "art": "sunrise", "source": "badges/feather/sunrise.svg", "image": "badges/feather/sunrise.svg", "legacy": true},
  {"id": "verified", "group": "organizer", "name": "Проверен", "description": "Пройди верификацию по ИНН", "art": "check-circle", "source": "badges/feather/check-circle.svg", "image": "badges/feather/check-circle.svg", "legacy": true},
  {"id": "active", "group": "organizer", "name": "В деле", "description": "Проведи 5 событий", "art": "radio", "source": "badges/feather/radio.svg", "image": "badges/feather/radio.svg", "legacy": true},
  {"id": "master", "group": "organizer", "name": "Мастер", "description": "Проведи 20 событий", "art": "star", "source": "badges/feather/star.svg", "image": "badges/feather/star.svg", "legacy": true},
  {"id": "org_legend", "group": "organizer", "name": "Легенда Движа", "description": "Проведи 50 событий", "art": "award", "source": "badges/feather/award.svg", "image": "badges/feather/award.svg", "legacy": true},
  {"id": "mentor", "group": "organizer", "name": "Наставник", "description": "Приведи организатора — он должен провести событие", "art": "user-check", "source": "badges/feather/user-check.svg", "image": "badges/feather/user-check.svg", "legacy": true},
  {"id": "founder", "group": "organizer", "name": "Основатель", "description": "Один из первых 50 организаторов", "art": "anchor", "source": "badges/feather/anchor.svg", "image": "badges/feather/anchor.svg", "legacy": true},
  {"id": "first_in_city", "group": "organizer", "name": "Первый в городе", "description": "Первый организатор в своём городе", "art": "map-pin", "source": "badges/feather/map-pin.svg", "image": "badges/feather/map-pin.svg", "legacy": true},
];

const retracedGuestArt = new Set(['pognali', 'explorer', 'opened', 'ambassador']);
const reliefSource = art => `badges/relief/${art}.svg`;

export const badges = catalog.map(badge => {
  if (badge.legacy) {
    const source = reliefSource(badge.id === 'founder' ? 'old_founder' : badge.id);
    return { ...badge, source, image: source, relief: true };
  }
  if (retracedGuestArt.has(badge.art)) {
    return { ...badge, source: reliefSource(badge.art), relief: true };
  }
  return badge;
});

export const archiveBadges = [
  ['old_match', 'Мэтч'],
  ['old_soul', 'Душа компании'],
  ['old_founder', 'У истоков'],
].map(([id, name]) => ({
  id, name, art: id, group: 'guest', archive: true, relief: true,
  description: 'Эмблема из октябрьской серии.',
  source: reliefSource(id), image: reliefSource(id),
}));

export const badgeById = new Map([...badges, ...archiveBadges].map(badge => [badge.id, badge]));
export const defaultBadge = badgeById.get('reward_org_verified');
