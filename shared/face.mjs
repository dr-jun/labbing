// 인물 아바타(0.24.0 고침 14): 고를 수 있는 것과 기본값, 받은 값 다듬기, 시작 모습, 섞기.
// 화면(src/face)과 서버(server/faces.mjs)가 같은 것을 씁니다. 머리 · 안경 · 모자 · 옷 · 얼굴 윤곽은 그림 부품(public/face)이고, 눈 · 눈썹 · 코 · 입 · 수염 · 점은 화면이 그립니다.
// 성별은 시작 모습과 섞기, 보여 주는 순서에만 씁니다. 어떤 부품이든 누구나 고를 수 있습니다.

export const GENDERS = [['f', '여성'], ['m', '남성'], ['n', '중성']];

// 부품 이름과 어울리는 쪽. 없는 파일은 화면이 빼고 보여 줍니다(public/face/parts.json).
export const HEADS = [['round', '둥근 얼굴'], ['slim', '갸름한 얼굴'], ['square', '각진 얼굴']];
export const HAIRS = [
  ['kim-leaf', '리프컷', 'n'], ['curtain-mid', '가운데 가르마', 'n'], ['wolf-cut', '울프컷', 'n'], ['curly-mid', '곱슬 중간 머리', 'n'], ['short-curly', '짧은 곱슬', 'n'], ['pixie', '아주 짧은 커트', 'n'], ['low-tail', '낮은 꽁지머리', 'n'], ['afro', '둥근 곱슬', 'n'],
  ['chin-bob', '턱선 단발', 'f'], ['bob-bangs', '앞머리 단발', 'f'], ['long-straight', '긴 생머리', 'f'], ['long-bangs', '앞머리 긴 생머리', 'f'], ['long-wavy', '긴 웨이브', 'f'], ['ponytail', '묶은 머리', 'f'], ['bun', '올림머리', 'f'], ['side-braid', '땋은 머리', 'f'],
  ['short-crop', '짧은 머리', 'm'], ['dandy', '내린 앞머리', 'm'], ['two-block', '투블록', 'm'], ['side-part', '옆 가르마', 'm'], ['slick-back', '넘긴 머리', 'm'], ['short-perm', '짧은 펌', 'm'], ['buzz', '스포츠머리', 'm'], ['receding', '이마가 넓은 머리', 'm']
];
export const WEARS = [['coat', '흰 가운'], ['shirt', '셔츠'], ['knit', '니트'], ['hoodie', '후드'], ['blazer', '블레이저'], ['sweatshirt', '맨투맨'], ['turtleneck', '터틀넥'], ['scrubs', '수술복']];
export const GLASSES = [['round', '동그란 안경'], ['square', '네모 안경'], ['horn', '뿔테'], ['metal-thin', '얇은 금속테'], ['half-rim', '반무테'], ['rimless', '무테'], ['cat-eye', '캣아이'], ['goggles', '실험용 보안경']];
export const SUNGLASSES = [['aviator', '보잉'], ['wayfarer', '웨이페어러'], ['round', '동그란 선글라스'], ['oversized', '큰 테'], ['cat-eye', '캣아이'], ['sport', '스포츠']];
export const HATS = [['beanie', '비니'], ['cap', '볼캡'], ['headband', '머리띠'], ['headphones', '헤드폰'], ['hair-cap', '실험용 헤어캡'], ['mask', '마스크']];

