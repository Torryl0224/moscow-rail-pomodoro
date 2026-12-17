// Russian main lines (approximate km from the line's origin, approximate coordinates).
// region: landscape profile used by the world generator.

export const REGIONS = {
  central:  { zh: '俄罗斯中部', trees: { birch: .55, pine: .25, spruce: .2 }, forest: .55, fields: .35, villages: .5, hills: 18, water: .12, soil: '#5d7a3a' },
  northwest:{ zh: '西北', trees: { birch: .35, pine: .3, spruce: .35 }, forest: .7, fields: .2, villages: .35, hills: 25, water: .22, soil: '#567238' },
  karelia:  { zh: '卡累利阿', trees: { birch: .2, pine: .5, spruce: .3 }, forest: .8, fields: .05, villages: .15, hills: 45, water: .35, rocks: .5, soil: '#5a6e3a' },
  arctic:   { zh: '极地', trees: { birch: .55, pine: .15, spruce: .3 }, forest: .35, fields: .0, villages: .08, hills: 160, water: .3, rocks: .7, tundra: true, soil: '#6f7448' },
  north:    { zh: '北方针叶林', trees: { birch: .25, pine: .25, spruce: .5 }, forest: .85, fields: .1, villages: .2, hills: 20, water: .18, soil: '#4f6a34' },
  urals:    { zh: '乌拉尔', trees: { birch: .3, pine: .35, spruce: .35 }, forest: .75, fields: .12, villages: .25, hills: 260, water: .15, rocks: .4, soil: '#55703a' },
  siberia:  { zh: '西伯利亚', trees: { birch: .6, pine: .25, spruce: .15 }, forest: .5, fields: .35, villages: .25, hills: 25, water: .12, soil: '#617a3c' },
  taiga:    { zh: '泰加林', trees: { birch: .2, pine: .45, spruce: .35 }, forest: .9, fields: .05, villages: .12, hills: 140, water: .15, soil: '#4b6533' },
  baikal:   { zh: '贝加尔湖', trees: { birch: .2, pine: .55, spruce: .25 }, forest: .55, fields: .05, villages: .15, hills: 420, water: .1, lake: true, rocks: .6, soil: '#56683a' },
  steppe:   { zh: '草原', trees: { birch: .25, poplar: .6, pine: .15 }, forest: .12, fields: .8, villages: .45, hills: 12, water: .08, sunflower: true, soil: '#8a8a45' },
  south:    { zh: '库班', trees: { poplar: .5, birch: .2, pine: .3 }, forest: .2, fields: .75, villages: .5, hills: 30, water: .1, sunflower: true, soil: '#7d8a43' },
  coast:    { zh: '黑海沿岸', trees: { cypress: .4, pine: .35, poplar: .25 }, forest: .45, fields: .05, villages: .45, hills: 520, water: .0, sea: true, tunnels: true, soil: '#5f7a3a' },
  fareast:  { zh: '远东', trees: { birch: .35, pine: .25, spruce: .4 }, forest: .7, fields: .2, villages: .2, hills: 220, water: .15, soil: '#4f6a34' },
  // China side (the game-ised international through train): corn / black soil plain and the Zhangguangcai hills
  dongbei:  { zh: '东北平原', trees: { poplar: .6, birch: .3, pine: .1 }, forest: .12, fields: .82, villages: .45, hills: 15, water: .1, corn: true, soil: '#3f3528' },
  dbshan:   { zh: '张广才岭', trees: { birch: .35, pine: .35, spruce: .3 }, forest: .7, fields: .25, villages: .2, hills: 240, water: .15, corn: true, soil: '#4b4530' },
};

// [name, km, zh, lat, lon, region, major(stops)]
const L = (id, ru, zh, color, terminal, trainDay, avgDay, avgNight, stations) => ({ id, ru, zh, color, terminal, trainDay, avgDay, avgNight,
  stations: stations.map(([name, km, szh, lat, lon, region, major]) => ({ name, km, zh: szh, lat, lon, region, major: major !== 0 })) });

