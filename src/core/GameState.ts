import { AlertLevel, Difficulty, DisguiseType, eventBus } from './EventBus';

export interface InventoryItem {
  id: string;
  name: string;
  shortName: string;
  category: 'tool' | 'weapon' | 'medical' | 'decoy' | 'key' | 'material';
  description: string;
  contraband: boolean; // If held openly, blows disguise!
  quantity: number;
  maxStack: number;
  equippable: boolean;
  icon: string;
}

export interface DocumentEntry {
  id: string;
  title: string;
  category: 'clue' | 'evidence' | 'rule' | 'letter';
  location: string;
  dateLabel: string;
  content: string;
  codeHint?: string;
}

export interface QuestObjective {
  id: string;
  title: string;
  detail: string;
  completed: boolean;
  optional?: boolean;
  targetPos?: [number, number, number];
}

export interface PhoneMessage {
  id: string;
  sender: string;
  time: string;
  text: string;
  unread?: boolean;
}

export interface DifficultyProfile {
  id: Difficulty;
  name: string;
  subtitle: string;
  description: string;
  checkpointsEnabled: boolean;
  manualSaveEnabled: boolean;
  visionMultiplier: number;
  hearingMultiplier: number;
  damageMultiplier: number;
  staminaRegenMultiplier: number;
  lockpickWindowScale: number;
  minimalHud: boolean;
}

export const DIFFICULTY_PROFILES: Record<Difficulty, DifficultyProfile> = {
  story: {
    id: 'story',
    name: '简单 · 剧情体验',
    subtitle: '随时存档 + 自动存档点',
    description: '开放随时手动存档与所有存档点，敌人警觉增速放缓、搏斗容错更高，适合沉浸体验完整剧情与探索。',
    checkpointsEnabled: true,
    manualSaveEnabled: true,
    visionMultiplier: 0.72,
    hearingMultiplier: 0.75,
    damageMultiplier: 0.65,
    staminaRegenMultiplier: 1.25,
    lockpickWindowScale: 1.35,
    minimalHud: false,
  },
  realistic: {
    id: 'realistic',
    name: '标准 · 真实潜行',
    subtitle: '仅限存档点（推荐）',
    description: '不开放随时存档，仅可在章节节点与园区隐藏记事本处存档。真实声光感知与搏斗代价，步步为营。',
    checkpointsEnabled: true,
    manualSaveEnabled: false,
    visionMultiplier: 1.0,
    hearingMultiplier: 1.0,
    damageMultiplier: 1.0,
    staminaRegenMultiplier: 1.0,
    lockpickWindowScale: 1.0,
    minimalHud: false,
  },
  extreme: {
    id: 'extreme',
    name: '极境 · 硬核铁人',
    subtitle: '无存档点 · 无随时存档',
    description: '禁用全部存档点与手动存档，一次落网即重返起点。安保嗅觉敏锐、伤势致命、极简战术 HUD，直面窒息压迫。',
    checkpointsEnabled: false,
    manualSaveEnabled: false,
    visionMultiplier: 1.3,
    hearingMultiplier: 1.25,
    damageMultiplier: 1.55,
    staminaRegenMultiplier: 0.85,
    lockpickWindowScale: 0.78,
    minimalHud: true,
  },
};