// 화면이 그리는 것
export const EYES = [['dot', '또렷한 눈'], ['round', '동그란 눈'], ['big', '큰 눈'], ['iris', '맑은 눈'], ['almond', '아몬드 눈'], ['cat', '올라간 눈'], ['droop', '처진 눈'], ['narrow', '가는 눈'], ['sleepy', '졸린 눈'], ['smile', '웃는 눈'], ['closed', '감은 눈'], ['wink', '윙크'], ['wide', '놀란 눈'], ['line', '실눈'], ['star', '별 눈'], ['heart', '하트 눈']];
export const LASHES = [['none', '없음'], ['wing', '꼬리 한 가닥'], ['short', '짧은 속눈썹'], ['long', '긴 속눈썹'], ['both', '위아래 속눈썹']];
export const BROWS = [['none', '없음'], ['soft', '부드러운'], ['straight', '일자'], ['arch', '아치'], ['thin', '가는'], ['thick', '굵은'], ['bushy', '짙은'], ['up', '올라간'], ['down', '처진'], ['short', '짧은'], ['worry', '걱정하는'], ['raise', '한쪽 올린']];
export const NOSES = [['none', '없음'], ['dot', '점 코'], ['button', '동글 코'], ['soft', '콧방울'], ['line', '옆선'], ['bridge', '콧대'], ['tall', '긴 코'], ['wide', '넓은 코'], ['point', '뾰족코'], ['shade', '그림자만']];
export const MOUTHS = [['smile', '미소'], ['grin', '크게 웃기'], ['open', '활짝'], ['laugh', '하하'], ['teeth', '이 보이기'], ['smirk', '씩'], ['lips', '도톰한 입술'], ['kiss', '앙다문 입술'], ['cat', '고양이 입'], ['small', '작은 입'], ['flat', '담담하게'], ['wavy', '머쓱하게'], ['oh', '오'], ['frown', '시무룩'], ['tongue', '메롱']];
export const CHEEKS = [['none', '없음'], ['soft', '은은하게'], ['round', '동그랗게'], ['lines', '빗금'], ['high', '광대 위로']];
export const MARKS = [['freckles', '주근깨'], ['mole-eye', '눈 밑 점'], ['mole-lip', '입가 점'], ['mole-cheek', '볼 점'], ['mole-chin', '턱 점'], ['dimple', '보조개'], ['bags', '다크서클'], ['crow', '눈가 주름'], ['fold', '팔자 주름'], ['bandaid', '반창고']];
export const BEARDS = [['none', '없음'], ['stubble', '까슬한 수염'], ['mustache', '콧수염'], ['handlebar', '말린 콧수염'], ['soul', '아랫입술 수염'], ['goatee', '염소수염'], ['circle', '둥근 수염'], ['chin', '턱수염'], ['full', '덥수룩한 수염']];
export const EARRINGS = [['none', '없음'], ['stud', '작은 귀걸이'], ['pearl', '진주'], ['hoop', '링'], ['drop', '드롭'], ['star', '별'], ['one', '한쪽만']];
export const PATTERNS = [['none', '무늬 없음'], ['stripe', '가로줄'], ['pin', '세로줄'], ['check', '체크'], ['dots', '물방울']];
export const PINS = [['none', '없음'], ['card', '사원증'], ['pen', '펜'], ['star', '별 배지'], ['heart', '하트 배지']];

