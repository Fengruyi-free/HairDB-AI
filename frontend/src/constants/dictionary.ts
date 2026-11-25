import type { CustomerProfile, Tags18D } from '../types/api';

export interface OptionItem<T = string | number> {
  value: T;
  label: string;
  hint?: string;
}

export const TAGS_18D_SCHEMA: Array<{
  key: keyof Tags18D;
  label: string;
  group: '脸型骨相' | '发质基础' | '造型工艺' | '下沉落地约束';
  isNumeric?: boolean;
  options: OptionItem<string | number>[];
}> = [
  {
    key: 'gender',
    label: '性别',
    group: '脸型骨相',
    options: [
      { value: 'female', label: '女生' },
      { value: 'male', label: '男士' },
    ],
  },
  {
    key: 'age_group',
    label: '年龄段',
    group: '脸型骨相',
    options: [
      { value: '18_25', label: '18–25岁' },
      { value: '26_35', label: '26–35岁' },
      { value: '36_45', label: '36–45岁' },
      { value: '46_plus', label: '46岁+' },
    ],
  },
  {
    key: 'face_shape',
    label: '脸型',
    group: '脸型骨相',
    options: [
      { value: 'round', label: '圆脸' },
      { value: 'square_round', label: '方圆脸' },
      { value: 'long', label: '长脸' },
      { value: 'diamond', label: '菱形脸' },
      { value: 'oval', label: '鹅蛋脸' },
      { value: 'heart', label: '心形脸' },
    ],
  },
  {
    key: 'skull_crown',
    label: '颅顶高度',
    group: '脸型骨相',
    options: [
      { value: 'low', label: '低颅顶/贴头皮' },
      { value: 'medium', label: '颅顶适中' },
      { value: 'high', label: '高颅顶' },
    ],
  },
  {
    key: 'cheekbone_jaw',
    label: '颧骨下颌特征',
    group: '脸型骨相',
    options: [
      { value: 'wide_cheekbone', label: '宽颧骨/太阳穴凹' },
      { value: 'wide_jaw', label: '宽下颌/国字腮' },
      { value: 'short_chin', label: '短下巴' },
      { value: 'balanced', label: '比例均衡' },
    ],
  },
  {
    key: 'hair_volume',
    label: '发量',
    group: '发质基础',
    options: [
      { value: 'thin', label: '偏少/露头皮' },
      { value: 'medium', label: '发量适中' },
      { value: 'thick', label: '浓密/易炸毛' },
    ],
  },
  {
    key: 'hair_texture',
    label: '发丝粗细硬度',
    group: '发质基础',
    options: [
      { value: 'fine_soft', label: '细软塌' },
      { value: 'normal', label: '中性发质' },
      { value: 'coarse_hard', label: '粗硬沙发' },
    ],
  },
  {
    key: 'natural_curl',
    label: '自然卷程度',
    group: '发质基础',
    options: [
      { value: 'straight', label: '原生直发' },
      { value: 'slight_wave', label: '微自然卷' },
      { value: 'curly_frizzy', label: '重度自然卷/毛躁' },
    ],
  },
  {
    key: 'scalp_oiliness',
    label: '头皮出油',
    group: '发质基础',
    options: [
      { value: 'oily', label: '易出油/一天塌' },
      { value: 'normal', label: '中性头皮' },
      { value: 'dry', label: '偏干/易敏' },
    ],
  },
  {
    key: 'damage_level',
    label: '发质受损度',
    group: '发质基础',
    isNumeric: true,
    options: [
      { value: 1, label: '1级·原生健康发' },
      { value: 2, label: '2级·轻度染烫' },
      { value: 3, label: '3级·中度干枯' },
      { value: 4, label: '4级·重度漂染多孔' },
      { value: 5, label: '5级·极度受损易断' },
    ],
  },
  {
    key: 'hair_length',
    label: '成品发长',
    group: '造型工艺',
    options: [
      { value: 'short', label: '短发/耳上' },
      { value: 'bob_clavicle', label: '波波/锁骨发' },
      { value: 'medium_long', label: '中长发' },
      { value: 'long', label: '长发' },
    ],
  },
  {
    key: 'bangs_style',
    label: '刘海/修饰设计',
    group: '造型工艺',
    options: [
      { value: 'none', label: '无刘海/中分' },
      { value: 'eight_bangs', label: '八字刘海' },
      { value: 'air_bangs', label: '空气/漫画刘海' },
      { value: 'side_swept', label: '法式侧分' },
      { value: 'mens_texture', label: '男士纹理/微分碎盖' },
    ],
  },
  {
    key: 'service_type',
    label: '工艺类型',
    group: '造型工艺',
    options: [
      { value: 'cut_only', label: '纯剪设计' },
      { value: 'perm', label: '质感烫发' },
      { value: 'color', label: '单染免漂' },
      { value: 'bleach_color', label: '漂染潮色' },
      { value: 'perm_and_color', label: '烫染结合' },
    ],
  },
  {
    key: 'color_tone',
    label: '色系倾向',
    group: '造型工艺',
    options: [
      { value: 'natural_black', label: '原生黑' },
      { value: 'warm_brown', label: '暖茶/摩卡棕' },
      { value: 'cool_ash', label: '冷棕/青木灰' },
      { value: 'red_violet', label: '莓果红/酒红' },
      { value: 'fashion_light', label: '浅潮色' },
    ],
  },
  {
    key: 'daily_care_level',
    label: '居家打理难度',
    group: '下沉落地约束',
    isNumeric: true,
    options: [
      { value: 1, label: '1级·自然干免吹' },
      { value: 2, label: '2级·随便吹干3分钟' },
      { value: 3, label: '3级·简单吹刘海/抹油' },
      { value: 4, label: '4级·需卷梳/烘罩' },
      { value: 5, label: '5级·夹板造型>15分钟' },
    ],
  },
  {
    key: 'natural_dry_score',
    label: '自然干还原度',
    group: '下沉落地约束',
    isNumeric: true,
    options: [
      { value: 5, label: '5/5 极高还原' },
      { value: 4, label: '4/5 稳定自然' },
      { value: 3, label: '3/5 需基础吹干' },
      { value: 2, label: '2/5 依赖造型品' },
      { value: 1, label: '1/5 仅限店吹效果' },
    ],
  },
  {
    key: 'price_tier',
    label: '县域价格带',
    group: '下沉落地约束',
    options: [
      { value: 'economy', label: '经济档 30–128元' },
      { value: 'standard', label: '中档 129–298元' },
      { value: 'premium', label: '品质档 299–598元' },
    ],
  },
  {
    key: 'filter_authenticity',
    label: '去滤镜真实度',
    group: '下沉落地约束',
    options: [
      { value: 'raw_verified', label: '纯素颜实拍核验' },
      { value: 'light_retouch', label: '轻微光线优化' },
      { value: 'heavy_filter_rejected', label: '重度照骗拦截' },
    ],
  },
];