export const ITEM_TEMPLATES: Record<string, Omit<InventoryItem, 'quantity'>> = {
  wire_pick: {
    id: 'wire_pick',
    name: '自制铁丝撬锁针',
    shortName: '铁丝针',
    category: 'tool',
    description: '林彻用铁架床绑线与发卡弯折打磨而成，可开启简易挂锁与宿舍门锁，也可用于短接裸露弱电端子。',
    contraband: false,
    maxStack: 1,
    equippable: true,
    icon: 'wire',
  },
  flashlight: {
    id: 'flashlight',
    name: '物业强光手电',
    shortName: '强光手电',
    category: 'tool',
    description: '从洗衣房物业柜拿到的防水电筒。照亮暗处极有效，但强光也会立刻暴露你的位置（按 T 随时开关）。',
    contraband: false,
    maxStack: 1,
    equippable: true,
    icon: 'light',
  },
  wrench: {
    id: 'wrench',
    name: '重型活动扳手',
    shortName: '活动扳手',
    category: 'weapon',
    description: '8 寸碳钢扳手。可撬松通风滤网、在绝境中格挡警棍并反击。公开手持会被保安视作明显违禁武器！',
    contraband: true,
    maxStack: 1,
    equippable: true,
    icon: 'wrench',
  },
  glass_bottle: {
    id: 'glass_bottle',
    name: '空玻璃饮料瓶',
    shortName: '玻璃瓶',
    category: 'decoy',
    description: '按左键向前掷出，碎裂声可把半径 14 米内的保安吸引至落点排查。',
    contraband: false,
    maxStack: 4,
    equippable: true,
    icon: 'bottle',
  },
  bandage: {
    id: 'bandage',
    name: '消毒止血绷带',
    shortName: '止血绷带',
    category: 'medical',
    description: '浸过医用酒精的干净纱布。按左键或 R 使用，可止住流血并恢复 45 点生命值。',
    contraband: false,
    maxStack: 5,
    equippable: true,
    icon: 'bandage',
  },
  cloth_scrap: {
    id: 'cloth_scrap',
    name: '撕碎的干净布条',
    shortName: '布条',
    category: 'material',
    description: '搭配医用酒精可在背包中合成为消毒止血绷带。',
    contraband: false,
    maxStack: 6,
    equippable: false,
    icon: 'cloth',
  },
  alcohol_bottle: {
    id: 'alcohol_bottle',
    name: '工业/医用酒精小瓶',
    shortName: '酒精',
    category: 'material',
    description: '洗衣房与洗漱间常见清洁消毒液，与干净布条可合成止血绷带。',
    contraband: false,
    maxStack: 6,
    equippable: false,
    icon: 'alcohol',
  },
  laundry_key: {
    id: 'laundry_key',
    name: 'B栋洗衣房备用铜钥匙',
    shortName: '洗衣房钥匙',
    category: 'key',
    description: '挂在二楼杂物间里的旧铜钥匙，可打开一楼物业洗衣房铁门。',
    contraband: false,
    maxStack: 1,
    equippable: false,
    icon: 'key',
  },
  // --- Act 2 Tactical Gear, Crafting & Narrative Items ---
  chili_powder: {
    id: 'chili_powder',
    name: '高辣度辣椒粉包',
    shortName: '辣椒粉',
    category: 'material',
    description: '茶水间偷拿的东南亚魔鬼椒粉，与塑料喷瓶和水可在背包合成自制辣椒水喷雾。',
    contraband: false,
    maxStack: 4,
    equippable: false,
    icon: 'chili',
  },
  spray_bottle: {
    id: 'spray_bottle',
    name: '清洁塑料喷壶',
    shortName: '塑料喷瓶',
    category: 'material',
    description: '装满清水的清洁喷壶，加入辣椒粉即可自制强效致盲防身喷雾。',
    contraband: false,
    maxStack: 4,
    equippable: false,
    icon: 'spray',
  },
  pepper_spray: {
    id: 'pepper_spray',
    name: '自制辣椒水喷雾',
    shortName: '辣椒喷雾',
    category: 'weapon',
    description: '按左键向前喷出强刺激辣雾，使 4.5 米内敌人剧烈咳嗽致盲 5.5 秒，创造绝佳脱身或制服窗口。',
    contraband: false,
    maxStack: 6,
    equippable: true,
    icon: 'pepper',
  },
  fire_extinguisher: {
    id: 'fire_extinguisher',
    name: '干粉灭火器',
    shortName: '灭火器',
    category: 'weapon',
    description: '按左键喷射大范围浓密干粉烟幕，瞬间致盲近敌并物理遮挡敌人与摄像头视线 9 秒！公开手持会暴露伪装。',
    contraband: true,
    maxStack: 3,
    equippable: true,
    icon: 'extinguisher',
  },
  stun_baton: {
    id: 'stun_baton',
    name: '缴获高压电击棍',
    shortName: '电击棍',
    category: 'weapon',
    description: '安保骨干配备的高压电击棍（剩余电量有限）。按左键近身放电可瞬间无声击晕目标！公开手持属高危违禁物。',
    contraband: true,
    maxStack: 4,
    equippable: true,
    icon: 'stun',
  },
  sedative: {
    id: 'sedative',
    name: '强效安眠滴剂',
    shortName: '安眠滴剂',
    category: 'tool',
    description: '在茶水间药箱找到的强效助眠药水，可暗中倒入豹哥办公桌上的茶杯中，无声放倒目标。',
    contraband: false,
    maxStack: 2,
    equippable: false,
    icon: 'sedative',
  },
  yellow_card: {
    id: 'yellow_card',
    name: '组长级门禁黄卡',
    shortName: '组长黄卡',
    category: 'key',
    description: '“豹哥”王强随身保管的 A 栋管理层门禁黄卡，可刷开 3F B-03 弱电信号井与货梯通道。',
    contraband: false,
    maxStack: 1,
    equippable: false,
    icon: 'card',
  },
  phone_board: {
    id: 'phone_board',
    name: '旧款双卡手机主板',
    shortName: '旧机主板',
    category: 'material',
    description: '苏晴冒死私藏的完好手机主板，搭配电池与境外漫游 SIM 卡即可拼装成可发求救坐标的加密手机。',
    contraband: false,
    maxStack: 1,
    equippable: false,
    icon: 'board',
  },
  sim_battery: {
    id: 'sim_battery',
    name: '锂电池与境外漫游 SIM 卡',
    shortName: '电池+SIM卡',
    category: 'material',
    description: '从豹哥抽屉没收物里找回的可用电池与境外漫游卡，与旧机主板组合即可发出求救信号。',
    contraband: false,
    maxStack: 1,
    equippable: false,
    icon: 'sim',
  },
  rescue_phone: {
    id: 'rescue_phone',
    name: '改装求救加密手机',
    shortName: '求救手机',
    category: 'tool',
    description: '林彻亲手拼装的可用双卡求救机！前往 A 栋 3F B-03 弱电信号井桥接微弱基站信号发出精准坐标。',
    contraband: false,
    maxStack: 1,
    equippable: false,
    icon: 'phone',
  },
  // --- Act 3 Kitchen / Confinement Items ---
  ahkun_meds: {
    id: 'ahkun_meds',
    name: '阿坤被扣押的降压药与债条',
    shortName: '阿坤药盒',
    category: 'key',
    description: '安保从后厨帮工阿坤身上没收的救命降压药和赌债借条。还给他可换取保安制服、地牢钥匙与货车出园路线！',
    contraband: false,
    maxStack: 1,
    equippable: false,
    icon: 'meds',
  },
  cell_key: {
    id: 'cell_key',
    name: '地下禁闭室重型铜钥匙',
    shortName: '黑屋钥匙',
    category: 'key',
    description: '阿坤送饭时偷配的 B1 禁闭铁牢钥匙，可直接无声开启关押陈明的 03 号禁闭间。',
    contraband: false,
    maxStack: 1,
    equippable: false,
    icon: 'key',
  },
  blue_card: {
    id: 'blue_card',
    name: '物业安保门禁蓝卡',
    shortName: '安保蓝卡',
    category: 'key',
    description: '地下禁闭室值班安保的高级蓝卡，可刷开 1F 装卸区重型铁门直抵第四幕行政楼与中心配电房！',
    contraband: false,
    maxStack: 1,
    equippable: false,
    icon: 'card',
  },
  ledger_usb_part: {
    id: 'ledger_usb_part',
    name: '陈明的洗钱账本加密 U 盘',
    shortName: '账本U盘',
    category: 'tool',
    description: '陈明拼死藏匿的跨境洗钱流水与受害人记录 U 盘。与行政楼保险柜总账合流即可彻底捣毁金隅园区！',
    contraband: false,
    maxStack: 1,
    equippable: false,
    icon: 'usb',
  },
  // --- Act 4 & Act 5 Finale Items ---
  master_evidence: {
    id: 'master_evidence',
    name: '园区总账本与全员扣押护照袋',
    shortName: '总账与护照',
    category: 'tool',
    description: '从行政楼 2F 总监保险柜夺回的全员护照原件、金主银行流水与被害人完整名册！真结局《破晓雷霆》核心铁证。',
    contraband: false,
    maxStack: 1,
    equippable: false,
    icon: 'evidence',
  },
  red_card: {
    id: 'red_card',
    name: '园区高管红卡（外围通行）',
    shortName: '高管红卡',
    category: 'key',
    description: '雷队长保管的最高权限红卡，可开启通往第五幕外围高墙隔离带的重型防暴门！',
    contraband: false,
    maxStack: 1,
    equippable: false,
    icon: 'card',
  },
  bolt_cutter: {
    id: 'bolt_cutter',
    name: '重型绝缘断线钳',
    shortName: '断线钳',
    category: 'tool',
    description: '中心配电房工具柜内的 24 寸绝缘钢丝钳！可在断电后剪开外围失压电子围栏，开启【路线A：排污暗渠线】。公开手持属违禁物！',
    contraband: true,
    maxStack: 1,
    equippable: true,
    icon: 'cutter',
  },
};