// 색표. 여기에 없는 색도 직접 고를 수 있습니다.
export const SKINS = ['#fde5d4', '#fbd9c3', '#f6cdb0', '#eebd98', '#e2a880', '#d3946a', '#bd7c54', '#a36642', '#875033', '#6b3d27', '#4f2c1d', '#fbe0c8'];
export const HAIR_COLORS = ['#2a2426', '#3b2d2b', '#4e3830', '#6b4632', '#8a5a3a', '#b07a48', '#d9a860', '#efd596', '#a8442e', '#d06a45', '#8f929b', '#d9dbe2', '#f5f3f0', '#f29bb5', '#8b6fd0', '#4f7fd6', '#2f9e93', '#7fb56a'];
export const CLOTH_COLORS = ['#f4f6fb', '#dfe4ee', '#8d94a3', '#4a5060', '#23262f', '#2c3e78', '#3f6fc4', '#8fbde8', '#2f8f86', '#4e9a5c', '#a9c77b', '#f2c94c', '#ee9a4d', '#e0604f', '#b23a48', '#f0a3b8', '#a98be0', '#6a4c93', '#8a5f44', '#efe2cc'];
export const EYE_COLORS = ['#2a2224', '#4a2f22', '#7a4b28', '#9a7a35', '#4f7a4a', '#2f7f86', '#3f72b8', '#6b7688', '#7a56b0', '#b0475c'];
export const LIP_COLORS = ['#8a4038', '#c0564c', '#d9746a', '#e58a90', '#d8476a', '#b02c48', '#8c2f4a', '#a86a50'];
export const BLUSH_COLORS = ['#f2837c', '#f59a86', '#ee7fa0', '#e8955c', '#c96a86'];
export const FRAME_COLORS = ['#2b2d35', '#5a3a2a', '#8a6a3a', '#c9a24e', '#b9bdc8', '#f2f3f7', '#c14b4b', '#3f6fc4', '#2f8f86', '#8f6fd0'];
export const LENS_COLORS = ['#23262f', '#4a3728', '#3d5a45', '#33527f', '#7a4b86', '#b5574e', '#d89a3e', '#7fb8d8'];
export const METAL_COLORS = ['#e6c06a', '#d5d9e2', '#f5f1ea', '#e59a8a', '#3f6fc4', '#2f9e93', '#c14b4b', '#2b2d35'];
export const BACKS = ['', '#e6edf9', '#d5e4fb', '#d7f0e6', '#fdeecb', '#fcdfd6', '#f6dcea', '#e5def8', '#dfe3ea', '#30384b'];

const ids = list => list.map(x => x[0]);
// 글자로 고르는 칸: [칸, 고를 수 있는 값, 기본값]
const PICK = {
  g: [ids(GENDERS), 'n'], head: [ids(HEADS), 'round'], eye: [ids(EYES), 'dot'], lash: [ids(LASHES), 'none'], brow: [ids(BROWS), 'soft'], nose: [ids(NOSES), 'none'], mouth: [ids(MOUTHS), 'smile'],
  cheek: [ids(CHEEKS), 'soft'], beard: [ids(BEARDS), 'none'], hair: [['none', ...ids(HAIRS)], 'kim-leaf'], wear: [ids(WEARS), 'coat'], pattern: [ids(PATTERNS), 'none'], pin: [ids(PINS), 'none'],
  glass: [['none', ...ids(GLASSES), ...ids(SUNGLASSES).map(x => 'sun-' + x)], 'none'], hat: [['none', ...ids(HATS)], 'none'], ear: [ids(EARRINGS), 'none']
};
// 막대로 고르는 칸(-10 ~ 10, 기본 0)
export const SLIDES = ['eyeS', 'eyeW', 'eyeX', 'eyeY', 'eyeR', 'browW', 'browY', 'browR', 'noseS', 'noseY', 'mouthS', 'mouthY', 'cheekA', 'glassS', 'glassY', 'lensA', 'hairY'];
// 색 칸: 기본값. 빈 값('')은 '따로 정하지 않음'입니다(눈썹 · 수염은 머리색을 따르고, 배경은 비웁니다).
const COLOR = { skin: '#f6cdb0', eyeC: '#2a2224', browC: '', mouthC: '#8a4038', cheekC: '#f2837c', beardC: '', hairC: '#3b2d2b', tipC: '', shadeC: '', wearC: '#f4f6fb', innerC: '#2c3e78', frameC: '#2b2d35', lensC: '#23262f', hatC: '#3f6fc4', earC: '#e6c06a', back: '' };
const LOOSE = new Set(['browC', 'beardC', 'tipC', 'shadeC', 'back']);

export const BLANK = Object.freeze({ ...Object.fromEntries(Object.entries(PICK).map(([k, v]) => [k, v[1]])), ...Object.fromEntries(SLIDES.map(k => [k, 0])), ...COLOR, marks: Object.freeze([]), flip: false, lid: false });