export function formatTagValue(key: keyof Tags18D | string, value: unknown): string {
  if (value === null || value === undefined || value === '' || value === '待确认') {
    return '待面诊确认';
  }
  const field = TAGS_18D_SCHEMA.find((item) => item.key === key);
  if (!field) return String(value);
  const match = field.options.find((opt) => String(opt.value) === String(value));
  return match ? match.label : String(value);
}

export const DAILY_CARE_LEVELS: Array<{
  level: 1 | 2 | 3 | 4 | 5;
  shortLabel: string;
  salonCopy: string;
}> = [
  { level: 1, shortLabel: '1级 · 洗完自然干', salonCopy: '完全不吹造型，洗完擦干出门不炸毛' },
  { level: 2, shortLabel: '2级 · 随便吹干 (推荐)', salonCopy: '在家随便乱吹 2–3 分钟即可还原（县域最受欢迎）' },
  { level: 3, shortLabel: '3级 · 吹刘海+抹精油', salonCopy: '发根往前吹干、发尾抓半泵护发精油，约 5 分钟' },
  { level: 4, shortLabel: '4级 · 卷梳/风罩绕吹', salonCopy: '需配合手指绕吹或烘罩托举定型，约 8–12 分钟' },
  { level: 5, shortLabel: '5级 · 夹板/卷棒精修', salonCopy: '出门前需电卷棒造型 >15 分钟，适合精致拍照党' },
];

export const TOP5_BRANDS: Array<{ code: string; name: string; series: string; positioning: string }> = [
  { code: 'WELLA', name: '威娜 Wella', series: '可丽丝 Koleston', positioning: '盖白发稳·棕感高级' },
  { code: 'SCHWARZKOPF', name: '施华蔻 Schwarzkopf', series: '伊采 IGORA', positioning: '冷色准·提浅稳' },
  { code: 'LOREAL', name: '欧莱雅 L’Oréal', series: '美丝雅 Majirel', positioning: '温和光泽·经典茶棕' },
  { code: 'FIOLE', name: '菲灵 Fiole', series: '曜变系列', positioning: '日系通透·免漂冷茶' },
  { code: 'WENYA', name: '温雅 Wenya', series: '国产高性价比线', positioning: '县域高周转·经济实惠' },
];