export const ACT1_DOCUMENTS: Record<string, DocumentEntry> = {
  doc_chen_note: {
    id: 'doc_chen_note',
    title: '陈明藏在枕套里的字条',
    category: 'clue',
    location: 'B栋 204 宿舍',
    dateLabel: '今晚 20:40',
    content:
      '林彻：\n风声不对，我听见豹哥说上面要连夜转移“不听话的和技术岗”，明早五点车就进园。我藏的U盘碎片还没拼完，万一我被带走，千万别走204正门——走廊刚换的暗锁。\n\n天花板靠窗那头检修格栅的螺丝松了，踩上铺能钻进储藏间。一楼洗衣房里有物业换洗工服，穿上去能糊弄普通夜班保安，但手里千万别明晃晃拿扳手！\n\n如果我不在床上了，他们肯定把我拖去了负一楼黑屋……活下去。',
  },
  doc_compound_rules: {
    id: 'doc_compound_rules',
    title: '《金隅园区宿舍管理十条红线》',
    category: 'rule',
    location: 'B栋 2F 走廊公告栏',
    dateLabel: '园区物业部印',
    content:
      '【严正告示】\n1. 每晚 21:30 准时熄灯落锁，严禁任何人员在走廊逗留、串寝。\n2. 严禁私藏私人手机、SIM卡、充电线及金属尖锐物，一经查获直接扣除全部业绩并送入地下禁闭室。\n3. 走廊照明空开与弱电监控盒由物业专人负责，擅动配电箱者按“企图外逃”论处。\n4. 鼓励互相监督举报：举报他人藏匿工具或密谋逃跑者，奖励 2000 泰铢并免除当月体罚。\n5. 任何企图翻越围墙者，一切后果自负。',
  },
  doc_family_letter: {
    id: 'doc_family_letter',
    title: '未寄出的家书（被撕毁一角）',
    category: 'letter',
    location: 'B栋 203 宿舍桌底',
    dateLabel: '三个月前',
    content:
      '爸、妈：\n这里的“跨境电商客服”全是假的。一下飞机护照就被收走了，每天要打十四个小时诈骗脚本，完不成任务就要扛水桶蹲马步、挨电棍。\n\n前几天那个想从二楼跳窗的小伙子摔断了腿，被保安拖走后再也没见过。求你们千万别相信任何人打来说我“出车祸要交赎金”的电话，那是组长逼我录的音……如果我还能回去，我一定把这里所有骗人的套路全告诉大家。',
  },
  doc_shift_log: {
    id: 'doc_shift_log',
    title: 'B栋夜班安保交接记录本',
    category: 'clue',
    location: 'B栋 1F 值班台',
    dateLabel: '21:15 值班签名：阿勇',
    content:
      '【21:00 交班备忘】\n- 204室那个姓陈的会计搜出半张纸片，雷队长已经让人架去负一楼水房问话了。\n- 凌晨 05:00 坤爷派的车队进园拉人去南坡老矿区，今晚 B 栋全楼必须看死！\n- 2F 东侧配电箱接触不良老跳闸，如果黑灯了自己去推上，别动不动惊动雷队长。\n- 通往中庭的 1F 铁门临时密码今天刚换：按「今天月日反写」——记住是 【7 4 1 9】（物业老王生日后四位，别贴门上！）。\n- 气象台说半夜一点后有大雷暴雨，岗楼探照灯提前检查防水。',
    codeHint: '7419',
  },
  doc_catpool_memo: {
    id: 'doc_catpool_memo',
    title: 'A栋“猫池”机房夜班排班单',
    category: 'evidence',
    location: 'B栋 1F 洗衣房工作台',
    dateLabel: '内部流转单',
    content:
      '【A栋业务大楼 22:30 夜班要点】\n- 二楼“欧美盘”320 台群控手机机架（猫池）今晚满负荷运行，严禁断电。\n- 三楼弱电井 B-03 号备用光猫偶有跨境信号溢出，已通知明天派技术员剪断外线，今晚暂由豹哥锁门看管。\n- 女翻译苏晴仍在三楼整理新话术本，下班必须搜身。',
  },
  doc_scam_sop: {
    id: 'doc_scam_sop',
    title: '《“欧美盘”情感投资话术 SOP 节选》',
    category: 'evidence',
    location: 'A栋 2F 猫池大厅工位',
    dateLabel: '业务三组内部教材',
    content:
      '【第 1 阶段：养号与人设包装】\n使用机架群控虚拟定位软件伪装海外精英身份，前七天严禁谈钱，仅靠早晚问候与情绪价值建立信任。\n\n【第 2 阶段：小额试水与杀猪收网】\n引导受害人下载园区自建虚假加密货币盘面，前两笔提现全部放行，待大额资金入场后立刻冻结账户并以“缴纳税金/解冻保证金”二次收割。\n\n（注：此文件可直接作为跨境电诈核心犯罪物证！）',
  },
  doc_security_shift_a: {
    id: 'doc_security_shift_a',
    title: 'A栋安保内线分机与巡逻备忘',
    category: 'clue',
    location: 'A栋 1F 安检前台',
    dateLabel: '22:00 物业值班表',
    content:
      '【A栋夜班内线分机】\n- 1F 东侧储物间分机：拨通后会持续振铃，值班保安必须上前接听确认。\n- 2F 猫池大厅西侧工位分机：夜班组长最讨厌电话吵闹，一响必去挂断。\n- 豹哥在三楼办公室习惯每隔几分钟喝一口浓茶提神，谁也不许进门打扰。',
  },
  doc_transfer_list: {
    id: 'doc_transfer_list',
    title: '《明晨 05:00 南坡老矿区人员转卖清点表》',
    category: 'evidence',
    location: 'A栋 3F 豹哥组长室',
    dateLabel: '坤爷亲批 · 绝密',
    content:
      '【转卖移交清单 — 共 6 人，交接价 18 万泰铢/人】\n1. 编号 B204-02 陈明（原财务，涉嫌私藏流水U盘，现押于负一楼禁闭室）\n2. 编号 B204-05 林彻（弱电运维背景，风险极高，优先转入全封闭武装矿区！）\n3. 编号 A301-09 苏晴（翻译岗，近期情绪异常）\n……\n备注：明早 05:00 武装皮卡直抵园区后门装卸区，人货两清。',
  },
  doc_suqing_intel: {
    id: 'doc_suqing_intel',
    title: '苏晴暗记的园区作息与财务楼情报',
    category: 'clue',
    location: '苏晴亲手递交（A栋 3F）',
    dateLabel: '22:45 秘密交接',
    content:
      '林彻，这是我这三个月替总监整理报表时偷偷背下来的：\n1. 陈明确实被关在食堂后面的负一楼水房，厨房帮工阿坤每晚午夜送饭，他欠着赌债但人不算坏，或许能交易。\n2. 行政楼总监室保险柜里锁着所有人的护照和完整洗钱总账，但必须等雷暴雨导致全园跳闸才好下手。\n3. 我先躲进 3F 废弃通风杂物间，绝不乱跑拖累你——等断电信号响起，我在界河老渡口等你！',
  },
  doc_b03_manual: {
    id: 'doc_b03_manual',
    title: 'B-03 弱电信号井外线检修单',
    category: 'clue',
    location: 'A栋 3F 弱电井走廊',
    dateLabel: '运维工单 #089',
    content:
      '【异常外线报告】\nA栋三楼西南角 B-03 弱电竖井内，一条废弃光纤跳线意外耦合了外部河谷基站反射波，靠近机柜顶部时双卡手机可捕捉到 3 格微弱跨境信号。\n请持有黄卡的组长锁死机房，待明日清晨彻底剪除！',
  },
  doc_confinement_log: {
    id: 'doc_confinement_log',
    title: '《负一楼禁闭水房关押与体罚台账》',
    category: 'evidence',
    location: '1F 垃圾装卸值班室',
    dateLabel: '雷队长签批',
    content:
      '【B1 地下黑屋在押人员】\n- 01号间：空置（排水管渗水严重，电闸箱漏电待修）\n- 02号间：编号 A209-14（企图联系大使馆，已转卖）\n- 03号间：编号 B204-02 陈明（私藏财务流水，今晚 23:30 审讯未开口，腿部挫伤，明早 05:00 随车移交南坡矿区）\n\n【注意】下 B1 看守必须佩戴物业安保蓝卡，1F 装卸区通往行政楼与配电房的重门需蓝卡放行。',
  },
  doc_truck_route: {
    id: 'doc_truck_route',
    title: '阿坤手绘的冷链垃圾车凌晨出园时刻表',
    category: 'clue',
    location: '阿坤亲手递交（1F 后厨）',
    dateLabel: '00:15 秘密交易',
    content:
      '兄弟，谢谢你替我拿回降压药和借条……这是我干了一年攒下的秘密：\n1. 每天凌晨 03:00 有一辆白色冷链/垃圾转运车从外围装卸区出园倾倒厨余，司机贪杯只看一眼搬运工制服不掀车厢帆布。\n2. 只要你们在配电房把全园拉黑断电，就能趁乱从装卸区钻进车厢混出高墙！（已解锁第五幕【路线B：冷链货车伪装线】）\n3. 另外这套备用的物业安保蓝制服给你，比维修工服更唬人，但切记手里别拿违禁家伙！',
  },
  doc_launder_ledger_clue: {
    id: 'doc_launder_ledger_clue',
    title: '陈明藏在审讯桌底的财务保险柜密码条',
    category: 'evidence',
    location: 'B1 地下审讯值班室',
    dateLabel: '陈明密记',
    content:
      '【给可能救我出去的人】\n行政楼总监室的保险柜里锁着所有人的护照原件、园区幕后金主银行流水和完整被害人名单。\n保险柜密码是坤爷赌场开业年份加月份：【3 8 0 6】。\n千万别硬碰雷队长——他在主配电房盯着，利用水渍或烟雾绕开他！',
    codeHint: '3806',
  },
  doc_power_blueprint: {
    id: 'doc_power_blueprint',
    title: '《金隅园区主配电室级联跳闸操作规范》',
    category: 'clue',
    location: '1F 主配电房控制柜',
    dateLabel: '强电运维图纸',
    content:
      '【高压供配电架构说明】\n全园围墙脉冲电子围栏与照明由三组开关级联供电：\n1. #1 高压母线隔离开关\n2. #2 柴油备用发电机闭锁阀\n3. #3 主变压器过载总闸\n\n同时拉断三组闸刀将触发全园级联停电，仅剩红色应急灯与岗楼独立蓄电池探照灯，外围电子围栏将失压失效！',
  },
  doc_master_dossier: {
    id: 'doc_master_dossier',
    title: '《金隅园区跨境诈骗与洗钱总账摘要》',
    category: 'evidence',
    location: '行政楼 2F 总监室保险柜',
    dateLabel: '核心铁证',
    content:
      '【已装袋加密带离的核心罪证】\n- 扣押的 47 本受害者护照与身份证复印件（含林彻、陈明、苏晴）\n- 地下钱庄 USDT 虚拟币归集地址与幕后金主“坤爷”实名关联流水\n- 跨境虚假招聘中介分账名单与暴力体罚录像备份\n\n只要把这份铁证安全送上 03:30 界河接应艇，整个金隅园区与背后黑产链条将被彻底连根拔起！',
  },
};

