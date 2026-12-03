// Zero-dependency Chinese pinyin initial + LOL CN nickname search engine.

const PINYIN_BOUNDARIES = [
  ['a', '阿'],
  ['b', '芭'],
  ['c', '擦'],
  ['d', '搭'],
  ['e', '蛾'],
  ['f', '发'],
  ['g', '噶'],
  ['h', '哈'],
  ['j', '击'],
  ['k', '喀'],
  ['l', '垃'],
  ['m', '妈'],
  ['n', '拿'],
  ['o', '哦'],
  ['p', '啪'],
  ['q', '期'],
  ['r', '然'],
  ['s', '撒'],
  ['t', '塌'],
  ['w', '挖'],
  ['x', '昔'],
  ['y', '压'],
  ['z', '匝'],
];

// Explicit initials for common LOL / gaming characters outside GB2312 primary order or polyphonic.
const CHAR_INITIAL_OVERRIDES = {
  安: 'a', 艾: 'a', 奥: 'a', 黯: 'a',
  蓓: 'b', 嘣: 'b', 邦: 'b',
  璀: 'c', 璨: 'c', 炽: 'c', 翠: 'c',
  黛: 'd', 叠: 'd', 咚: 'd', 沌: 'd', 谛: 'd',
  厄: 'e', 恶: 'e',
  菲: 'f', 斐: 'f', 芙: 'f', 弗: 'f', 缚: 'f',
  罡: 'g', 格: 'g',
  彗: 'h', 泓: 'h', 皓: 'h', 瀚: 'h', 轰: 'h',
  迦: 'j', 烬: 'j', 珏: 'j', 婕: 'j', 皎: 'j', 羁: 'j', 飓: 'j', 戟: 'j', 狙: 'j', 铠: 'k',
  蔻: 'k', 奎: 'k', 咔: 'k',
  璐: 'l', 蕾: 'l', 莉: 'l', 菈: 'l', 洛: 'l', 凛: 'l', 翎: 'l', 炼: 'l', 掠: 'l', 璃: 'l',
  魅: 'm', 冥: 'm', 喵: 'm', 缪: 'm',
  妮: 'n', 娜: 'n', 弩: 'n', 溺: 'n',
  啪: 'p', 珀: 'p', 魄: 'p', 砰: 'p',
  穹: 'q', 琪: 'q', 琦: 'q', 擎: 'q',
  芮: 'r', 镕: 'r', 刃: 'r', 韧: 'r',
  娑: 's', 莎: 's', 瑟: 's', 噬: 's', 鲨: 's', 铄: 's', 殇: 's', 悚: 's',
  缇: 't', 霆: 't', 螳: 't', 饕: 't', 餮: 't',
  薇: 'w', 玮: 'w', 嗡: 'w', 巫: 'w',
  炫: 'x', 霞: 'x', 啸: 'x', 霄: 'x', 邪: 'x', 亵: 'x',
  娅: 'y', 弈: 'y', 曜: 'y', 芸: 'y', 悠: 'y', 魇: 'y', 焰: 'y', 咏: 'y',
  灼: 'z', 泽: 'z', 佐: 'z', 羁: 'j', 绽: 'z', 弑: 's', 斩: 'z', 铸: 'z', 冢: 'z',
  重: 'z', 长: 'c', 乐: 'l', 弹: 't', 血: 'x', 调: 'd', 降: 'j', 藏: 'c',
};

const initialCache = new Map();
const zhCollator =
  typeof Intl !== 'undefined' && Intl.Collator
    ? new Intl.Collator('zh-CN')
    : null;

function compareZh(a, b) {
  return zhCollator ? zhCollator.compare(a, b) : a.localeCompare(b, 'zh-CN');
}

function charInitial(ch) {
  if (/[a-z0-9]/i.test(ch)) return ch.toLowerCase();
  if (CHAR_INITIAL_OVERRIDES[ch]) return CHAR_INITIAL_OVERRIDES[ch];
  if (ch < '\u4e00' || ch > '\u9fff') return '';
  let cached = initialCache.get(ch);
  if (cached !== undefined) return cached;
  let result = '';
  for (let i = PINYIN_BOUNDARIES.length - 1; i >= 0; i--) {
    if (compareZh(ch, PINYIN_BOUNDARIES[i][1]) >= 0) {
      result = PINYIN_BOUNDARIES[i][0];
      break;
    }
  }
  initialCache.set(ch, result);
  return result;
}

