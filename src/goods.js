import { fmtMoney } from './data.js';
// Goods you can buy at stations and carry in the bag (S.inv = { id: count }): data + pure functions, no THREE.
//  cat: food | drink | alc | daily | book | souv        use: what "using" the item does (see main.js useGood)
//    snack -> goes on the table and is eaten through the food.js pipeline (snack id = good id; unknown ids get a generic model)
//    kit   -> S.kit += uses (wash system)   amen -> S.amen[amen] = 1   book -> S.books++   tea -> S.teaBags += uses   souv -> kept as a keepsake
//  w: luggage units (capacity INV_CAP)   reg: specialty regions (x0.7 there; with only:true sold nowhere else)
//  at: where it is sold - k kiosk (hall / big station), b platform babushka, c train trolley (China)
//  cn: 1 = sold only on the Chinese side, 0 = not sold there
export const GOODS = [
  { id: 'water', zh: '矿泉水', ru: 'Вода питьевая', e: '💧', base: 10, cat: 'drink', use: 'snack', eat: 'drink', bites: 5, w: 1, at: 'kbc', d: '0.5 升，不含气' },
  { id: 'noodles', zh: '杯面', ru: 'Лапша быстрого приготовления', e: '🍜', base: 16, cat: 'food', use: 'snack', eat: 'spoon', bites: 8, needsWater: true, w: 1, at: 'kbc', d: '去开水炉接热水，泡 3 分钟' },
  { id: 'choc', zh: '牛奶巧克力', ru: 'Шоколад молочный', e: '🍫', base: 15, cat: 'food', use: 'snack', eat: 'hand', bites: 4, w: 1, at: 'kb', d: '经典的女孩包装巧克力' },
  { id: 'chips', zh: '薯片', ru: 'Чипсы', e: '🥔', base: 15, cat: 'food', use: 'snack', eat: 'hand', bites: 6, w: 1, at: 'kbc', d: '酸奶油洋葱味' },
  { id: 'wafers', zh: '威化饼', ru: 'Вафли', e: '🧇', base: 10, cat: 'food', use: 'snack', eat: 'hand', bites: 4, w: 1, at: 'kb', d: '榛子奶油夹心' },
  { id: 'coffee', zh: '罐装咖啡', ru: 'Кофе в банке', e: '☕', base: 15, cat: 'drink', use: 'snack', eat: 'drink', bites: 4, w: 1, at: 'kbc', d: '冰美式，提神' },
  { id: 'juice', zh: '苹果汁', ru: 'Сок яблочный', e: '🧃', base: 12, cat: 'drink', use: 'snack', eat: 'drink', bites: 3, w: 1, at: 'kbc', d: '小盒装，带吸管' },
  { id: 'sushki', zh: '小面包圈', ru: 'Сушки', e: '🥯', base: 8, cat: 'food', use: 'snack', eat: 'hand', bites: 6, w: 1, at: 'kb', d: '配茶的经典小干圈' },
  { id: 'pirozhki', zh: '卷心菜馅饼', ru: 'Пирожки с капустой', e: '🥟', base: 12, cat: 'food', use: 'snack', eat: 'hand', bites: 6, w: 1, at: 'b', cn: 0, d: '刚炸好的，还热乎，三个一包' },
  { id: 'kartoshka', zh: '莳萝煮土豆', ru: 'Картошка с укропом', e: '🥔', base: 15, cat: 'food', use: 'snack', eat: 'hand', bites: 5, w: 1, at: 'b', cn: 0, d: '一包热土豆，黄油和莳萝' },
  { id: 'plombir', zh: '华夫筒冰淇淋', ru: 'Пломбир', e: '🍦', base: 10, cat: 'food', use: 'snack', eat: 'hand', bites: 4, w: 1, at: 'b', d: '经典苏联奶油冰淇淋' },
  { id: 'vobla', zh: '风干鱼', ru: 'Вобла', e: '🐟', base: 18, cat: 'food', use: 'snack', eat: 'hand', bites: 4, w: 1, at: 'kb', reg: ['central', 'steppe'], cn: 0, d: '伏尔加河的咸干鱼，配啤酒的那种' },
  { id: 'semechki', zh: '葵花籽', ru: 'Семечки', e: '🌻', base: 8, cat: 'food', use: 'snack', eat: 'hand', bites: 5, w: 1, at: 'kb', reg: ['steppe', 'south'], cn: 0, d: '一小袋炒瓜子，边嗑边看窗外' },
  { id: 'omul', zh: '熏奥木尔鱼', ru: 'Омуль копчёный', e: '🐟', base: 45, cat: 'food', use: 'snack', eat: 'hand', bites: 4, w: 1, at: 'kb', reg: ['baikal'], only: true, d: '贝加尔湖特产，烟熏的，油汪汪' },
  { id: 'kedr', zh: '松子', ru: 'Кедровые орехи', e: '🌰', base: 30, cat: 'food', use: 'snack', eat: 'hand', bites: 4, w: 1, at: 'kb', reg: ['siberia', 'taiga'], cn: 0, d: '西伯利亚雪松子，一颗一颗磕' },
  { id: 'pryanik', zh: '姜饼', ru: 'Пряник', e: '🍪', base: 12, cat: 'food', use: 'snack', eat: 'hand', bites: 4, w: 1, at: 'kb', reg: ['central'], cn: 0, d: '蜂蜜姜饼，配红茶' },
  { id: 'kvas', zh: '格瓦斯', ru: 'Квас', e: '🥤', base: 10, cat: 'drink', use: 'snack', eat: 'drink', bites: 4, w: 1, at: 'kb', reg: ['central', 'dongbei'], d: '微酸的黑面包饮料' },
  { id: 'vodka', zh: '伏特加 0.5 L', ru: 'Водка', e: '🍾', base: 80, cat: 'alc', use: 'snack', eat: 'drink', bites: 4, w: 2, at: 'kb', cn: 0, d: '车厢里不让喝，被乘务员看到要罚款' },
  { id: 'pivo', zh: '啤酒', ru: 'Пиво', e: '🍺', base: 15, cat: 'alc', use: 'snack', eat: 'drink', bites: 4, w: 1, at: 'kb', cn: 0, d: '冰镇的，配风干鱼' },
  { id: 'brush', zh: '牙刷牙膏', ru: 'Зубная щётка и паста', e: '🪥', base: 15, cat: 'daily', use: 'kit', uses: 2, w: 1, at: 'k', d: '旅行装，够刷 2 次' },
  { id: 'soap', zh: '香皂毛巾', ru: 'Мыло и полотенце', e: '🧼', base: 25, cat: 'daily', use: 'kit', uses: 3, w: 1, at: 'k', d: '小块香皂加一条毛巾，够用 3 次' },
  { id: 'wipes', zh: '湿巾', ru: 'Влажные салфетки', e: '🧻', base: 8, cat: 'daily', use: 'kit', uses: 1, w: 1, at: 'kb', d: '擦手擦脸，抵 1 次洗漱' },
  { id: 'slippers', zh: '拖鞋', ru: 'Тапочки', e: '🩴', base: 10, cat: 'daily', use: 'amen', amen: 'slip', w: 1, at: 'k', d: '一次性小拖鞋，次日早上有睡眠奖励' },
  { id: 'plugs', zh: '耳塞', ru: 'Беруши', e: '👂', base: 8, cat: 'daily', use: 'amen', amen: 'plugs', w: 1, at: 'k', d: '邻座的呼噜声小很多，次日早上有睡眠奖励' },
  { id: 'eyemask', zh: '眼罩', ru: 'Маска для сна', e: '😴', base: 12, cat: 'daily', use: 'amen', amen: 'mask', w: 1, at: 'k', d: '睡觉不被灯光吵醒，次日早上有睡眠奖励' },
  { id: 'tea_box', zh: '红茶包', ru: 'Чай в пакетиках', e: '🫖', base: 15, cat: 'daily', use: 'tea', uses: 10, w: 1, at: 'k', d: `一盒 10 包，每喝一杯茶多 ${fmtMoney(1, true)}` },
  { id: 'book_ru', zh: '旧书（俄语小说）', ru: 'Книга', e: '📕', base: 25, cat: 'book', use: 'book', w: 1, at: 'k', d: '读书时间（作息）里读完一本，完成时多一笔奖金' },
  { id: 'crossword', zh: '填字游戏杂志', ru: 'Сканворды', e: '📰', base: 8, cat: 'book', use: 'book', w: 1, at: 'k', d: '打发时间的老杂志，也算一本书' },
  { id: 'moroshka', zh: '云莓果酱', ru: 'Варенье из морошки', e: '🍯', base: 40, cat: 'souv', use: 'souv', w: 1, at: 'kb', reg: ['karelia', 'arctic'], cn: 0, d: '极地的琥珀色浆果，纪念品' },
  { id: 'ikra', zh: '红鱼子罐头', ru: 'Икра красная', e: '🥫', base: 200, cat: 'souv', use: 'souv', w: 1, at: 'kb', reg: ['fareast'], cn: 0, d: '远东的鲑鱼子，纪念品' },
  { id: 'matryoshka', zh: '套娃', ru: 'Матрёшка', e: '🪆', base: 60, cat: 'souv', use: 'souv', w: 2, at: 'k', reg: ['central'], cn: 0, d: '一套五个，纪念品' },
  // ---- phone & comms (kiosk only; SIMs only at some big stations) ----
  { id: 'sim_mts', zh: 'МТС 手机卡 · 3 GB / 7 天', ru: 'МТС SIM', e: '📱', base: 115, cat: 'comm', use: 'sim', op: 'mts', gb: 3, days: 7, w: 0, at: 'k', cn: 0, d: '覆盖最广，荒野里也常有一格信号。要出示护照登记' },
  { id: 'sim_mega', zh: 'МегаФон 手机卡 · 8 GB / 14 天', ru: 'МегаФон SIM', e: '📱', base: 160, cat: 'comm', use: 'sim', op: 'mega', gb: 8, days: 14, w: 0, at: 'k', cn: 0, d: '西伯利亚和远东信号不错，流量多。要出示护照登记' },
  { id: 'sim_t2', zh: 'Tele2 手机卡 · 5 GB / 7 天', ru: 'Tele2 SIM', e: '📱', base: 100, cat: 'comm', use: 'sim', op: 't2', gb: 5, days: 7, w: 0, at: 'k', cn: 0, d: '便宜、流量够，但城外信号偏弱。要出示护照登记' },
  { id: 'sim_bee', zh: 'Билайн 手机卡 · 4 GB / 10 天', ru: 'Билайн SIM', e: '📱', base: 130, cat: 'comm', use: 'sim', op: 'bee', gb: 4, days: 10, w: 0, at: 'k', cn: 0, d: '城市和乌拉尔、南方沿线信号好。要出示护照登记' },
  { id: 'pbank', zh: '充电宝', ru: 'Повербанк', e: '🔋', base: 160, cat: 'comm', use: 'pbank', w: 1, at: 'k', d: '一次能给手机充 60%，自己也要在座位插座上充电' },
  { id: 'cable', zh: '快充线', ru: 'Кабель для зарядки', e: '🔌', base: 70, cat: 'comm', use: 'cable', w: 1, at: 'k', d: '座位插座充手机快 30%' },
  // ---- medicine & small necessities ----
  { id: 'pain', zh: '止痛药', ru: 'Обезболивающее', e: '💊', base: 18, cat: 'med', use: 'med', med: 'pain', w: 1, at: 'k', d: '头疼的时候吃，马上缓解' },
  { id: 'cold', zh: '感冒药', ru: 'Средство от простуды', e: '💊', base: 22, cat: 'med', use: 'med', med: 'cold', w: 1, at: 'k', d: '解头疼；吃了犯困，当晚睡得更踏实' },
  { id: 'motion', zh: '晕车药', ru: 'Таблетки от укачивания', e: '💊', base: 14, cat: 'med', use: 'med', med: 'motion', w: 1, at: 'k', d: '山区弯道多的时候用，不晕了（只是心理作用多一点）' },
  { id: 'bandaid', zh: '创可贴', ru: 'Пластырь', e: '🩹', base: 6, cat: 'med', use: 'med', med: 'bandaid', w: 1, at: 'k', d: '磕到手的时候用' },
  { id: 'socks', zh: '保暖袜', ru: 'Тёплые носки', e: '🧦', base: 20, cat: 'daily', use: 'amen', amen: 'warm', w: 1, at: 'k', d: '冬天夜里车窗漏风，穿上睡得暖' },
  { id: 'blanket', zh: '毯子', ru: 'Плед', e: '🧣', base: 80, cat: 'daily', use: 'amen', amen: 'warm', w: 2, at: 'k', d: '冬天夜里盖，睡得暖（和保暖袜效果一样，不叠加）' },
  { id: 'shampoo', zh: '洗发水小样', ru: 'Шампунь (саше)', e: '🧴', base: 8, cat: 'daily', use: 'amen', amen: 'shampoo', w: 1, at: 'k', d: '洗漱时多一个步骤，多一点奖励' },
  { id: 'fmask', zh: '口罩', ru: 'Маска', e: '😷', base: 5, cat: 'daily', use: 'flav', line: '戴上口罩，周围的烟味和灰尘都淡了', w: 1, at: 'k', d: '小东西，聊胜于无' },
  { id: 'tissue', zh: '卫生纸', ru: 'Туалетная бумага', e: '🧻', base: 6, cat: 'daily', use: 'flav', line: '纸巾放进口袋，洗手间里可能用得上', w: 1, at: 'k', d: '车上的洗手间有时候会没有' },
  // ---- China side ----
  { id: 'hrb_sausage', zh: '哈尔滨红肠', ru: 'Харбинская колбаса', e: '🌭', base: 30, cat: 'food', use: 'snack', eat: 'hand', bites: 5, w: 1, at: 'kbc', reg: ['dongbei'], only: true, d: '东北特产，蒜香的，切片吃' },
  { id: 'dalieba', zh: '大列巴', ru: 'Большой хлеб «Да-лема»', e: '🍞', base: 25, cat: 'food', use: 'snack', eat: 'hand', bites: 6, w: 2, at: 'kb', reg: ['dongbei'], only: true, d: '哈尔滨的大圆面包，硬壳、扎实' },
  { id: 'hrb_beer', zh: '哈尔滨啤酒', ru: 'Пиво «Харбин»', e: '🍺', base: 12, cat: 'alc', use: 'snack', eat: 'drink', bites: 4, w: 1, at: 'kbc', reg: ['dongbei'], cn: 1, d: '东北的啤酒，中国的车厢里可以喝' },
  { id: 'songzi_cn', zh: '东北松子', ru: 'Кедровые орехи', e: '🌰', base: 25, cat: 'food', use: 'snack', eat: 'hand', bites: 4, w: 1, at: 'kbc', reg: ['dbshan'], only: true, d: '张广才岭的红松子' },
  { id: 'babaozhou', zh: '八宝粥', ru: 'Каша «Бабаочжоу»', e: '🥫', base: 8, cat: 'food', use: 'snack', eat: 'spoon', bites: 5, w: 1, at: 'c', cn: 1, d: '中国列车小推车上的老牌罐头粥' },
  { id: 'guazi', zh: '瓜子', ru: 'Семечки (кит.)', e: '🌻', base: 6, cat: 'food', use: 'snack', eat: 'hand', bites: 5, w: 1, at: 'c', cn: 1, d: '五香瓜子，嗑一路' },
  { id: 'huasheng', zh: '花生', ru: 'Арахис', e: '🥜', base: 6, cat: 'food', use: 'snack', eat: 'hand', bites: 5, w: 1, at: 'c', cn: 1, d: '盐水花生，小推车上必有' },
  { id: 'ludan', zh: '卤蛋 / 茶叶蛋', ru: 'Чайное яйцо', e: '🥚', base: 5, cat: 'food', use: 'snack', eat: 'hand', bites: 3, w: 1, at: 'c', cn: 1, d: '酱色的，还带点茶香' },
];
// mobile operators: coverage factor by region (x REG_SIG), the phone layer in main.js uses these
export const SIM_OPS = { mts: { zh: 'МТС', cov: { _: 1, arctic: 1.3, taiga: 1.3, siberia: 1.1, baikal: 1.1 } }, mega: { zh: 'МегаФон', cov: { _: 1, fareast: 1.3, siberia: 1.2, baikal: 1.2, taiga: 1.1, karelia: 1.1 } }, t2: { zh: 'Tele2', cov: { _: .85, central: 1, steppe: 1, south: 1 } }, bee: { zh: 'Билайн', cov: { _: .9, urals: 1.2, south: 1.1, central: 1.05, coast: 1.1 } } };
export const REG_SIG = { central: .95, northwest: .85, karelia: .55, arctic: .3, north: .5, urals: .75, siberia: .7, taiga: .3, baikal: .5, steppe: .7, south: .9, coast: .85, fareast: .55, dongbei: .85, dbshan: .55 };
export const GOOD = Object.fromEntries(GOODS.map(g => [g.id, g]));
export const REGION_PRICE = { central: 1.0, northwest: 1.05, karelia: 1.1, arctic: 1.3, north: 1.15, urals: 1.0, siberia: .95, taiga: 1.15, baikal: 1.2, steppe: .85, south: .9, coast: 1.25, fareast: 1.3, dongbei: .75, dbshan: .8 };
const KIND_PRICE = { kiosk: 1.1, babushka: .9, cart: 1.2 };
export const KIND_AT = { kiosk: 'k', babushka: 'b', cart: 'c' };
export const INV_CAP = 20;
export const invLoad = inv => Object.entries(inv || {}).reduce((a, [id, n]) => a + (GOOD[id] ? GOOD[id].w : 1) * n, 0);
export const hash01 = s => { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return (h >>> 0) / 4294967296; };