// 밖에서 온 값을 아는 것만 남깁니다.
export function cleanFace(v) {
  const x = v && typeof v === 'object' && !Array.isArray(v) ? v : {}, out = {};
  for (const [k, [list, d]] of Object.entries(PICK)) out[k] = list.includes(x[k]) ? x[k] : d;
  for (const k of SLIDES) { const n = Math.round(Number(x[k])); out[k] = Number.isFinite(n) ? Math.max(-10, Math.min(10, n)) : 0; }
  for (const [k, d] of Object.entries(COLOR)) out[k] = typeof x[k] === 'string' && /^#[0-9a-f]{6}$/i.test(x[k]) ? x[k].toLowerCase() : x[k] === '' && LOOSE.has(k) ? '' : d;
  const marks = Array.isArray(x.marks) ? x.marks : [];
  out.marks = ids(MARKS).filter(m => marks.includes(m));
  out.flip = x.flip === true; out.lid = x.lid === true;
  return out;
}
export const faceOf = patch => cleanFace({ ...BLANK, ...patch });

// 시작 모습: 성별마다 몇 가지. 고른 뒤에 무엇이든 바꿀 수 있습니다.
export const STARTS = {
  f: [
    { hair: 'chin-bob', eye: 'dot', lash: 'wing', brow: 'soft', mouth: 'smile', wear: 'coat', innerC: '#8fbde8' },
    { hair: 'ponytail', eye: 'round', lash: 'short', brow: 'thin', mouth: 'grin', wear: 'knit', wearC: '#a98be0', hairC: '#4e3830' },
    { hair: 'long-wavy', eye: 'iris', eyeC: '#7a4b28', lash: 'long', brow: 'arch', mouth: 'lips', mouthC: '#d9746a', wear: 'blazer', wearC: '#2c3e78', innerC: '#f4f6fb', hairC: '#6b4632', ear: 'pearl', earC: '#f5f1ea' },
    { hair: 'bun', glass: 'round', eye: 'dot', lash: 'wing', brow: 'soft', mouth: 'smile', wear: 'shirt', wearC: '#f0a3b8' }
  ],
  m: [
    { hair: 'short-crop', eye: 'dot', brow: 'straight', mouth: 'smile', wear: 'coat', innerC: '#2c3e78', cheekA: -4 },
    { hair: 'dandy', eye: 'dot', brow: 'thick', mouth: 'grin', wear: 'hoodie', wearC: '#8d94a3', hairC: '#2a2426', cheekA: -4 },
    { hair: 'side-part', glass: 'horn', eye: 'dot', brow: 'straight', mouth: 'smile', wear: 'shirt', wearC: '#8fbde8', head: 'square', cheekA: -6 },
    { hair: 'buzz', eye: 'almond', brow: 'bushy', mouth: 'smirk', beard: 'stubble', wear: 'sweatshirt', wearC: '#4e9a5c', skin: '#e2a880', cheek: 'none' }
  ],
  n: [
    { hair: 'kim-leaf', eye: 'dot', brow: 'soft', mouth: 'smile', wear: 'coat', innerC: '#2c3e78' },
    { hair: 'curly-mid', eye: 'big', eyeC: '#4a2f22', brow: 'soft', mouth: 'grin', wear: 'knit', wearC: '#f2c94c', hairC: '#6b4632', skin: '#eebd98' },
    { hair: 'pixie', eye: 'dot', brow: 'up', mouth: 'smirk', wear: 'turtleneck', wearC: '#23262f', glass: 'metal-thin', frameC: '#c9a24e' },
    { hair: 'wolf-cut', eye: 'sleepy', brow: 'straight', mouth: 'flat', wear: 'sweatshirt', wearC: '#2f8f86', hairC: '#2a2426', ear: 'hoop', earC: '#d5d9e2' }
  ]
};