export interface WorldFlags {
  introPlayed: boolean;
  foundMapAndPick: boolean;
  escapedRoom204: boolean;
  eavesdropHeard: boolean;
  hasUniform: boolean;
  hasFlashlight: boolean;
  hasWrench: boolean;
  cameraHijacked: boolean;
  breakerTrippedOnce: boolean;
  knowExitCode: boolean;
  act1Completed: boolean;
  // Act 2 flags
  metSuQing: boolean;
  helpedSuQing: boolean;
  baoGeSpiked: boolean;
  baoGeNeutralized: boolean;
  hasYellowCard: boolean;
  hasPhoneBoard: boolean;
  hasSimBattery: boolean;
  assembledRescuePhone: boolean;
  cameraHijackedAct2: boolean;
  signalSent: boolean;
  act2Completed: boolean;
  // Act 3 flags
  metAhKun: boolean;
  tradedWithAhKun: boolean;
  unlockedTruckRoute: boolean;
  hasBlueCard: boolean;
  metChenMing: boolean;
  rescuedChenMing: boolean;
  hasLedgerUsbPart: boolean;
  cameraHijackedAct3: boolean;
  act3Completed: boolean;
  // Act 4 flags
  alarmDelayed: boolean;
  hasMasterEvidence: boolean;
  powerBlackout: boolean;
  bossLeiDefeated: boolean;
  hasRedCard: boolean;
  hasBoltCutter: boolean;
  cameraHijackedAct4: boolean;
  act4Completed: boolean;
  // Act 5 flags
  perimeterBreached: boolean;
  escapeRouteUsed: 'none' | 'culvert' | 'truck' | 'fire';
  endingAchieved: 'none' | 'true' | 'survivor' | 'sacrifice';
}

export class GameState {
  difficulty: Difficulty = 'realistic';
  act = 1;
  actTitle = '第一幕 · 铁窗之下';
  clockLabel = '21:30';
  liveCountdownActive = false;
  liveCountdownSeconds = 2700; // Only counts down in Act 5 (45 min / tuned live timer)
  weatherPhase: 'muggy' | 'drizzle' | 'rain' | 'storm' = 'drizzle';

  // Player vitals
  health = 100;
  maxHealth = 100;
  stamina = 100;
  maxStamina = 100;
  bleeding = false;
  bleedTimer = 0;

