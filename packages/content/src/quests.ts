import { parseQuests, parseKeepsakes, type QuestPlace } from '@phuot/shared';

// Giữ nguyên bộ ba định danh để việc đối chiếu nơi chốn không phụ thuộc tên hiển thị.
const stop = (segmentId: string, id: string): QuestPlace => ({ kind: 'stop', segmentId, id });
const poi = (segmentId: string, id: string): QuestPlace => ({ kind: 'poi', segmentId, id });

export const quests = parseQuests([
  {
    id: 'thu-len-cao-nguyen',
    giver: stop('ha-giang', 'tp-ha-giang'),
    steps: [
      {
        id: 'giao-thu',
        type: 'deliver',
        to: stop('ha-giang', 'cong-troi-quan-ba'),
        cargo: [
          {
            id: 'tui-thu',
            size: 'small',
            volumeL: 4,
            weightKg: 2,
          },
        ],
      },
    ],
    rewardVnd: 60000,
    keepsakeIds: ['sticker-km-0'],
  },
  {
    id: 'mat-ong-dau-mua',
    giver: stop('ha-giang', 'doc-bac-sum'),
    steps: [
      {
        id: 'giao-hu',
        type: 'deliver',
        to: poi('ha-giang', 'food-node-4752606622'),
        cargo: [
          {
            id: 'hu-mat-ong',
            size: 'small',
            volumeL: 2,
            weightKg: 2.5,
          },
        ],
      },
      {
        id: 'giao-thung',
        type: 'deliver',
        to: stop('ha-giang', 'yen-minh'),
        cargo: [
          {
            id: 'thung-mat-ong',
            size: 'bulky',
            slots: 1,
            weightKg: 10,
          },
        ],
      },
    ],
    rewardVnd: 110000,
    keepsakeIds: [],
  },
  {
    id: 'nui-doi-cho-ba',
    giver: stop('ha-giang', 'cong-troi-quan-ba'),
    steps: [
      {
        id: 'chup-nui-doi',
        type: 'photo',
        at: stop('ha-giang', 'cong-troi-quan-ba'),
      },
    ],
    rewardVnd: 50000,
    keepsakeIds: ['moc-khoa-qua-con'],
  },
  {
    id: 'cuon-vo-cho-lop-hoc',
    giver: stop('ha-giang', 'yen-minh'),
    steps: [
      {
        id: 'giao-vo',
        type: 'deliver',
        to: stop('lung-cu-cot-co', 'cot-co-lung-cu'),
        cargo: [
          {
            id: 'chong-sach-vo',
            size: 'bulky',
            slots: 2,
            weightKg: 18,
          },
          {
            id: 'hop-but-mau',
            size: 'small',
            volumeL: 2,
            weightKg: 1,
          },
        ],
      },
    ],
    rewardVnd: 160000,
    keepsakeIds: ['vong-tay-chi-mau'],
  },
  {
    id: 'chin-khuc-cua',
    giver: stop('ha-giang', 'yen-minh'),
    steps: [
      {
        id: 'chup-doc',
        type: 'photo',
        at: stop('ha-giang', 'doc-tham-ma'),
        window: {
          fromMin: 300,
          toMin: 480,
        },
      },
    ],
    rewardVnd: 80000,
    keepsakeIds: [],
  },
  {
    id: 'soi-lanh-det-do',
    giver: stop('ha-giang', 'dinh-thu-ho-vuong'),
    steps: [
      {
        id: 'giao-lanh',
        type: 'deliver',
        to: stop('ha-giang', 'pho-co-dong-van'),
        cargo: [
          {
            id: 'cuon-soi-lanh',
            size: 'small',
            volumeL: 6,
            weightKg: 2,
          },
        ],
      },
    ],
    rewardVnd: 80000,
    keepsakeIds: ['khan-tho-cam'],
  },
  {
    id: 'bat-chao-dem-pho-co',
    giver: stop('ha-giang', 'pho-co-dong-van'),
    steps: [
      {
        id: 'an-chao',
        type: 'do',
        at: poi('ha-giang', 'food-way-854829787'),
        action: 'eat',
        mealId: 'chao-au-tau',
        window: {
          fromMin: 1080,
          toMin: 1380,
        },
      },
    ],
    rewardVnd: 70000,
    keepsakeIds: [],
  },
  {
    id: 'la-co-tren-dinh',
    giver: stop('lung-cu-cot-co', 'cot-co-lung-cu'),
    steps: [
      {
        id: 'chup-cot-co',
        type: 'photo',
        at: stop('lung-cu-cot-co', 'cot-co-lung-cu'),
        poseId: 'dang-tay',
      },
    ],
    rewardVnd: 60000,
    keepsakeIds: ['sticker-cot-co'],
  },
  {
    id: 'loi-nhan-ben-song',
    giver: stop('ha-giang', 'pho-co-dong-van'),
    steps: [
      {
        id: 'nhan-tin',
        type: 'visit',
        at: stop('ha-giang', 'ma-pi-leng'),
      },
      {
        id: 'di-thuyen',
        type: 'do',
        at: stop('ha-giang', 'ma-pi-leng'),
        action: 'boat',
      },
    ],
    rewardVnd: 180000,
    keepsakeIds: [],
  },
  {
    id: 'hoang-hon-ma-pi-leng',
    giver: stop('ha-giang', 'ma-pi-leng'),
    steps: [
      {
        id: 'chup-hoang-hon',
        type: 'photo',
        at: stop('ha-giang', 'ma-pi-leng'),
        window: {
          fromMin: 1020,
          toMin: 1080,
        },
      },
    ],
    rewardVnd: 90000,
    keepsakeIds: ['khung-hoang-hon'],
  },
  {
    id: 'nguoi-trong-tam-anh-cu',
    giver: stop('ha-giang', 'yen-minh'),
    steps: [
      {
        id: 'hoi-dong-van',
        type: 'visit',
        at: stop('ha-giang', 'pho-co-dong-van'),
      },
      {
        id: 'hoi-meo-vac',
        type: 'visit',
        at: stop('ha-giang', 'meo-vac'),
      },
      {
        id: 'hoi-quan',
        type: 'visit',
        at: poi('vong-du-gia', 'food-node-13339449018'),
      },
      {
        id: 'gap-co-giao',
        type: 'visit',
        at: stop('vong-du-gia', 'du-gia'),
      },
    ],
    rewardVnd: 200000,
    keepsakeIds: ['khung-anh-cu', 'non-la'],
  },
  {
    id: 'hat-giong-tam-giac-mach',
    giver: stop('ha-giang', 'meo-vac'),
    seasonIds: ['tam-giac-mach'],
    steps: [
      {
        id: 'giao-tui',
        type: 'deliver',
        to: poi('vong-du-gia', 'food-node-14213859001'),
        cargo: [
          {
            id: 'tui-hat-giong',
            size: 'small',
            volumeL: 2,
            weightKg: 1.5,
          },
        ],
      },
      {
        id: 'giao-bao',
        type: 'deliver',
        to: stop('vong-du-gia', 'du-gia'),
        cargo: [
          {
            id: 'bao-hat-giong',
            size: 'bulky',
            slots: 1,
            weightKg: 15,
          },
        ],
      },
    ],
    rewardVnd: 150000,
    keepsakeIds: ['hoa-cai-mu'],
  },
]);

export const keepsakes = parseKeepsakes([
  {
    id: 'sticker-km-0',
    kind: 'bike-sticker',
  },
  {
    id: 'moc-khoa-qua-con',
    kind: 'bag-charm',
  },
  {
    id: 'vong-tay-chi-mau',
    kind: 'wrist',
  },
  {
    id: 'khan-tho-cam',
    kind: 'neck',
  },
  {
    id: 'sticker-cot-co',
    kind: 'bike-sticker',
  },
  {
    id: 'khung-hoang-hon',
    kind: 'photo-frame',
  },
  {
    id: 'khung-anh-cu',
    kind: 'photo-frame',
  },
  {
    id: 'non-la',
    kind: 'head',
  },
  {
    id: 'hoa-cai-mu',
    kind: 'head',
  },
]);