export function pinyinInitials(text = '') {
  let out = '';
  for (const ch of String(text)) {
    out += charInitial(ch);
  }
  return out;
}

// Popular CN player nicknames, abbreviations, and English shorthands mapped by heroId.
export const HERO_NICKNAMES = {
  1: ['火女', '熊女', '安妮'],
  2: ['狂战', '疯狗', '奥拉夫'],
  3: ['正义巨像', '哨兵', '加里奥'],
  4: ['卡牌', 'tf', 'kp'],
  5: ['菊花信', '信爷', '赵信', 'zx'],
  6: ['螃蟹', '厄加特'],
  7: ['妖姬', 'lb', 'yj'],
  8: ['吸血鬼', '血法', 'xxg'],
  9: ['稻草人', '草人', 'dcr'],
  10: ['天使', '审判天使', 'ts'],
  11: ['剑圣', 'js', 'yi', '无极剑圣'],
  12: ['牛头', '老牛', 'nt'],
  13: ['光头', '流浪', '瑞兹', 'gt'],
  14: ['老司机', '塞恩', 'lsj'],
  15: ['轮子妈', 'lzm'],
  16: ['奶妈', '星妈', 'nm'],
  17: ['提百万', '蘑菇', 'tm'],
  18: ['小炮', '炮娘', 'xp'],
  19: ['狼人', '嗜血猎手', 'ww', 'lr'],
  20: ['雪人', '努努', 'nn'],
  21: ['女枪', '赏金', 'mf', 'nq'],
  22: ['寒冰', '艾希', 'hb'],
  23: ['蛮王', '蛮子', 'mw'],
  24: ['武器', '贾克斯', 'wq', 'jax'],
  25: ['莫甘娜', '堕落天使', 'mgn'],
  26: ['时光', '老头', 'sg'],
  27: ['炼金', 'lj'],
  28: ['寡妇', '伊芙琳', 'gf', 'eve'],
  29: ['老鼠', '图奇', 'ls'],
  30: ['死歌', 'sg'],
  31: ['大虫子', '虫子', 'dcz'],
  32: ['木木', '阿木木', 'mm'],
  33: ['龙龟', '乌龟', 'lg'],
  34: ['冰鸟', '凤凰', 'bn'],
  35: ['小丑', 'xc'],
  36: ['蒙多', 'md'],
  37: ['琴女', '36e', 'qn'],
  38: ['卡萨丁', 'ksd'],
  39: ['刀妹', 'dm', '女刀'],
  40: ['风女', 'fn'],
  41: ['船长', 'gp', 'cz'],
  42: ['飞机', 'fj'],
  43: ['扇子妈', 'szm'],
  44: ['宝石', 'bs'],
  45: ['小法', '小法师', 'xf'],
  48: ['巨魔', 'jm'],
  50: ['乌鸦', 'wy'],
  51: ['女警', 'nj'],
  53: ['机器人', '布里茨', 'jqr'],
  54: ['石头人', '石头', '混分巨兽', 'str'],
  55: ['卡特', 'kt'],
  56: ['梦魇', 'noc', 'my'],
  57: ['大树', '树精', 'ds'],
  58: ['鳄鱼', 'ey'],
  59: ['皇子', 'j4', 'hz'],
  60: ['蜘蛛', 'zz'],
  61: ['发条', 'ft'],
  62: ['猴子', '悟空', 'hz', 'wk'],
  63: ['火男', 'hn'],
  64: ['瞎子', '盲僧', '李青', 'xz', 'ms'],
  67: ['vn', '薇恩', 'uzi'],
  68: ['兰博', '烤肉', 'lb'],
  69: ['蛇女', 'sn'],
  72: ['蝎子', 'xz'],
  74: ['大头', '大发明家', 'dt'],
  75: ['狗头', '内瑟斯', 'gt'],
  76: ['豹女', 'bn'],
  77: ['乌迪尔', '德鲁伊', 'wde'],
  78: ['波比', 'bb'],
  79: ['酒桶', 'jt'],
  80: ['潘森', '斯巴达', 'ps'],
  81: ['ez', '伊泽瑞尔', '小黄毛'],
  82: ['铁男', '金属', 'tn'],
  83: ['掘墓', '牧魂人', 'jm'],
  84: ['阿卡丽', 'akl'],
  85: ['凯南', '电耗子', 'kn'],
  86: ['盖伦', '大宝剑', '草丛伦', 'gl'],
  89: ['日女', '曙光', 'rn'],
  90: ['蚂蚱', '马尔扎哈', 'mz'],
  91: ['男刀', '泰隆', 'nd'],
  92: ['锐雯', '瑞文', 'rw'],
  96: ['大嘴', 'dz'],
  98: ['慎', '腰子'],
  99: ['光辉', '拉克丝', 'lux', 'gh'],
  101: ['泽拉斯', '炮台', 'zls'],
  102: ['龙女', 'ln'],
  103: ['狐狸', '阿狸', 'hl'],
  104: ['男枪', '格雷福斯', 'nq'],
  105: ['小鱼人', '小鱼', 'xyr'],
  106: ['狗熊', '雷霆咆哮', 'gx'],
  107: ['狮子狗', '跳跳虎', 'szg'],
  110: ['韦鲁斯', '维鲁斯', 'wls'],
  111: ['泰坦', '深海泰坦', 'tt'],
  112: ['三只手', '维克托', '机械先驱', 'szs', 'wkt'],
  113: ['猪妹', 'zm'],
  114: ['剑姬', 'jj'],
  115: ['炸弹人', '吉格斯', 'zdr'],
  117: ['璐璐', '露露', 'll'],
  119: ['德莱文', '文森特', 'dlw'],
  120: ['人马', 'rm'],
  121: ['螳螂', '飞天螳螂', 'tl'],
  122: ['诺手', '断头台', 'ns'],
  126: ['杰斯', 'js', '未来守护者'],
  127: ['冰女', '丽桑卓', 'bn'],
  131: ['皎月', 'jy'],
  133: ['鸟人', '奎因', 'qy'],
  134: ['球女', '辛德拉', 'qn'],
  136: ['龙王', 'lw', 'sol'],
  141: ['凯隐', '红凯', '蓝凯', 'ky'],
  142: ['佐伊', 'zy'],
  143: ['婕拉', '荆棘', 'jl'],
  145: ['卡莎', 'ks'],
  147: ['萨勒芬妮', '歌姬', 'slfn'],
  150: ['纳尔', 'ne'],
  154: ['扎克', '翔战士', 'zk'],
  157: ['亚索', '风男', '快乐风男', '托儿索', 'ys'],
  161: ['大眼', '维克兹', 'dy'],
  163: ['岩雀', 'yq'],
  164: ['青钢影', '卡蜜尔', 'qgy'],
  166: ['阿克尚', 'aks'],
  200: ['卑尔维斯', '虚空女皇', '女皇', 'bews'],
  201: ['布隆', 'bl'],
  202: ['烬', '瘸子', 'jhin'],
  203: ['千珏', '羊灵', 'qj'],
  221: ['泽丽', '电妹', 'zl'],
  222: ['金克丝', '萝莉', 'jks', 'jinx'],
  223: ['蛤蟆', '塔姆', 'tm', 'hm'],
  233: ['贝蕾亚', '吸血萝莉', 'bly'],
  234: ['佛耶戈', '破败王', 'fyg'],
  235: ['赛娜', '圣枪', 'sn'],
  236: ['奥巴马', '卢锡安', 'lxa', 'abm'],
  238: ['劫', '火影劫', '儿童劫', 'zed'],
  240: ['克烈', '蜥蜴', 'kl'],
  245: ['艾克', 'ekko', 'ak'],
  246: ['奇亚娜', 'qyn'],
  254: ['蔚', 'vi', '拳姐'],
  266: ['剑魔', '亚托克斯', 'jm'],
  267: ['娜美', '美人鱼', 'nm'],
  268: ['沙皇', '黄鸡', 'sh'],
  350: ['猫咪', '悠米', 'mm', 'cat'],
  360: ['莎弥拉', 'sml', '玫瑰'],
  412: ['锤石', 'cs'],
  420: ['俄洛伊', '触手妈', 'ely', 'csm'],
  421: ['挖掘机', '雷克塞', 'wjj'],
  427: ['翠神', '艾翁', 'cs'],
  429: ['滑板鞋', '复仇之矛', 'hbx'],
  432: ['巴德', 'bd'],
  497: ['洛', 'luo'],
  498: ['霞', 'xia'],
  516: ['奥恩', '山羊', '打铁', 'ae'],
  517: ['塞拉斯', '偷男', 'sls'],
  518: ['妮蔻', '变色龙', 'nk'],
  523: ['月男', '厄斐琉斯', 'yn', 'efls'],
  526: ['芮尔', '铁女', 're'],
  555: ['派克', '水鬼', 'pk'],
  711: ['薇古丝', '熬夜波比', 'wgs'],
  777: ['永恩', '哥哥', 'ye'],
  799: ['狼母', '安蓓萨', 'lm', 'abs'],
  800: ['梅尔', 'mel', 'me'],
  804: ['芸阿娜', 'yan'],
  805: ['洛克', 'lk'],
  875: ['腕豪', '劲夫', '瑟提', 'wh', 'st'],
  876: ['小鹿', '莉莉娅', 'xl', 'lly'],
  887: ['格温', '剪刀妹', 'gw'],
  888: ['烈娜塔', '老板娘', 'lnt'],
  893: ['兔子', '阿萝拉', 'all', 'tz'],
  895: ['尼菈', '水鞭', 'nl'],
  897: ['奎桑提', '黑哥', 'kst'],
  901: ['小火龙', '斯莫德', 'xhl', 'smd'],
  902: ['米利欧', '小火男', 'mlo'],
  904: ['亚恒', 'yh'],
  910: ['画师', '彗', 'hs', 'hwei'],
  950: ['百裂冥犬', '狗', '纳亚菲利', 'nyfl'],
};