// a station of the Chinese side (its region, or the st.cn flag set by the China line data)
export const isCnStation = st => !!st && (!!st.cn || st.region === 'dongbei' || st.region === 'dbshan');
// is this good sold at this station through this channel?
function sells(g, st, kind) {
  if (!g.at.includes(KIND_AT[kind])) return false;
  const cn = isCnStation(st);
  if (g.cn === 1 && !cn) return false;
  if (g.cn === 0 && cn) return false;
  if (g.only && !(g.reg || []).includes(st.region)) return false;
  if (g.use === 'sim' && !(st.major && hash01((st.id || st.name) + g.id) < .6)) return false;     // SIM cards: big stations only, and not every operator is sold everywhere
  return true;
}
export function priceAt(g, st, kind = 'kiosk') {
  const reg = (REGION_PRICE[st.region] ?? 1) * ((g.reg || []).includes(st.region) ? .7 : 1) * (KIND_PRICE[kind] || 1);
  const jit = .9 + .25 * hash01((st.id || st.name) + g.id);
  return Math.max(1, Math.round(g.base * reg * jit));
}
// what stands on the shelf of this station: deterministic, every specialty of the region plus essentials, filled up with others
export function shelfFor(st, kind = 'kiosk') {
  const pool = GOODS.filter(g => sells(g, st, kind)), key = (st.id || st.name) + kind;
  const spec = pool.filter(g => (g.reg || []).includes(st.region)), rest = pool.filter(g => !spec.includes(g));
  const n = (kind === 'kiosk' ? 8 : kind === 'cart' ? 6 : 5) + Math.floor(hash01(key + '#') * 3);
  rest.sort((a, b) => hash01(key + a.id) - hash01(key + b.id));
  const ess = rest.filter(g => g.id === 'water' || (kind === 'kiosk' && ['brush', 'tea_box'].includes(g.id))).concat(kind === 'kiosk' ? rest.filter(g => g.cat === 'comm' || g.cat === 'med').slice(0, 3) : []);
  const list = [...spec, ...ess, ...rest.filter(g => !ess.includes(g))].slice(0, Math.max(n, spec.length));
  return list.map(g => ({ g, price: priceAt(g, st, kind) }));
}