// ---- money: the game still stores the balance as "stars" (S.pts - old saves and save codes keep working) and every price / reward in the code is in stars.
// What the player sees is roubles: 1 star = RUB_PER_STAR ₽ (5), so water ~55 ₽, noodles ~90 ₽, a diner meal 200-700 ₽, a SIM 450-900 ₽, linen 350 ₽, SV unlock 5 000 ₽.
// Always show money through fmtMoney(stars[, signed]) -> "1 250 ₽" / "+180 ₽" / "−350 ₽".
export const RUB_PER_STAR = 5;
export const fmtMoney = (stars, signed) => { const n = Math.round((+stars || 0) * RUB_PER_STAR), g = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0'); return (n < 0 ? '\u2212' : signed && n > 0 ? '+' : '') + g + '\u00a0₽'; };
export const CN_LINE_ON = false;   // China line (Vladivostok-Harbin) is ON HOLD; set true to bring the partial implementation back
export const LINES = [
  L('okt', 'Октябрьская магистраль', '十月铁路 · 莫斯科—圣彼得堡', '#c62828', 'Ленинградский вокзал', 'Сапсан', 165, 75, [
    ['Москва-Пасс. (Ленинградский)', 0, '莫斯科 列宁格勒站', 55.776, 37.655, 'central'],
    ['Химки', 19, '希姆基', 55.89, 37.44, 'central', 0],
    ['Крюково', 38, '克留科沃', 55.98, 37.17, 'central', 0],
    ['Клин', 85, '克林', 56.33, 36.73, 'central'],
    ['Тверь', 167, '特维尔', 56.835, 35.894, 'central'],
    ['Спирово', 235, '斯皮罗沃', 57.42, 34.97, 'northwest', 0],
    ['Вышний Волочёк', 287, '上沃洛乔克', 57.59, 34.56, 'northwest'],
    ['Бологое', 331, '博洛戈耶', 57.886, 34.05, 'northwest'],
    ['Окуловка', 389, '奥库洛夫卡', 58.39, 33.29, 'northwest'],
    ['Малая Вишера', 491, '小维舍拉', 58.85, 32.22, 'northwest'],
    ['Чудово', 535, '丘多沃', 59.12, 31.67, 'northwest'],
    ['Тосно', 597, '托斯诺', 59.54, 30.88, 'northwest', 0],
    ['Санкт-Петербург (Московский)', 650, '圣彼得堡 莫斯科站', 59.93, 30.362, 'northwest'],
  ]),
  L('mur', 'Мурманская магистраль', '摩尔曼斯克线 · 圣彼得堡—摩尔曼斯克', '#1565c0', 'Санкт-Петербург (Ладожский)', 'Ласточка', 95, 62, [
    ['Санкт-Петербург (Ладожский)', 0, '圣彼得堡 拉多加站', 59.932, 30.44, 'northwest'],
    ['Волховстрой', 122, '沃尔霍夫斯特罗伊', 59.92, 32.33, 'northwest'],
    ['Лодейное Поле', 244, '洛杰伊诺耶波列', 60.73, 33.55, 'karelia'],
    ['Петрозаводск', 401, '彼得罗扎沃茨克', 61.784, 34.346, 'karelia'],
    ['Медвежьегорск', 552, '梅德韦日耶戈尔斯克', 62.91, 34.47, 'karelia'],
    ['Сегежа', 665, '谢格扎', 63.74, 34.31, 'karelia'],
    ['Беломорск', 768, '白海城', 64.52, 34.77, 'karelia'],
    ['Кемь', 795, '凯姆', 64.95, 34.58, 'karelia'],
    ['Лоухи', 923, '洛乌希', 66.07, 33.03, 'arctic'],
    ['Кандалакша', 1030, '坎达拉克沙', 67.153, 32.41, 'arctic'],
    ['Апатиты', 1145, '阿帕季特', 67.57, 33.39, 'arctic'],
    ['Оленегорск', 1190, '奥列涅戈尔斯克', 68.14, 33.27, 'arctic'],
    ['Мурманск', 1258, '摩尔曼斯克', 68.97, 33.08, 'arctic'],
  ]),
  L('trs', 'Транссибирская магистраль', '西伯利亚大铁路 · 莫斯科—符拉迪沃斯托克', '#2e7d32', 'Ярославский вокзал', 'Ласточка', 95, 65, [
    ['Москва (Ярославский)', 0, '莫斯科 雅罗斯拉夫站', 55.777, 37.657, 'central'],
    ['Сергиев Посад', 70, '谢尔吉耶夫镇', 56.31, 38.13, 'central'],
    ['Александров', 112, '亚历山德罗夫', 56.39, 38.71, 'central'],
    ['Ростов-Ярославский', 224, '罗斯托夫 (雅罗斯拉夫尔州)', 57.19, 39.41, 'central'],
    ['Ярославль', 282, '雅罗斯拉夫尔', 57.626, 39.87, 'central'],
    ['Данилов', 357, '达尼洛夫', 58.19, 40.17, 'north'],
    ['Буй', 446, '布伊', 58.47, 41.53, 'north'],
    ['Шарья', 693, '沙里亚', 58.37, 45.5, 'north'],
    ['Котельнич', 870, '科捷利尼奇', 58.31, 48.33, 'north'],
    ['Киров', 957, '基洛夫', 58.6, 49.66, 'north'],
    ['Глазов', 1194, '格拉佐夫', 58.14, 52.66, 'north'],
    ['Балезино', 1238, '巴列济诺', 57.97, 53.01, 'north'],
    ['Пермь II', 1434, '彼尔姆', 58.0, 56.19, 'urals'],
    ['Кунгур', 1535, '昆古尔', 57.43, 56.94, 'urals'],
    ['Первоуральск', 1775, '第一乌拉尔斯克', 56.91, 59.94, 'urals'],
    ['Екатеринбург', 1814, '叶卡捷琳堡', 56.858, 60.6, 'urals'],
    ['Камышлов', 1958, '卡梅什洛夫', 56.84, 62.71, 'siberia'],
    ['Тюмень', 2140, '秋明', 57.146, 65.53, 'siberia'],
    ['Ишим', 2428, '伊希姆', 56.11, 69.48, 'siberia'],
    ['Омск', 2712, '鄂木斯克', 54.94, 73.39, 'siberia'],
    ['Барабинск', 3040, '巴拉宾斯克', 55.35, 78.35, 'siberia'],
    ['Новосибирск', 3335, '新西伯利亚', 55.03, 82.9, 'siberia'],
    ['Тайга', 3565, '泰加', 56.06, 85.62, 'taiga'],
    ['Мариинск', 3717, '马林斯克', 56.21, 87.75, 'taiga'],
    ['Ачинск', 3917, '阿钦斯克', 56.27, 90.5, 'taiga'],
    ['Красноярск', 4098, '克拉斯诺亚尔斯克', 56.03, 92.83, 'taiga'],
    ['Канск', 4343, '坎斯克', 56.2, 95.7, 'taiga'],
    ['Тайшет', 4516, '泰舍特', 55.94, 98.0, 'taiga'],
    ['Нижнеудинск', 4680, '下乌金斯克', 54.9, 99.03, 'taiga'],
    ['Зима', 4934, '济马', 53.92, 102.05, 'taiga'],
    ['Иркутск', 5185, '伊尔库茨克', 52.282, 104.26, 'taiga'],
    ['Слюдянка', 5311, '斯柳江卡', 51.66, 103.71, 'baikal'],
    ['Байкальск', 5352, '贝加尔斯克', 51.52, 104.15, 'baikal', 0],
    ['Улан-Удэ', 5642, '乌兰乌德', 51.83, 107.6, 'baikal'],
    ['Петровский Завод', 5784, '彼得罗夫斯克-扎拜卡利斯基', 51.27, 108.84, 'fareast'],
    ['Чита', 6199, '赤塔', 52.03, 113.5, 'fareast'],
    ['Чернышевск', 6491, '切尔内舍夫斯克', 52.52, 117.01, 'fareast'],
    ['Могоча', 6906, '莫戈恰', 53.74, 119.77, 'fareast'],
    ['Сковородино', 7306, '斯科沃罗季诺', 53.99, 123.94, 'fareast'],
    ['Белогорск', 7873, '别洛戈尔斯克', 50.92, 128.47, 'fareast'],
    ['Биробиджан', 8351, '比罗比詹', 48.79, 132.92, 'fareast'],
    ['Хабаровск', 8521, '哈巴罗夫斯克', 48.48, 135.08, 'fareast'],
    ['Уссурийск', 9177, '乌苏里斯克', 43.8, 131.95, 'fareast'],
    ['Владивосток', 9289, '符拉迪沃斯托克', 43.112, 131.88, 'fareast'],
  ]),
  L('sev', 'Северная магистраль', '北方铁路 · 莫斯科—阿尔汉格尔斯克', '#6a1b9a', 'Ярославский вокзал', 'Ласточка', 95, 62, [
    ['Москва (Ярославский)', 0, '莫斯科 雅罗斯拉夫站', 55.777, 37.657, 'central'],
    ['Сергиев Посад', 70, '谢尔吉耶夫镇', 56.31, 38.13, 'central'],
    ['Ярославль', 282, '雅罗斯拉夫尔', 57.626, 39.87, 'central'],
    ['Данилов', 357, '达尼洛夫', 58.19, 40.17, 'north'],
    ['Вологда', 497, '沃洛格达', 59.21, 39.9, 'north'],
    ['Харовская', 590, '哈罗夫斯克', 59.95, 40.2, 'north'],
    ['Коноша', 800, '科诺沙', 60.97, 40.25, 'north'],
    ['Няндома', 905, '尼扬多马', 61.67, 40.2, 'north'],
    ['Плесецкая', 1047, '普列谢茨克', 62.7, 40.29, 'north'],
    ['Обозерская', 1078, '奥博泽尔斯基', 63.45, 40.31, 'north'],
    ['Архангельск', 1133, '阿尔汉格尔斯克', 64.53, 40.55, 'north'],
  ]),
  L('gor', 'Горьковское направление', '高尔基方向 · 莫斯科—下诺夫哥罗德', '#ef6c00', 'Курский вокзал', 'Ласточка', 110, 70, [
    ['Москва (Курский)', 0, '莫斯科 库尔斯克站', 55.757, 37.661, 'central'],
    ['Железнодорожная', 21, '热列兹诺多罗日内', 55.75, 38.0, 'central', 0],
    ['Ногинск', 52, '诺金斯克', 55.85, 38.44, 'central', 0],
    ['Петушки', 125, '彼图什基', 55.93, 39.47, 'central'],
    ['Владимир', 190, '弗拉基米尔', 56.129, 40.41, 'central'],
    ['Ковров', 255, '科夫罗夫', 56.36, 41.32, 'central'],
    ['Вязники', 307, '维亚兹尼基', 56.24, 42.15, 'central'],
    ['Гороховец', 351, '戈罗霍韦茨', 56.2, 42.69, 'central', 0],
    ['Дзержинск', 400, '捷尔任斯克', 56.24, 43.46, 'central'],
    ['Нижний Новгород', 442, '下诺夫哥罗德', 56.322, 43.94, 'central'],
  ]),
  L('yug', 'Южное направление', '南方线 · 莫斯科—罗斯托夫—索契', '#00838f', 'Казанский вокзал', 'Ласточка', 110, 72, [
    ['Москва (Казанский)', 0, '莫斯科 喀山站', 55.774, 37.656, 'central'],
    ['Раменское', 46, '拉缅斯科耶', 55.57, 38.23, 'central', 0],
    ['Рязань-1', 198, '梁赞', 54.63, 39.74, 'central'],
    ['Ряжск', 320, '里亚日斯克', 53.71, 40.06, 'steppe'],
    ['Мичуринск', 437, '米丘林斯克', 52.89, 40.49, 'steppe'],
    ['Грязи', 491, '格里亚济', 52.49, 39.94, 'steppe'],
    ['Лиски', 662, '利斯基', 50.98, 39.5, 'steppe'],
    ['Россошь', 765, '罗索什', 50.2, 39.57, 'steppe'],
    ['Миллерово', 925, '米列罗沃', 48.92, 40.4, 'steppe'],
    ['Каменская', 999, '卡缅斯克', 48.32, 40.27, 'steppe'],
    ['Ростов-Главный', 1226, '顿河畔罗斯托夫', 47.218, 39.69, 'south'],
    ['Тихорецкая', 1393, '季霍列茨克', 45.85, 40.13, 'south'],
    ['Краснодар-1', 1539, '克拉斯诺达尔', 45.035, 38.98, 'south'],
    ['Горячий Ключ', 1600, '热克柳奇', 44.63, 39.13, 'coast'],
    ['Туапсе', 1700, '图阿普谢', 44.1, 39.07, 'coast'],
    ['Лазаревская', 1770, '拉扎列夫斯科耶', 43.91, 39.33, 'coast'],
    ['Сочи', 1850, '索契', 43.592, 39.728, 'coast'],
    ['Адлер', 1880, '阿德列尔', 43.43, 39.92, 'coast'],
  ]),
  L('bel', 'Белорусское направление', '白俄罗斯方向 · 莫斯科—斯摩棱斯克', '#5d4037', 'Белорусский вокзал', 'Ласточка', 110, 70, [
    ['Москва (Белорусский)', 0, '莫斯科 白俄罗斯站', 55.776, 37.581, 'central'],
    ['Одинцово', 24, '奥金佐沃', 55.67, 37.28, 'central', 0],
    ['Кубинка', 63, '库宾卡', 55.58, 36.7, 'central', 0],
    ['Можайск', 110, '莫扎伊斯克', 55.5, 36.03, 'central'],
    ['Гагарин', 180, '加加林', 55.55, 35.0, 'central'],
    ['Вязьма', 243, '维亚济马', 55.21, 34.29, 'central'],
    ['Сафоново', 300, '萨福诺沃', 55.1, 33.24, 'central'],
    ['Ярцево', 333, '亚尔采沃', 55.06, 32.69, 'central'],
    ['Смоленск', 419, '斯摩棱斯克', 54.786, 32.05, 'central'],
  ]),
  // ---- game-ised China line (appended LAST so every existing station id stays the same). All km / coordinates are rough game values. ----
  // ON HOLD (user paused China work): the line is only included when CN_LINE_ON is true.
  ...(CN_LINE_ON ? [L('cn1', 'Владивосток — Харбин (через Суйфэньхэ)', '中俄国际联运列车 · 符拉迪沃斯托克—绥芬河—哈尔滨', '#c41e3a', 'Владивосток', 'cn', 70, 60, [
    ['Владивосток', 0, '符拉迪沃斯托克', 43.112, 131.88, 'fareast'],
    ['Уссурийск', 112, '乌苏里斯克', 43.8, 131.95, 'fareast'],
    ['Гродеково', 221, '格罗捷阔沃', 44.40, 131.38, 'fareast'],
    ['Суйфэньхэ', 247, '绥芬河', 44.41, 131.15, 'dongbei'],
    ['Сячэнцзы', 335, '下城子', 44.66, 130.47, 'dbshan', 0],
    ['Мулин', 365, '穆棱', 44.92, 130.52, 'dbshan'],
    ['Муданьцзян', 440, '牡丹江', 44.58, 129.62, 'dbshan'],
    ['Хайлинь', 465, '海林', 44.57, 129.38, 'dbshan', 0],
    ['Хэндаохэцзы', 520, '横道河子', 44.80, 129.03, 'dbshan', 0],
    ['Ябули', 590, '亚布力', 44.93, 128.50, 'dbshan'],
    ['Имяньпо', 645, '一面坡', 45.07, 128.05, 'dongbei', 0],
    ['Шанчжи', 666, '尚志', 45.21, 127.96, 'dongbei'],
    ['Ачэн', 770, '阿城', 45.54, 126.95, 'dongbei', 0],
    ['Харбин', 795, '哈尔滨', 45.76, 126.63, 'dongbei'],
  ])] : []),
];
// extras of the China line: border stations (border 'ru' / 'cn', gauge = bogie exchange, dwell in s), pinyin for the station signs; cn = Chinese side
export const CN_BORDER_KM = 247;
const CN_EXTRA = { 'Гродеково': { border: 'ru', dwell: 3600 }, 'Суйфэньхэ': { border: 'cn', gauge: true, dwell: 3600, py: 'Suífēnhé' },
  'Сячэнцзы': { py: 'Xiàchéngzi' }, 'Мулин': { py: 'Mùlíng' }, 'Муданьцзян': { py: 'Mǔdānjiāng' }, 'Хайлинь': { py: 'Hǎilín' },
  'Хэндаохэцзы': { py: 'Héngdàohézi' }, 'Ябули': { py: 'Yàbùlì' }, 'Имяньпо': { py: 'Yímiànpō' }, 'Шанчжи': { py: 'Shàngzhì' },
  'Ачэн': { py: 'Āchéng' }, 'Харбин': { py: 'Hā\'ěrbīn' } };
if (CN_LINE_ON) { LINES[LINES.length - 1].cn = true; LINES[LINES.length - 1].border = 'Суйфэньхэ';
  LINES[LINES.length - 1].stations.forEach(s => { Object.assign(s, CN_EXTRA[s.name] || {}); s.cn = s.km >= CN_BORDER_KM; }); }
LINES.forEach(l => l.stations.forEach((s, i) => { s.line = l; s.idx = i; s.id = l.id + i; }));

// car classes: unlock price in stars (shown in ₽ via fmtMoney), max distance km, noise factor, income multiplier
export const CARS = [
  { id: 'seat', ru: 'Сидячий вагон', zh: '二等座 (2+2)', price: 0, range: 700, noise: 1.0, mult: 1.0 },
  { id: 'plac', ru: 'Плацкарт', zh: '硬卧 · 开放式', price: 120, range: 1500, noise: .75, mult: 1.1 },
  { id: 'kupe', ru: 'Купе', zh: '软卧 · 四人包厢', price: 400, range: 4500, noise: .45, mult: 1.25 },
  { id: 'sv', ru: 'СВ', zh: '豪华软卧 · 双人包厢', price: 1000, range: 99999, noise: .22, mult: 1.5 },
];

// staff events by the user's real clock
export const STAFF = [
  { id: 'breakfast', t: '07:30', zh: '早餐时间（免费）', ru: 'Доброе утро! Завтрак подан. Чай, кофе?', bubble: 'Завтрак!', item: 'breakfast', menu: 'breakfast' },
  { id: 'lunch', t: '12:30', zh: '午餐时间', ru: 'Уважаемые пассажиры, вагон-ресторан приглашает на обед.', bubble: 'Обед!', item: 'lunch', menu: 'lunch' },
  { id: 'tea', t: '14:00', zh: '下午茶时间', ru: 'Чай, кофе, печенье! Горячий чай в подстаканниках!', bubble: 'Чай?', item: 'tea' },
  { id: 'dinner', t: '18:30', zh: '晚餐时间', ru: 'Добрый вечер! Ужин. Вагон-ресторан открыт.', bubble: 'Ужин!', item: 'dinner', menu: 'dinner' },
  { id: 'linen', t: '21:30', zh: '铺床时间', ru: 'Постельное бельё, пожалуйста. Приятного отдыха.', bubble: 'Бельё', item: 'linen' },
  { id: 'supper', t: '22:00', zh: '夜宵 · 洗漱用品', ru: 'Ночной буфет. Перекусить? Зубная щётка, полотенце?', bubble: 'Ночной буфет', item: 'supper', menu: 'supper' },
  { id: 'night', t: '23:00', zh: '熄灯时间', ru: 'Спокойной ночи. Свет в вагоне приглушается.', bubble: 'Спокойной ночи', item: 'night' },
];

// ---- dining-car menu (breakfast is included in the ticket; lunch & dinner are bought with cash) ----
// dish: which 3D plate gets served (see dish() in main.js)
export const MENU = {
  breakfast: {
    zh: '早餐 · 含在票价里', ru: 'Завтрак', free: true,
    intro: ['Доброе утро! Завтрак входит в стоимость билета: овсяная каша, блинчики, сырники или омлет. Что желаете?', '早上好！早餐含在票价里：燕麦粥、俄式薄饼、奶渣饼或火腿煎蛋卷。您想吃哪一样？'],
    items: [
      { id: 'kasha', ru: 'Овсяная каша с ягодами', zh: '燕麦粥配浆果', d: '牛奶燕麦，撒上蔓越莓和蓝莓', e: '🥣', price: 25, dish: 'porridge' },
      { id: 'bliny', ru: 'Блинчики со сметаной', zh: '俄式薄饼配酸奶油', d: '三张折叠薄饼，酸奶油和果酱', e: '🥞', price: 25, dish: 'blini' },
      { id: 'syrniki', ru: 'Сырники', zh: '奶渣饼', d: '煎得金黄的奶渣小饼，配酸奶油', e: '🧀', price: 25, dish: 'syrniki' },
      { id: 'omlet', ru: 'Омлет с ветчиной', zh: '火腿煎蛋卷', d: '嫩煎蛋卷、火腿片和番茄', e: '🍳', price: 25, dish: 'omelet' },
    ] },
  lunch: {
    zh: '午餐 · 餐车', ru: 'Обед',
    intro: ['Добрый день! Вагон-ресторан предлагает обед: борщ, солянка, пельмени, котлета по-киевски и бефстроганов. Что будете заказывать?', '您好！餐车供应午餐：罗宋汤、杂拌汤、俄式饺子、基辅鸡排和斯特罗加诺夫牛肉。您想点些什么？'],
    items: [
      { id: 'borsch', ru: 'Борщ со сметаной', zh: '罗宋汤', d: '甜菜牛肉汤，配酸奶油和黑面包', e: '🍲', price: 60, dish: 'borsch' },
      { id: 'solyanka', ru: 'Солянка сборная', zh: '杂拌汤', d: '酸咸肉汤，橄榄、酸黄瓜和柠檬片', e: '🥘', price: 60, dish: 'solyanka' },
      { id: 'pelmeni', ru: 'Пельмени', zh: '俄式饺子', d: '西伯利亚肉馅饺子，黄油与莳萝', e: '🥟', price: 80, dish: 'pelmeni' },
      { id: 'kiev', ru: 'Котлета по-киевски', zh: '基辅鸡排配土豆泥', d: '黄油夹心炸鸡排，配土豆泥', e: '🍗', price: 120, dish: 'cutlet' },
      { id: 'stroganov', ru: 'Бефстроганов с гречкой', zh: '斯特罗加诺夫牛肉配荞麦', d: '奶油酱牛柳条，配荞麦饭', e: '🥩', price: 130, dish: 'stroganov' },
      { id: 'olivie', ru: 'Салат «Оливье»', zh: '奥利维耶沙拉', d: '土豆、豌豆、鸡蛋和蛋黄酱', e: '🥗', price: 40, dish: 'salad' },
      { id: 'mors', ru: 'Клюквенный морс', zh: '蔓越莓果汁', d: '冰镇自制莓果饮', e: '🍹', price: 15, dish: 'mors' },
    ] },
  dinner: {
    zh: '晚餐 · 餐车', ru: 'Ужин',
    intro: ['Добрый вечер! На ужин сегодня: плов, шашлык, голубцы, селёдка под шубой и медовик. Что вам принести?', '晚上好！今天的晚餐有：抓饭、烤肉串、菜卷、"穿皮袄的鲱鱼"沙拉和蜂蜜蛋糕。给您来点什么？'],
    items: [
      { id: 'plov', ru: 'Плов', zh: '抓饭', d: '羊肉胡萝卜焖饭', e: '🍚', price: 100, dish: 'plov' },
      { id: 'shashlyk', ru: 'Шашлык из свинины', zh: '烤肉串', d: '炭烤猪肉串，洋葱圈和酱汁', e: '🍢', price: 140, dish: 'shashlik' },
      { id: 'golubcy', ru: 'Голубцы', zh: '卷心菜肉卷', d: '番茄酱汁炖卷心菜肉卷', e: '🥬', price: 90, dish: 'golubcy' },
      { id: 'shuba', ru: 'Селёдка под шубой', zh: '"穿皮袄的鲱鱼"', d: '鲱鱼、甜菜、土豆层叠沙拉', e: '🐟', price: 50, dish: 'shuba' },
      { id: 'pirozhki', ru: 'Пирожки с капустой', zh: '卷心菜馅饼', d: '三个烤馅饼', e: '🥐', price: 30, dish: 'pirozhki' },
      { id: 'medovik', ru: 'Медовик', zh: '蜂蜜蛋糕', d: '多层蜂蜜蛋糕配奶油', e: '🍰', price: 45, dish: 'medovik' },
      { id: 'mors2', ru: 'Клюквенный морс', zh: '蔓越莓果汁', d: '冰镇自制莓果饮', e: '🍹', price: 15, dish: 'mors' },
    ] },
  supper: {
    zh: '夜宵 · 洗漱用品 · 夜间小推车', ru: 'Ночной буфет',
    intro: ['Добрый вечер! Ночной буфет: пельмени, пирожки, сырники, чай. А ещё есть зубные щётки, мыло и полотенца. Что вам предложить?', '晚上好！夜间小推车：饺子、馅饼、奶渣饼、热饮，还有牙刷牙膏、香皂和毛巾。您需要什么？'],
    note: '夜宵和洗漱用品都用现金买。夜宵会放到桌上；洗漱用品放进你的包里，到「洗漱」时间按 G 去洗漱就会用掉一份。',
    items: [
      { id: 'n_pelmeni', ru: 'Пельмени', zh: '夜宵 · 俄式饺子', d: '热腾腾的小饺子，黄油和莳萝', e: '🥟', price: 45, dish: 'pelmeni' },
      { id: 'n_pirozhki', ru: 'Пирожки с капустой', zh: '夜宵 · 卷心菜馅饼', d: '三个烤馅饼，当夜宵正好', e: '🥐', price: 20, dish: 'pirozhki' },
      { id: 'n_syrniki', ru: 'Сырники', zh: '夜宵 · 奶渣饼', d: '金黄的奶渣小饼，配酸奶油', e: '🧀', price: 25, dish: 'syrniki' },
      { id: 'n_medovik', ru: 'Медовик', zh: '夜宵 · 蜂蜜蛋糕', d: '一块多层蜂蜜蛋糕', e: '🍰', price: 30, dish: 'medovik' },
      { id: 'n_mors', ru: 'Клюквенный морс', zh: '夜宵 · 蔓越莓果汁', d: '冰镇自制莓果饮', e: '🍹', price: 12, dish: 'mors' },
      { id: 'k_brush', ru: 'Зубная щётка и паста', zh: '洗漱用品 · 牙刷牙膏', d: '一套旅行装，够刷 2 次', e: '🪥', price: 15, kit: true, uses: 2 },
      { id: 'k_soap', ru: 'Мыло и полотенце', zh: '洗漱用品 · 香皂毛巾', d: '小块香皂加一条毛巾，够用 3 次', e: '🧼', price: 25, kit: true, uses: 3 },
      { id: 'a_comb', ru: 'Расчёска', zh: '洗漱用品 · 梳子', d: '塑料小梳子，买一次一直有', e: '💇', price: 6, amen: 'comb' },
      { id: 'a_razor', ru: 'Бритва', zh: '洗漱用品 · 剃须刀', d: '一次性剃须刀加泡沫，买一次一直有', e: '🪒', price: 12, amen: 'razor' },
      { id: 'a_shampoo', ru: 'Шампунь', zh: '洗漱用品 · 洗发水', d: '旅行装洗发水，买一次一直有', e: '🧴', price: 10, amen: 'shampoo' },
      { id: 'a_cream', ru: 'Крем для рук', zh: '洗漱用品 · 护手霜', d: '车厢里干燥，洗完擦一点', e: '🤲', price: 10, amen: 'cream' },
      { id: 'a_mouth', ru: 'Ополаскиватель', zh: '洗漱用品 · 漱口水', d: '薄荷味，买一次一直有', e: '🫧', price: 10, amen: 'mouth' },
      { id: 'a_mask', ru: 'Маска для сна', zh: '夜间用品 · 眼罩', d: '睡觉不被灯光吵醒，次日早上有睡眠奖励', e: '😴', price: 12, amen: 'mask' },
      { id: 'a_plugs', ru: 'Беруши', zh: '夜间用品 · 耳塞', d: '邻座的呼噜声小很多，次日早上有睡眠奖励', e: '👂', price: 8, amen: 'plugs' },
      { id: 'a_slip', ru: 'Тапочки', zh: '夜间用品 · 拖鞋', d: '一次性小拖鞋，次日早上有睡眠奖励', e: '🩴', price: 10, amen: 'slip' },
      { id: 'k_wipes', ru: 'Влажные салфетки', zh: '洗漱用品 · 湿巾', d: '一包湿巾，应急擦脸 1 次', e: '🧻', price: 8, kit: true, uses: 1 },
    ] },
};

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ---- train performance (real RZD figures) ----
// Сапсан (Velaro RUS) 250 km/h max on the Октябрьская line; Ласточка (Desiro RUS) 160; loco-hauled ЭП20/ЧС coaches 140 (night trains mostly 120-140).
const PERF = {
  'Сапсан':   { vmax: 250, acc: .45, dec: .6, lat: 1.0 },
  'Ласточка': { vmax: 160, acc: .55, dec: .7, lat: 1.0 },
  'night':    { vmax: 140, acc: .28, dec: .45, lat: .85 },
  'cn':       { vmax: 120, acc: .3, dec: .45, lat: .85 },        // the game-ised international train: a plain 120 km/h cap on every class
};
const BIGST = /Москва|Петербург|Тверь|Нижний|Екатеринбург|Новосибирск|Омск|Красноярск|Иркутск|Хабаровск|Владивосток|Пермь|Ярославль|Вологда|Архангельск|Мурманск|Петрозаводск|Воронеж|Ростов|Краснодар|Сочи|Смоленск|Тюмень|Чита|Улан-Удэ|Владимир|Киров|Рязань|Самара|Казань|Харбин|Муданьцзян|Суйфэньхэ/;
const HILLY = { urals: 1, baikal: 1, karelia: 1, arctic: 1, caucasus: 1, south: 1, far_east: 1, taiga: 1, dbshan: 1 };
function hashS(str) { let h = 2166136261; for (const c of str) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rngS(seed) { let a = seed >>> 0 || 1; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// route between two stations on the same line
const SINGLE = new Set(['mur', 'trs']);
export const isSingle = id => SINGLE.has(id);
export function mkRoute(a, b, car) {
  if (!a || !b || a === b) return { err: '请选择两个不同的车站' };
  if (a.line !== b.line) return { err: '两站不在同一条线上' };
  const line = a.line, dir = b.idx > a.idx ? 1 : -1, list = [];
  for (let i = a.idx; i !== b.idx + dir; i += dir) list.push(line.stations[i]);
  const km = Math.abs(b.km - a.km), day = car === 'seat';
  const train = line.cn ? 'Международный поезд' : day ? line.trainDay : 'Фирменный поезд';
  const P = PERF[line.cn ? 'cn' : day ? line.trainDay : 'night'] || PERF.night;
  const pts = list.map((s, i) => { const stop = i > 0 && i < list.length - 1; return { st: s, km: Math.abs(s.km - a.km), stop, dwell: stop ? (s.dwell || (day ? (BIGST.test(s.name) ? 120 : 60) : (BIGST.test(s.name) ? 1200 : 240))) : 0, t: 0 }; });
  // Single-track lines (the Murmansk line, the far-eastern Trans-Siberian): every 2-3 stations the train pulls into a little passing
  // loop that is on no map, and waits there for an oncoming train to go by.
  if (SINGLE.has(line.id)) {
    const RL = rngS(hashS(line.id + a.id + b.id + 'loop')), out = []; let cnt = 0, need = 2 + (RL() < .5 ? 1 : 0);
    for (let i = 0; i < pts.length; i++) {
      out.push(pts[i]); if (i >= pts.length - 1) break;
      cnt++; const g = pts[i + 1].km - pts[i].km;
      if (cnt >= need && g >= 24) {
        const rel = pts[i].km + g * (.3 + RL() * .4), f = (rel - pts[i].km) / g, A = pts[i].st, B = pts[i + 1].st, abs = Math.round(a.km + dir * rel);
        out.push({ st: { name: 'Разъезд ' + abs + ' км', zh: abs + ' 公里处的会让站', km: abs, lat: lerp(A.lat, B.lat, f), lon: lerp(A.lon, B.lon, f), region: f < .5 ? A.region : B.region, major: false, loop: true, line, idx: -1, id: line.id + '_loop' + abs },
          km: rel, stop: true, loop: true, dwell: 240 + Math.round(RL() * 6) * 30, t: 0 });
        cnt = 0; need = 2 + (RL() < .5 ? 1 : 0);
      }
    }
    pts.length = 0; pts.push(...out);
  }
  const D = km * 1000, res = km > 1500 ? 200 : km > 400 ? 100 : 50, N = Math.ceil(D / res) + 1;
  // ---- curvature plan (deterministic per route): straights, clothoid transitions, circular arcs ----
  const R = rngS(hashS(line.id + a.id + b.id)), kap = new Float32Array(N), th = new Float32Array(N);
  const nearSt = sm => pts.some(p => Math.abs(p.km * 1000 - sm) < 1400);
  let sgn = R() < .5 ? -1 : 1;
  for (let sm = 1500; sm < D - 1500;) {
    sm += 1200 + R() * 6000;                                  // straight
    const reg = geoAt({ pts }, sm / 1000).region, hilly = HILLY[reg];
    const rad = line.trainDay === 'Сапсан' && day ? 3000 + R() * 4000 : hilly ? 700 + R() * 1300 : 1400 + R() * 2600;
    const arc = (hilly ? 300 : 500) + R() * (hilly ? 1500 : 2200), tr = Math.min(250, arc / 3);
    if (sm + arc + 2 * tr > D - 1500) break;
    if (nearSt(sm) || nearSt(sm + arc / 2) || nearSt(sm + arc + 2 * tr)) { sm += arc; continue; }
    sgn = R() < .75 ? -sgn : sgn;
    for (let x = sm; x < sm + arc + 2 * tr; x += res) {
      const u = x - sm, k = u < tr ? u / tr : u > arc + tr ? (arc + 2 * tr - u) / tr : 1;
      const i = Math.round(x / res); if (i < N) kap[i] = sgn * k / rad;
    }
    sm += arc + 2 * tr;
  }
  for (let i = 1; i < N; i++) th[i] = th[i - 1] + kap[i] * res;
  // ---- speed limits ----
  const ms = v => v / 3.6, vlim = new Float32Array(N).fill(ms(P.vmax));
  for (let i = 0; i < N; i++) {
    const sm = i * res;
    if (kap[i]) vlim[i] = Math.min(vlim[i], Math.sqrt(P.lat / Math.abs(kap[i])));            // curve limit
    for (const p of pts) { const d = Math.abs(p.km * 1000 - sm); if (BIGST.test(p.st.name) && d < 4000) vlim[i] = Math.min(vlim[i], ms(60 + d / 4000 * 60)); else if (!p.stop && d < 600) vlim[i] = Math.min(vlim[i], ms(Math.min(P.vmax, 160))); }
  }
  // track-section speed restrictions (bridges, towns, worn track, works): 1-6 km zones at 50-85% of max
  for (let sm = 2000 + R() * 5000; sm < D; sm += 3000 + R() * 9000) { const len = 1000 + R() * 4500, f = .4 + R() * .4; for (let i = Math.floor(sm / res); i < Math.min(N, (sm + len) / res); i++) vlim[i] = Math.min(vlim[i], ms(P.vmax) * f); }
  const stopIdx = new Set(); pts.forEach((p, k) => { if (p.stop || k === 0 || k === pts.length - 1) { const i = Math.min(N - 1, Math.round(p.km * 1000 / res)); vlim[i] = 0; stopIdx.add(i); p.si = i; } else p.si = Math.min(N - 1, Math.round(p.km * 1000 / res)); });
  const dw = new Float32Array(N); pts.forEach(p => { if (p.stop) dw[p.si] = p.dwell; });
  const v = new Float32Array(N), T = new Float64Array(N);
  const run = cap => {
    v[0] = 0;
    for (let i = 1; i < N; i++) v[i] = Math.min(vlim[i], cap, Math.sqrt(v[i - 1] ** 2 + 2 * P.acc * res));
    for (let i = N - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * P.dec * res));
    for (let i = 1; i < N; i++) T[i] = T[i - 1] + dw[i - 1] + 2 * res / Math.max(.3, v[i - 1] + v[i]);
    return T[N - 1];
  };
  // calibrate the cruise cap so the trip takes as long as the real timetable (published average speed)
  const avgT = day ? line.avgDay : line.avgNight, target = km / avgT * 3600 + pts.reduce((a, p) => a + p.dwell, 0);
  let lo = ms(P.vmax * .7), hi = ms(P.vmax);
  if (run(hi) < target) {
    if (run(lo) <= target) {
      // still early at a realistic cruise: long-distance trains spend the slack standing at hub stations
      const st = pts.filter(p => p.stop && !p.loop); const extra = target - T[N - 1];
      if (st.length) { const wsum = st.reduce((a, p) => a + (BIGST.test(p.st.name) ? 3 : 1), 0); st.forEach(p => { const add = Math.min(2400, extra * (BIGST.test(p.st.name) ? 3 : 1) / wsum); p.dwell += Math.round(add / 60) * 60; dw[p.si] = p.dwell; }); }
      run(lo);
    } else { for (let it = 0; it < 18; it++) { const mid = (lo + hi) / 2; if (run(mid) > target) lo = mid; else hi = mid; } run(hi); }
  }
  pts.forEach(p => p.t = T[p.si]);
  const sec = T[N - 1];
  return { line, a, b, pts, km, sec, vmax: P.vmax, avg: km / (sec / 3600), train, day, res, N, v, T, dw, kap, th };
}
const seg5 = s => /Тверь|Бологое|Петрозаводск|Владимир|Ярославль|Рязань|Ростов|Краснодар|Туапсе|Вязьма|Кемь|Вологда|Ковров/.test(s.name);

// position along route at time t (seconds since departure)
export function routeAt(r, t) {
  const p = r.pts, T = r.T, N = r.N;
  if (t <= 0) return { km: 0, v: 0, i: 0, atStation: p[0], next: p[1], dwellLeft: 0 };
  if (t >= r.sec) { const last = p[p.length - 1]; return { km: last.km, v: 0, i: p.length - 1, atStation: last, done: true }; }
  let lo = 0, hi = N - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= t) lo = m; else hi = m; }
  const i = lo; let sm, vv, dwellLeft;
  if (r.dw[i] && t < T[i] + r.dw[i]) { sm = i * r.res; vv = 0; dwellLeft = T[i] + r.dw[i] - t; }
  else {
    const t0 = T[i] + r.dw[i], dt = T[i + 1] - t0, f = dt > 0 ? (t - t0) / dt : 0;
    const v0 = r.v[i], v1 = r.v[i + 1];
    vv = v0 + (v1 - v0) * f;
    sm = i * r.res + (v0 * (t - t0) + .5 * (v1 - v0) / Math.max(dt, 1e-3) * (t - t0) ** 2);
    sm = Math.min(sm, (i + 1) * r.res);
  }
  const km = sm / 1000;
  let k = 0; while (k < p.length - 1 && p[k + 1].km * 1000 <= sm + 1) k++;
  const at = dwellLeft !== undefined ? p.find(q => q.si === i) : null;
  const next = p[k + 1] && (!at || p[k + 1] !== at) ? p[k + 1] : p[k + 2];
  const out = { km, v: vv, i: at ? p.indexOf(at) : k, next, toNext: next ? next.km * 1000 - sm : 0, segT: 0, segTotal: next ? next.t - t : 0 };
  if (at) { out.atStation = at; out.dwellLeft = dwellLeft; }
  return out;
}
// curvature (1/m) and heading change (rad) at a distance along the route
export function curveAt(r, sm) { if (!r || !r.kap) return { k: 0, th: 0 }; const i = Math.max(0, Math.min(r.N - 1, Math.round(sm / r.res))); return { k: r.kap[i], th: r.th[i] }; }
// lateral offsets of the track relative to the tangent at sm, at sample j (j0 = the train): x = cF*m^2 ahead, -cB*m^2 behind (m = |j - j0|)
const thLin = (r, s) => { const f = Math.max(0, Math.min(r.N - 1.001, s / r.res)), i = Math.floor(f); return r.th[i] + (r.th[i + 1] - r.th[i]) * (f - i); };
export function bendOffsets(r, sm, out, j0, cF, cB) {
  out.fill(0); if (!r || !r.kap) return out;
  const th0 = thLin(r, sm), n = out.length, X = j => j >= j0 ? cF * (j - j0) * (j - j0) : -cB * (j0 - j) * (j0 - j);
  let y = 0, pa = 0, px = 0;
  for (let j = j0 + 1; j < n; j++) { const x = X(j), a = thLin(r, sm + x) - th0; y += (Math.sin(pa) + Math.sin(a)) / 2 * (x - px); out[j] = y; pa = a; px = x; }
  y = 0; pa = 0; px = 0;
  for (let j = j0 - 1; j >= 0; j--) { const x = X(j), a = thLin(r, sm + x) - th0; y += (Math.sin(pa) + Math.sin(a)) / 2 * (x - px); out[j] = y; pa = a; px = x; }
  return out;
}