  // Stealth & disguise
  disguise: DisguiseType = 'none';
  holstered = true; // Start empty-handed
  equippedSlot = -1; // -1 = empty hands, 0..4 = quick slots
  flashlightOn = false;
  crouched = false;
  hiding = false;
  hidingSpotId: string | null = null;
  draggingBodyId: string | null = null;
  lightExposure = 0.25;
  noiseLevel = 0;
  disguiseBlownReason: string | null = null;
  alertLevel: AlertLevel = 'relaxed';
  maxSuspicion = 0;

  // Location & exploration
  currentFloor: -1 | 1 | 2 | 3 = 2;
  currentRoom = 'B栋 204 宿舍';
  exploredRooms = new Set<string>(['room204']);
  isIndoors = true;

  // Inventory & narrative
  inventory: InventoryItem[] = [];
  quickSlots: (string | null)[] = [null, null, null, null, null];
  documents = new Set<string>();
  phoneMessages: PhoneMessage[] = [
    {
      id: 'msg_init_0',
      sender: '草稿备忘（离线）',
      time: '入园第21天',
      text: '【零信号】先逃出204反锁宿舍 → 拿到一楼工服与手电 → 突破B栋门禁进入A栋三楼弱电井，借备用光猫发求救坐标！',
      unread: true,
    },
  ];
  signalBars = 0;
  hijackedCameras = new Set<string>();

  flags: WorldFlags = {
    introPlayed: false,
    foundMapAndPick: false,
    escapedRoom204: false,
    eavesdropHeard: false,
    hasUniform: false,
    hasFlashlight: false,
    hasWrench: false,
    cameraHijacked: false,
    breakerTrippedOnce: false,
    knowExitCode: false,
    act1Completed: false,
    metSuQing: false,
    helpedSuQing: false,
    baoGeSpiked: false,
    baoGeNeutralized: false,
    hasYellowCard: false,
    hasPhoneBoard: false,
    hasSimBattery: false,
    assembledRescuePhone: false,
    cameraHijackedAct2: false,
    signalSent: false,
    act2Completed: false,
    metAhKun: false,
    tradedWithAhKun: false,
    unlockedTruckRoute: false,
    hasBlueCard: false,
    metChenMing: false,
    rescuedChenMing: false,
    hasLedgerUsbPart: false,
    cameraHijackedAct3: false,
    act3Completed: false,
    alarmDelayed: false,
    hasMasterEvidence: false,
    powerBlackout: false,
    bossLeiDefeated: false,
    hasRedCard: false,
    hasBoltCutter: false,
    cameraHijackedAct4: false,
    act4Completed: false,
    perimeterBreached: false,
    escapeRouteUsed: 'none',
    endingAchieved: 'none',
  };

  objectives: QuestObjective[] = [];
  lastCheckpointLabel = '尚未存档';
  playTimeSeconds = 0;

  get profile(): DifficultyProfile {
    return DIFFICULTY_PROFILES[this.difficulty];
  }

  resetForNewGame(difficulty: Difficulty): void {
    this.difficulty = difficulty;
    this.act = 1;
    this.actTitle = '第一幕 · 铁窗之下';
    this.clockLabel = '21:30';
    this.liveCountdownActive = false;
    this.liveCountdownSeconds = 2700;
    this.weatherPhase = 'drizzle';

    this.health = 100;
    this.maxHealth = 100;
    this.stamina = 100;
    this.maxStamina = 100;
    this.bleeding = false;
    this.bleedTimer = 0;

    this.disguise = 'none';
    this.holstered = true;
    this.equippedSlot = -1;
    this.flashlightOn = false;
    this.crouched = false;
    this.hiding = false;
    this.hidingSpotId = null;
    this.draggingBodyId = null;
    this.lightExposure = 0.2;
    this.noiseLevel = 0;
    this.disguiseBlownReason = null;
    this.alertLevel = 'relaxed';
    this.maxSuspicion = 0;

    this.currentFloor = 2;
    this.currentRoom = 'B栋 204 宿舍';
    this.exploredRooms = new Set<string>(['room204']);
    this.isIndoors = true;

    this.inventory = [];
    this.quickSlots = [null, null, null, null, null];
    this.documents = new Set<string>();
    this.hijackedCameras = new Set<string>();
    this.signalBars = 0;
    this.phoneMessages = [
      {
        id: 'msg_init_0',
        sender: '个人备忘（无卡旧机）',
        time: '21:30',
        text: '今晚05:00前必须逃离！先把藏在床下的铁丝撬锁针拿上，检查陈明的床铺，找路离开被反锁的204宿舍。',
        unread: true,
      },
    ];

    this.flags = {
      introPlayed: false,
      foundMapAndPick: false,
      escapedRoom204: false,
      eavesdropHeard: false,
      hasUniform: false,
      hasFlashlight: false,
      hasWrench: false,
      cameraHijacked: false,
      breakerTrippedOnce: false,
      knowExitCode: false,
      act1Completed: false,
      metSuQing: false,
      helpedSuQing: false,
      baoGeSpiked: false,
      baoGeNeutralized: false,
      hasYellowCard: false,
      hasPhoneBoard: false,
      hasSimBattery: false,
      assembledRescuePhone: false,
      cameraHijackedAct2: false,
      signalSent: false,
      act2Completed: false,
      metAhKun: false,
      tradedWithAhKun: false,
      unlockedTruckRoute: false,
      hasBlueCard: false,
      metChenMing: false,
      rescuedChenMing: false,
      hasLedgerUsbPart: false,
      cameraHijackedAct3: false,
      act3Completed: false,
      alarmDelayed: false,
      hasMasterEvidence: false,
      powerBlackout: false,
      bossLeiDefeated: false,
      hasRedCard: false,
      hasBoltCutter: false,
      cameraHijackedAct4: false,
      act4Completed: false,
      perimeterBreached: false,
      escapeRouteUsed: 'none',
      endingAchieved: 'none',
    };
    this.lastCheckpointLabel = '尚未存档';
    this.playTimeSeconds = 0;

    this.rebuildAct1Objectives();
  }

  /** Seamless transition from Act 1 into Act 2 preserving player's earned gear, docs & difficulty! */
  transitionToAct2(): void {
    this.act = 2;
    this.actTitle = '第二幕 · 猫池迷宫';
    this.clockLabel = '22:30';
    this.weatherPhase = 'rain';
    this.currentFloor = 1;
    this.currentRoom = 'A栋 1F 打卡安检大厅';
    this.exploredRooms.add('a_lobby1f');
    this.isIndoors = true;
    this.hiding = false;
    this.hidingSpotId = null;
    this.draggingBodyId = null;
    this.alertLevel = 'relaxed';
    this.maxSuspicion = 0;
    this.signalBars = 0;
    this.flags.act1Completed = true;

    // Ensure baseline tools exist if player speedran Act 1
    if (!this.hasItem('wire_pick')) this.addItem('wire_pick', 1);
    if (!this.hasItem('flashlight')) this.addItem('flashlight', 1);

    this.addPhoneMessage(
      '第二幕行动简报',
      '22:30',
      '已潜入 A 栋业务大楼！目标：上 3F 找女翻译苏晴拿旧机主板 → 智取豹哥办公室黄卡与电池/SIM卡 → 进入 B-03 弱电信号井发出精准求救坐标！',
    );
    this.rebuildAct2Objectives();
  }