const heroTokenCache = new Map();
const augmentTokenCache = new Map();

export function heroSearchTokens(hero) {
  let cached = heroTokenCache.get(hero.id);
  if (cached) return cached;
  const nicknames = HERO_NICKNAMES[hero.id] ?? [];
  const raw = [
    hero.name,
    hero.title,
    hero.alias,
    pinyinInitials(hero.name),
    pinyinInitials(hero.title),
    ...nicknames,
    ...nicknames.map((n) => pinyinInitials(n)),
  ]
    .filter(Boolean)
    .map((s) => String(s).toLowerCase());
  cached = [...new Set(raw)];
  heroTokenCache.set(hero.id, cached);
  return cached;
}

export function augmentSearchTokens(aug) {
  const key = `${aug.id}:${aug.name ?? ''}`;
  let cached = augmentTokenCache.get(key);
  if (cached) return cached;
  const raw = [
    aug.name,
    aug.key,
    pinyinInitials(aug.name),
    aug.rarity,
  ]
    .filter(Boolean)
    .map((s) => String(s).toLowerCase());
  cached = [...new Set(raw)];
  augmentTokenCache.set(key, cached);
  return cached;
}

export function scoreMatch(query, primaryTokens, secondaryText = '') {
  const q = query.trim().toLowerCase();
  if (!q) return 1;
  let best = 0;
  for (const token of primaryTokens) {
    if (token === q) return 100;
    if (token.startsWith(q)) best = Math.max(best, 80 - Math.min(token.length - q.length, 20));
    else if (token.includes(q)) best = Math.max(best, 45);
  }
  if (!best && secondaryText && String(secondaryText).toLowerCase().includes(q)) {
    best = 15;
  }
  return best;
}

export function matchHero(query, hero) {
  return scoreMatch(query, heroSearchTokens(hero));
}

export function matchAugment(query, aug) {
  return scoreMatch(query, augmentSearchTokens(aug), aug.description ?? aug.card?.description ?? '');
}