// 지금 쓰는 그림(public/sprites)에 가까운 시작 모습. 편집기를 처음 열 때 여기서 시작합니다.
export const NEAR = {
  me: { g: 'n', hair: 'kim-leaf', wear: 'coat', innerC: '#2c3e78' },
  p01: { g: 'f', hair: 'chin-bob', glass: 'round', wear: 'blazer', wearC: '#2c3e78', innerC: '#f4f6fb', ear: 'pearl', earC: '#f5f1ea' },
  p02: { g: 'f', hair: 'ponytail', wear: 'coat', innerC: '#8fbde8', lash: 'wing' }, p03: { g: 'f', hair: 'bob-bangs', wear: 'coat', innerC: '#a98be0' },
  p04: { g: 'm', hair: 'short-perm', wear: 'hoodie', wearC: '#8d94a3', brow: 'straight' }, p05: { g: 'f', hair: 'long-wavy', wear: 'coat', innerC: '#3f6fc4', hairC: '#4e3830' },
  p06: { g: 'f', hair: 'side-braid', wear: 'knit', wearC: '#efe2cc' }, p07: { g: 'm', hair: 'short-crop', glass: 'round', wear: 'coat', innerC: '#2c3e78', brow: 'thick' },
  p08: { g: 'm', hair: 'dandy', wear: 'sweatshirt', wearC: '#2c3e78', hairC: '#2a2426' }, p09: { g: 'f', hair: 'low-tail', glass: 'round', wear: 'knit', wearC: '#a98be0' },
  p10: { g: 'f', hair: 'long-straight', wear: 'coat', innerC: '#8fbde8' }, p11: { g: 'm', hair: 'curtain-mid', wear: 'coat', innerC: '#8fbde8' },
  p12: { g: 'f', hair: 'bun', wear: 'sweatshirt', wearC: '#efe2cc' }, p13: { g: 'm', hair: 'dandy', hat: 'cap', hatC: '#3f6fc4', wear: 'sweatshirt', wearC: '#f2c94c' },
  p14: { g: 'f', hair: 'ponytail', wear: 'coat', innerC: '#dfe4ee', pin: 'card' }, p15: { g: 'm', hair: 'short-crop', wear: 'shirt', wearC: '#3f6fc4', brow: 'thick' },
  p16: { g: 'm', hair: 'dandy', glass: 'square', wear: 'turtleneck', wearC: '#2c3e78', hairC: '#2a2426' }, p17: { g: 'f', hair: 'long-wavy', wear: 'blazer', wearC: '#e0604f', innerC: '#f4f6fb', ear: 'pearl', earC: '#f5f1ea' },
  p18: { g: 'f', hair: 'low-tail', wear: 'shirt', wearC: '#8d94a3' }
};
export const nearFace = avatar => faceOf(NEAR[avatar] || NEAR.me);