  /** Direct launch into Act 2 from Main Menu chapter select */
  resetForAct2Direct(difficulty: Difficulty): void {
    this.resetForNewGame(difficulty);
    this.flags.introPlayed = true;
    this.flags.foundMapAndPick = true;
    this.flags.escapedRoom204 = true;
    this.flags.eavesdropHeard = true;
    this.flags.hasUniform = true;
    this.flags.hasFlashlight = true;
    this.flags.hasWrench = true;
    this.flags.act1Completed = true;
    this.disguise = 'worker';
    this.addItem('wire_pick', 1);
    this.addItem('flashlight', 1);
    this.addItem('wrench', 1);
    this.addItem('bandage', 1);
    this.addItem('glass_bottle', 1);
    this.addDocument('doc_chen_note');
    this.addDocument('doc_catpool_memo');
    this.transitionToAct2();
  }

  rebuildObjectives(): void {
    if (this.act === 5) this.rebuildAct5Objectives();
    else if (this.act === 4) this.rebuildAct4Objectives();
    else if (this.act === 3) this.rebuildAct3Objectives();
    else if (this.act === 2) this.rebuildAct2Objectives();
    else this.rebuildAct1Objectives();
  }

  transitionToAct4(): void {
    this.act = 4;
    this.actTitle = '第四幕 · 断电风暴';
    this.clockLabel = '01:30';
    this.liveCountdownActive = false;
    this.weatherPhase = 'storm';
    this.currentFloor = 1;
    this.currentRoom = '行政区暴雨中庭通道';
    this.exploredRooms.add('d_yard');
    this.isIndoors = false;
    this.hiding = false;
    this.hidingSpotId = null;
    this.draggingBodyId = null;
    this.alertLevel = 'relaxed';
    this.maxSuspicion = 0;
    this.flags.act3Completed = true;

    if (!this.hasItem('wire_pick')) this.addItem('wire_pick', 1);
    if (!this.hasItem('flashlight')) this.addItem('flashlight', 1);

    this.addPhoneMessage(
      '第四幕行动简报',
      '01:30',
      '强雷暴雨爆发！目标：① 潜上行政楼 2F 总监室打开保险柜（密码 3806）夺回护照与总账本（真结局必备）；② 突入南侧主配电房拉断三组过载闸刀令全园停电；③ 智取雷队长夺取【高管红卡】与【绝缘断线钳】！',
    );
    this.rebuildAct4Objectives();
  }

  resetForAct4Direct(difficulty: Difficulty): void {
    this.resetForAct3Direct(difficulty);
    this.disguise = 'guard';
    this.flags.tradedWithAhKun = true;
    this.flags.unlockedTruckRoute = true;
    this.flags.hasBlueCard = true;
    this.flags.metChenMing = true;
    this.flags.rescuedChenMing = true;
    this.flags.hasLedgerUsbPart = true;
    this.flags.act3Completed = true;
    this.addItem('blue_card', 1);
    this.addItem('ledger_usb_part', 1);
    this.addItem('stun_baton', 3);
    this.addItem('fire_extinguisher', 2);
    this.addDocument('doc_truck_route');
    this.addDocument('doc_launder_ledger_clue');
    this.transitionToAct4();
  }

  rebuildAct4Objectives(): void {
    this.objectives = [
      {
        id: 'obj_a4_safe',
        title: '【真结局关键】潜入行政楼 2F 总监室夺回护照与总账本',
        detail: '输入陈明提供的保险柜密码【3806】（或弱电短接），拿回全员护照与核心洗钱铁证！',
        completed: this.flags.hasMasterEvidence,
        optional: true,
        targetPos: [-9.0, 3.8, -8.5],
      },
      {
        id: 'obj_a4_blackout',
        title: '在南侧主配电房拉断三组高压闸刀制造全园停电',
        detail: '依次拉断 #1 高压母线、#2 柴油备机锁止、#3 主变过载总闸，令外围电子围栏失压！',
        completed: this.flags.powerBlackout,
        targetPos: [0, 0, 8.5],
      },
      {
        id: 'obj_a4_redcard',
        title: '周旋雷队长：夺取【高管红卡】与【重型绝缘断线钳】',
        detail: '利用配电房暴雨积水电陷阱、干粉烟幕或精准招架制伏雷队长（或调离后潜取备品）。',
        completed: this.flags.hasRedCard,
        targetPos: [6, 0, 8.5],
      },
      {
        id: 'obj_a4_exit',
        title: '全园停电后刷红卡冲出西侧外围防暴门（进入第五幕）',
        detail: '全园陷入红光应急状态，立即突入外围高墙隔离带与雨夜香蕉林！',
        completed: this.flags.act4Completed,
        targetPos: [-17.5, 0, 0],
      },
    ];
  }

  transitionToAct5(): void {
    this.act = 5;
    this.actTitle = '第五幕 · 界河突围';
    this.clockLabel = '02:45';
    // STRICT v2.0 CALIBRATION: Real-time escape countdown ONLY active in Act 5!
    this.liveCountdownActive = true;
    this.liveCountdownSeconds = 300; // 5:00 real-time high-stakes breakout clock!
    this.weatherPhase = 'storm';
    this.currentFloor = 1;
    this.currentRoom = '外围高墙隔离带';
    this.exploredRooms.add('e_perimeter');
    this.isIndoors = false;
    this.hiding = false;
    this.hidingSpotId = null;
    this.draggingBodyId = null;
    this.alertLevel = 'searching';
    this.maxSuspicion = 40;
    this.flags.act4Completed = true;

    if (!this.hasItem('flashlight')) this.addItem('flashlight', 1);
    if (!this.hasItem('bolt_cutter')) this.addItem('bolt_cutter', 1);

    this.addPhoneMessage(
      '边境接应 · 老周（紧急倒计时！）',
      '02:45',
      '全园已黑灯！我艇已抵界河废弃木栈渡口，最多只能停留 5 分钟！三条破墙路线任选其一（西侧断线钳排污暗渠 / 东侧阿坤冷链货车 / 仓库火警混乱冲门），避开香蕉林武装皮卡车灯，到码头立刻打三短三长手电信号！',
    );
    this.rebuildAct5Objectives();
  }