// Exact 4 seed customers aligned with DATABASE_AND_RULES.md Section 4.4 (used as graceful hint if backend is offline)
export const SEED_DEMO_CUSTOMERS_FALLBACK: Array<
  CustomerProfile & {
    demoTag: string;
    expectedGuardrail: 'RED' | 'YELLOW' | 'GREEN';
    presetFormulaOverrides: {
      service_type: 'color' | 'bleach_color' | 'perm' | 'perm_and_color';
      current_base_level: number;
      target_level: number;
      target_color_name: string;
      is_multi_section: boolean;
      grey_hair_ratio: number;
      requested_peroxide_vol: number;
    };
  }
> = [
  {
    customer_uid: 'CUST-1001',
    name: '张姐（黑油史老客）',
    phone_masked: '138****6621',
    gender: 'female',
    allergy_history: '',
    has_black_dye_history: true,
    has_wax_history: false,
    bleach_count_last_year: 0,
    current_damage_level: 3,
    preference_notes: '42岁，白发40%，近半年自己在家用过植物泡泡染黑油，想染7度显白冷茶棕',
    demoTag: '黑油史张姐 · 触发 R02 红牌 + R07 黄牌',
    expectedGuardrail: 'RED',
    presetFormulaOverrides: {
      service_type: 'color',
      current_base_level: 3,
      target_level: 7,
      target_color_name: '冷茶棕',
      is_multi_section: true,
      grey_hair_ratio: 40,
      requested_peroxide_vol: 9,
    },
  },
  {
    customer_uid: 'CUST-1002',
    name: '小林（漂发2次受损4级）',
    phone_masked: '159****3082',
    gender: 'female',
    allergy_history: '',
    has_black_dye_history: false,
    has_wax_history: false,
    bleach_count_last_year: 2,
    current_damage_level: 4,
    preference_notes: '22岁，近1年漂发2次，发尾干枯多孔受损4级，还想漂浅潮色+同日烫卷',
    demoTag: '漂发2次小林 · 触发 R04/R05 断发红线',
    expectedGuardrail: 'RED',
    presetFormulaOverrides: {
      service_type: 'perm_and_color',
      current_base_level: 8,
      target_level: 9,
      target_color_name: '浅粉奶茶潮色',
      is_multi_section: true,
      grey_hair_ratio: 0,
      requested_peroxide_vol: 12,
    },
  },
  {
    customer_uid: 'CUST-1003',
    name: '王阿姨（头皮过敏史）',
    phone_masked: '136****9105',
    gender: 'female',
    allergy_history: '对苯二胺(PPD)染膏轻度头皮发红瘙痒史',
    has_black_dye_history: false,
    has_wax_history: false,
    bleach_count_last_year: 0,
    current_damage_level: 2,
    preference_notes: '51岁，头皮敏感有染膏发痒史，发根新生黑发+发中旧棕多段色',
    demoTag: '过敏史王阿姨 · 触发 R01 红牌 + R06 黄牌',
    expectedGuardrail: 'RED',
    presetFormulaOverrides: {
      service_type: 'color',
      current_base_level: 4,
      target_level: 6,
      target_color_name: '6/0 自然栗棕盖白发',
      is_multi_section: true,
      grey_hair_ratio: 50,
      requested_peroxide_vol: 6,
    },
  },
  {
    customer_uid: 'CUST-1004',
    name: '李同学（原生发绿牌标杆）',
    phone_masked: '187****4419',
    gender: 'female',
    allergy_history: '',
    has_black_dye_history: false,
    has_wax_history: false,
    bleach_count_last_year: 0,
    current_damage_level: 1,
    preference_notes: '24岁，方圆脸低颅顶细软塌，原生健康黑发，预算150元左右，在家只吹3分钟',
    demoTag: '绿牌李同学 · 正常安全放行标杆',
    expectedGuardrail: 'GREEN',
    presetFormulaOverrides: {
      service_type: 'color',
      current_base_level: 3,
      target_level: 6,
      target_color_name: '免漂摩卡棕',
      is_multi_section: false,
      grey_hair_ratio: 0,
      requested_peroxide_vol: 6,
    },
  },
];

export const DEFAULT_TAGS_18D: Tags18D = {
  gender: 'female',
  age_group: '26_35',
  face_shape: 'square_round',
  skull_crown: 'low',
  cheekbone_jaw: 'wide_jaw',
  hair_volume: 'thin',
  hair_texture: 'fine_soft',
  natural_curl: 'straight',
  scalp_oiliness: 'oily',
  damage_level: 2,
  hair_length: 'bob_clavicle',
  bangs_style: 'eight_bangs',
  service_type: 'cut_only',
  color_tone: 'warm_brown',
  daily_care_level: 2,
  natural_dry_score: 5,
  price_tier: 'standard',
  filter_authenticity: 'raw_verified',
};