// 섞기: 고른 성별에 어울리는 것을 더 자주, 튀는 것(별 눈 · 메롱 · 반창고)은 드물게 고릅니다.
/** @param {string} g @param {() => number} rnd @param {(group: string, id: string) => boolean} has */
export function shuffleFace(g, rnd = Math.random, has = () => true) {
  const one = list => list[Math.floor(rnd() * list.length)], often = p => rnd() < p;
  const hairs = HAIRS.filter(h => has('hair', h[0])), mine = hairs.filter(h => h[2] === g), mid = hairs.filter(h => h[2] === 'n');
  const wears = WEARS.filter(x => has('wear', x[0])), gl = GLASSES.filter(x => has('glasses', x[0])), sun = SUNGLASSES.filter(x => has('sunglasses', x[0])), hats = HATS.filter(x => has('hat', x[0]) && x[0] !== 'mask'), heads = HEADS.filter(x => has('head', x[0]));
  const natural = HAIR_COLORS.slice(0, 8), soft = () => Math.round((rnd() - 0.5) * 8);
  const glass = often(0.36) && gl.length ? one(gl)[0] : often(0.12) && sun.length ? 'sun-' + one(sun)[0] : 'none';
  return faceOf({
    g, head: heads.length ? one(heads)[0] : 'round', skin: one(SKINS.slice(0, 10)),
    hair: (g !== 'n' && mine.length && often(0.75) ? one(mine) : mid.length ? one(mid) : one(hairs))?.[0] || 'none', hairC: often(0.82) ? one(natural) : one(HAIR_COLORS), tipC: often(0.08) ? one(HAIR_COLORS) : '', flip: often(0.5),
    eye: often(0.9) ? one(['dot', 'dot', 'round', 'big', 'iris', 'almond', 'cat', 'droop', 'sleepy', 'smile', 'narrow']) : one(ids(EYES)), eyeC: often(0.7) ? one(EYE_COLORS.slice(0, 3)) : one(EYE_COLORS), eyeS: soft(), eyeX: Math.round(soft() / 2), eyeY: Math.round(soft() / 2), eyeR: Math.round(soft() / 2),
    lash: g === 'f' ? one(['wing', 'short', 'long', 'none', 'both']) : g === 'n' ? one(['none', 'none', 'wing']) : 'none', lid: often(0.3), shadeC: g === 'f' && often(0.2) ? one(BLUSH_COLORS) : '',
    brow: one(g === 'm' ? ['straight', 'thick', 'bushy', 'up', 'soft'] : g === 'f' ? ['soft', 'thin', 'arch', 'straight'] : ['soft', 'straight', 'thin', 'up']), browY: Math.round(soft() / 2), browW: Math.round(soft() / 2),
    nose: one(['none', 'none', 'dot', 'button', 'soft', 'line', 'shade']), mouth: often(0.9) ? one(['smile', 'smile', 'grin', 'open', 'teeth', 'smirk', 'lips', 'cat', 'small', 'flat']) : one(ids(MOUTHS)), mouthC: one(g === 'm' ? LIP_COLORS.slice(0, 2) : LIP_COLORS), mouthS: Math.round(soft() / 2),
    cheek: g === 'm' ? one(['none', 'soft']) : one(['soft', 'soft', 'round', 'high']), cheekC: one(BLUSH_COLORS), marks: often(0.3) ? [one(ids(MARKS).slice(0, 6))] : [],
    beard: g === 'm' && often(0.22) ? one(['stubble', 'mustache', 'goatee', 'full', 'circle']) : 'none',
    glass, frameC: one(FRAME_COLORS), lensC: one(LENS_COLORS), hat: often(0.14) && hats.length ? one(hats)[0] : 'none', hatC: one(CLOTH_COLORS),
    ear: g === 'f' ? one(['none', 'none', 'stud', 'pearl', 'hoop', 'drop']) : often(0.1) ? 'hoop' : 'none', earC: one(METAL_COLORS),
    wear: wears.length ? one(wears)[0] : 'coat', wearC: one(CLOTH_COLORS), innerC: one(CLOTH_COLORS), pattern: often(0.12) ? one(['stripe', 'check', 'dots', 'pin']) : 'none', back: often(0.35) ? one(BACKS) : ''
  });
}

// 사진이나 구운 그림의 최대 크기, 그림 주소
export const FACE_BYTES = 90_000;
export const facePath = (ws, person, n) => '/api/workspaces/' + ws + '/faces/' + person + '?v=' + n;
export const isFacePath = v => typeof v === 'string' && /^\/api\/workspaces\/[\w-]+\/faces\/[\w-]+\?v=\d+$/.test(v);
// 사람 그림을 바꾸면 FACE_V를 올립니다. 이름이 같은 그림은 브라우저가 4시간 동안 옛것을 쓰기 때문입니다(2026-12-10 김 교수 · 최민재 새 얼굴).
export const FACE_V = '1210e';
export const faceSrc = avatar => isFacePath(avatar) ? avatar : '/sprites/' + (avatar || 'p05') + '.webp?v=' + FACE_V;