  resetForAct5Direct(difficulty: Difficulty): void {
    this.resetForAct4Direct(difficulty);
    this.flags.hasMasterEvidence = true;
    this.flags.powerBlackout = true;
    this.flags.bossLeiDefeated = true;
    this.flags.hasRedCard = true;
    this.flags.hasBoltCutter = true;
    this.flags.act4Completed = true;
    this.addItem('master_evidence', 1);
    this.addItem('red_card', 1);
    this.addItem('bolt_cutter', 1);
    this.addDocument('doc_master_dossier');
    this.transitionToAct5();
  }

  rebuildAct5Objectives(): void {
    this.objectives = [
      {
        id: 'obj_a5_breach',
        title: '选择三条路线之一突破 3.5m 电子高墙防线',
        detail: '路线A(西): 断线钳剪网钻排污暗渠 · 路线B(东): 混入阿坤冷链货车 · 路线C(东): 点燃仓库废料触发火警强冲！',
        completed: this.flags.perimeterBreached,
        targetPos: [0, 0, -6],
      },
      {
        id: 'obj_a5_pier',
        title: '穿越暴雨香蕉林躲避武装皮卡，冲抵界河渡口发出求救光！',
        detail: '利用土坡与棕榈树躲开武装皮卡大灯光锥，在倒计时归零前抵达北侧界河木栈道登艇撤离！',
        completed: this.flags.endingAchieved !== 'none',
        targetPos: [0, 0, -52],
      },
    ];
  }

  transitionToAct3(): void {
    this.act = 3;
    this.actTitle = '第三幕 · 黑屋深处';
    this.clockLabel = '00:00';
    this.weatherPhase = 'rain';
    this.currentFloor = 1;
    this.currentRoom = '1F 午夜后勤大食堂';
    this.exploredRooms.add('c_canteen1f');
    this.isIndoors = true;
    this.hiding = false;
    this.hidingSpotId = null;
    this.draggingBodyId = null;
    this.alertLevel = 'relaxed';
    this.maxSuspicion = 0;
    this.flags.act2Completed = true;

    if (!this.hasItem('wire_pick')) this.addItem('wire_pick', 1);
    if (!this.hasItem('flashlight')) this.addItem('flashlight', 1);

    this.addPhoneMessage(
      '第三幕行动简报',
      '00:00',
      '午夜降临，中雨渐密。目标：在后厨与帮工阿坤交易（换取安保蓝制服/地牢钥匙/货车路线）→ 潜入 B1 地下禁闭室夺取【物业安保蓝卡】并抉择是否营救陈明 → 突破装卸区铁门前往行政楼配电房！',
    );
    this.rebuildAct3Objectives();
  }

  resetForAct3Direct(difficulty: Difficulty): void {
    this.resetForAct2Direct(difficulty);
    this.flags.metSuQing = true;
    this.flags.helpedSuQing = true;
    this.flags.hasYellowCard = true;
    this.flags.signalSent = true;
    this.flags.act2Completed = true;
    this.addItem('yellow_card', 1);
    this.addItem('pepper_spray', 3);
    this.addDocument('doc_suqing_intel');
    this.transitionToAct3();
  }

  rebuildAct3Objectives(): void {
    this.objectives = [
      {
        id: 'obj_a3_ahkun',
        title: '【支线交易】在 1F 后厨寻找帮工阿坤',
        detail: '从 1F 装卸值班室替阿坤夺回被扣降压药与债条，换取高级保安制服、地牢钥匙与货车路线！',
        completed: this.flags.tradedWithAhKun,
        optional: true,
        targetPos: [4.5, 0, -6.5],
      },
      {
        id: 'obj_a3_bluecard',
        title: '潜入 B1 地下禁闭室夺取【物业安保蓝卡】',
        detail: '沿东侧混凝土楼梯下至负一楼潮湿水牢，在审讯值班室夺取通往行政楼与配电房的安保蓝卡。',
        completed: this.flags.hasBlueCard,
        targetPos: [5.0, -3.8, 6.2],
      },
      {
        id: 'obj_a3_chenming',
        title: '【关键抉择】前往 B1 03 号黑屋营救陈明',
        detail: '打开 03 号禁闭铁门找到同屋难友陈明，决定营救并拿回洗钱账本加密 U 盘（影响真结局！）。',
        completed: this.flags.metChenMing,
        optional: true,
        targetPos: [-12.5, -3.8, -6.2],
      },
      {
        id: 'obj_a3_exit',
        title: '刷蓝卡突破 1F 装卸区重门前往配电房（第四幕）',
        detail: '拿到物业安保蓝卡后返回 1F 东南侧重型铁门，准备在雷暴雨中制造全园断电！',
        completed: this.flags.act3Completed,
        targetPos: [13.5, 0, 6.0],
      },
    ];
  }

  rebuildAct2Objectives(): void {
    this.objectives = [
      {
        id: 'obj_a2_suqing',
        title: '潜上 A栋 3F 与女翻译苏晴接头',
        detail: '穿越 2F 数百台“猫池”手机墙大厅，在 3F 西北角工位找到苏晴取回旧双卡手机主板。',
        completed: this.flags.hasPhoneBoard,
        targetPos: [-11, 7.6, -6],
      },
      {
        id: 'obj_a2_baoge',
        title: '智取豹哥组长室：黄卡与电池/SIM卡',
        detail: '可在 2F 茶水间拿安眠滴剂暗下豹哥茶杯，或调虎离山潜入 3F 组长室夺取黄卡与 SIM/电池。',
        completed: this.flags.hasYellowCard && this.flags.hasSimBattery,
        targetPos: [0, 7.6, -6],
      },
      {
        id: 'obj_a2_hack_cctv',
        title: '【弱电可选】劫持 A栋 3F 监控接线盒',
        detail: '短接 3F 弱电箱可冻结 A栋三路监控 15 秒，并在旧手机实时预览猫池大厅与组长室走廊。',
        completed: this.flags.cameraHijackedAct2,
        optional: true,
        targetPos: [9.5, 7.6, 5.5],
      },
      {
        id: 'obj_a2_signal',
        title: '进入 3F B-03 弱电信号井发出求救坐标',
        detail: '在背包 [B] 拼装求救加密手机（或靠近光猫自动拼装），用黄卡开门桥接跨境基站信号！',
        completed: this.flags.signalSent,
        targetPos: [-11, 7.6, 6],
      },
      {
        id: 'obj_a2_exit',
        title: '沿 3F 货梯检修通道撤往地下禁闭区（第三幕）',
        detail: '信号暴露惊动安保！立刻从 3F 东南侧后勤货梯门撤离，准备午夜营救陈明。',
        completed: this.flags.act2Completed,
        targetPos: [13.5, 7.6, 6.2],
      },
    ];
  }