// interpolated geo info (lat/lon/region) for a km along the route
export function geoAt(r, km) {
  const p = r.pts;
  for (let i = 0; i < p.length - 1; i++) {
    if (km <= p[i + 1].km) {
      const f = (km - p[i].km) / Math.max(1e-6, p[i + 1].km - p[i].km);
      const a = p[i].st, b = p[i + 1].st;
      return { lat: lerp(a.lat, b.lat, f), lon: lerp(a.lon, b.lon, f), region: f < .5 ? a.region : b.region, regionB: b.region, regionA: a.region, f };
    }
  }
  const s = p[p.length - 1].st;
  return { lat: s.lat, lon: s.lon, region: s.region, regionA: s.region, regionB: s.region, f: 1 };
}

// sun position (altitude/azimuth in radians) for a lat/lon at a Date
export function sunPos(date, lat, lon) {
  const rad = Math.PI / 180, d = date.getTime() / 86400000 - 10957.5; // days since J2000
  const g = (357.529 + .98560028 * d) * rad, q = 280.459 + .98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * rad, e = (23.439 - .00000036 * d) * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24;
  const H = ((gmst * 15 + lon) * rad - ra);
  const la = lat * rad;
  const alt = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(H));
  return { alt, az };
}

export function seasonOf(date, lat) {
  const m = date.getMonth(); // 0..11
  const north = lat > 62 ? 1 : 0;
  if (m === 11 || m <= 1 || (m === 2 && lat > 50) || (m === 10 && lat > 55) || (north && (m === 3 || m === 9))) return 'winter';
  if (m === 2 || m === 3 || m === 4) return 'spring';
  if (m >= 5 && m <= 7) return 'summer';
  return 'autumn';
}