  rebuildAct1Objectives(): void {
    this.objectives = [
      {
        id: 'obj_prep_204',
        title: '取回藏匿工具与线索',
        detail: '在 204 宿舍床下取回自制铁丝针，并检查陈明凌乱的床铺。',
        completed: this.flags.foundMapAndPick,
        targetPos: [-11.5, 4.9, -4.2],
      },
      {
        id: 'obj_escape_204',
        title: '逃出反锁的 204 宿舍',
        detail: '撬开 204 门锁，或踩踏物架钻入顶部通风检修道潜入储藏室。',
        completed: this.flags.escapedRoom204,
        targetPos: [-6.6, 5.2, -5.8],
      },
      {
        id: 'obj_laundry_gear',
        title: '潜入 1F 洗衣房获取伪装与装备',
        detail: '避开二楼监控与巡逻保安下楼，拿到物业工服、强光手电与活动扳手。',
        completed: this.flags.hasUniform && this.flags.hasFlashlight,
        targetPos: [8.8, 1.2, -5.2],
      },
      {
        id: 'obj_hack_cctv',
        title: '【弱电可选】劫持 B 栋监控弱电盒',
        detail: '在 2F 走廊弱电盒短接线路，冻结摄像头 15 秒并在旧手机接入 256×144 监控分屏。',
        completed: this.flags.cameraHijacked,
        optional: true,
        targetPos: [2.2, 5.3, -1.6],
      },
      {
        id: 'obj_exit_bldg',
        title: '突破 B 栋中庭铁门前往 A 栋',
        detail: '在值班台获取门禁密码（或直接用弱电短接破门），潜出 B 栋宿舍楼。',
        completed: this.flags.act1Completed,
        targetPos: [14.5, 1.4, 0],
      },
    ];
  }

  getActiveObjective(): QuestObjective | undefined {
    return this.objectives.find((o) => !o.completed && !o.optional) ?? this.objectives.find((o) => !o.completed);
  }

  addItem(templateId: string, qty = 1): boolean {
    const tpl = ITEM_TEMPLATES[templateId];
    if (!tpl) return false;
    const existing = this.inventory.find((i) => i.id === templateId);
    if (existing) {
      existing.quantity = Math.min(existing.maxStack, existing.quantity + qty);
    } else {
      const item: InventoryItem = { ...tpl, quantity: Math.min(tpl.maxStack, qty) };
      this.inventory.push(item);
      if (item.equippable) {
        const emptySlot = this.quickSlots.findIndex((s) => s === null);
        if (emptySlot !== -1) {
          this.quickSlots[emptySlot] = item.id;
        }
      }
    }
    return true;
  }

  consumeItem(templateId: string, qty = 1): boolean {
    const idx = this.inventory.findIndex((i) => i.id === templateId);
    if (idx === -1) return false;
    const item = this.inventory[idx];
    if (item.quantity < qty) return false;
    item.quantity -= qty;
    if (item.quantity <= 0) {
      this.inventory.splice(idx, 1);
      for (let i = 0; i < this.quickSlots.length; i++) {
        if (this.quickSlots[i] === templateId) {
          this.quickSlots[i] = null;
          if (this.equippedSlot === i) {
            this.equippedSlot = -1;
            this.holstered = true;
          }
        }
      }
    }
    return true;
  }

  hasItem(templateId: string): boolean {
    return this.inventory.some((i) => i.id === templateId && i.quantity > 0);
  }

  getEquippedItem(): InventoryItem | null {
    if (this.holstered || this.equippedSlot < 0) return null;
    const id = this.quickSlots[this.equippedSlot];
    if (!id) return null;
    return this.inventory.find((i) => i.id === id) ?? null;
  }

  canCraftBandage(): boolean {
    return this.hasItem('cloth_scrap') && this.hasItem('alcohol_bottle');
  }

  craftBandage(): boolean {
    if (!this.canCraftBandage()) return false;
    this.consumeItem('cloth_scrap', 1);
    this.consumeItem('alcohol_bottle', 1);
    this.addItem('bandage', 1);
    eventBus.emit('audio:sfx', { id: 'craft' });
    eventBus.emit('ui:toast', { text: '已合成：消毒止血绷带 ×1', kind: 'success' });
    return true;
  }

  canCraftPepperSpray(): boolean {
    return this.hasItem('chili_powder') && this.hasItem('spray_bottle');
  }

  craftPepperSpray(): boolean {
    if (!this.canCraftPepperSpray()) return false;
    this.consumeItem('chili_powder', 1);
    this.consumeItem('spray_bottle', 1);
    this.addItem('pepper_spray', 3);
    eventBus.emit('audio:sfx', { id: 'craft' });
    eventBus.emit('ui:toast', { text: '已合成：自制辣椒水喷雾 ×3（左键扇形致盲 5.5 秒！）', kind: 'success' });
    return true;
  }

  canAssembleRescuePhone(): boolean {
    return !this.flags.assembledRescuePhone && this.hasItem('phone_board') && this.hasItem('sim_battery');
  }

  assembleRescuePhone(): boolean {
    if (!this.canAssembleRescuePhone()) return false;
    this.consumeItem('phone_board', 1);
    this.consumeItem('sim_battery', 1);
    this.addItem('rescue_phone', 1);
    this.flags.assembledRescuePhone = true;
    this.rebuildObjectives();
    eventBus.emit('audio:sfx', { id: 'keypad_success' });
    eventBus.emit('ui:toast', { text: '已拼装：改装求救加密手机！速往 3F B-03 弱电井发坐标', kind: 'success' });
    return true;
  }

  addDocument(docId: string): boolean {
    if (this.documents.has(docId)) return false;
    this.documents.add(docId);
    if (docId === 'doc_shift_log') {
      this.flags.knowExitCode = true;
      this.addPhoneMessage('线索自动记录', '21:48', '从1F值班日志破译 B 栋中庭铁门密码：【7419】。');
    }
    return true;
  }

  addPhoneMessage(sender: string, time: string, text: string): void {
    this.phoneMessages.unshift({
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      sender,
      time,
      text,
      unread: true,
    });
  }

  computeDisguiseBlownReason(): string | null {
    const equipped = this.getEquippedItem();
    if (this.bleeding) {
      return '显露血迹';
    }
    if (equipped && equipped.contraband) {
      return `手持违禁物(${equipped.shortName})`;
    }
    return null;
  }

  /** Effective disguise factor: 0 = no disguise/blown, 0.55 = worker uniform, 0.78 = guard */
  getDisguiseEffectiveness(): number {
    this.disguiseBlownReason = this.computeDisguiseBlownReason();
    if (this.disguise === 'none' || this.disguiseBlownReason) {
      return 0;
    }
    return this.disguise === 'guard' ? 0.78 : 0.52;
  }
}

export const gameState = new GameState();
