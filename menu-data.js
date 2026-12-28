/**
 * BBQ 烤師傅燒烤丼飯專門店 (永吉店) 菜單資料
 * 依據現場紅筆最新售價整理；下方串燒雙價項目以左側價格為主
 */
window.SHOP_INFO = {
  name: 'BBQ 烤師傅燒烤丼飯專門店',
  branch: '永吉店',
  phones: ['2746-6632', '2765-1493'],
  largeSurcharge: 10,
  quickNotes: ['飯少', '飯多醬', '醬少', '不要蔥', '不要辣', '小辣', '辣分開']
};

window.MENU_CATEGORIES = [
  {
    id: 'donburi',
    name: '燒烤丼飯',
    subtitle: '可選中碗或大碗（大碗加 10 元）',
    hasSizes: true,
    items: [
      { id: 'd01', name: '招牌烤肉飯', lidCode: '', price: 119, priceNote: '109→119' },
      { id: 'd02', name: '黃金蝦卷飯', lidCode: '虾', price: 119, priceNote: '109→119' },
      { id: 'd03', name: '菇菇菜飯', lidCode: '', price: 129, priceNote: '119→129' },
      { id: 'd04', name: '香嫩烤豬排飯', lidCode: '✓', price: 119 },
      { id: 'd05', name: '蘑菇烤豬排飯', lidCode: '✓圈', price: 129 },
      { id: 'd06', name: '狠辣烤豬排飯', lidCode: 'SV', price: 129 },
      { id: 'd07', name: '照燒烤G排飯', lidCode: 'G', price: 149, priceNote: '139→149' },
      { id: 'd08', name: '泰式烤G排飯', lidCode: 'TG', price: 159, priceNote: '149→159' },
      { id: 'd09', name: '狠辣烤G排飯', lidCode: 'SG', price: 159, priceNote: '149→159' },
      { id: 'd10', name: '和風烤几腿飯', lidCode: '几', price: 159, priceNote: '149→159' },
      { id: 'd11', name: '蘑菇烤几腿飯', lidCode: '几圈', price: 169, priceNote: '159→169' },
      { id: 'd12', name: '泰式烤几腿飯', lidCode: 'T几', price: 169, priceNote: '159→169' },
      { id: 'd13', name: '狠辣烤几腿飯', lidCode: 'S几', price: 169, priceNote: '159→169' },
      { id: 'd14', name: '蒲燒烤鯛魚排飯', lidCode: 'F', price: 139 },
      { id: 'd15', name: '蒜香烤鹹豬肉飯', lidCode: 'T', price: 139 },
      { id: 'd16', name: '香烤骰子牛飯', lidCode: '牛', price: 179 },
      { id: 'd17', name: '狠辣骰子牛飯', lidCode: 'S牛', price: 189 }
    ]
  },
  {
    id: 'alacarte',
    name: '單點',
    subtitle: '主菜與配餐單點（已依紅筆標示更新價格）',
    hasSizes: false,
    items: [
      { id: 'a01', name: '米飯', price: 15 },
      { id: 'a02', name: '美味魯蛋', price: 20 },
      { id: 'a03', name: '黃金溫泉蛋', price: 35 },
      { id: 'a04', name: '烤黃金蝦卷', price: 80, priceNote: '75→80' },
      { id: 'a05', name: '烤士林大香腸', price: 95, priceNote: '90→95' },
      { id: 'a06', name: '香嫩烤豬排', price: 80, priceNote: '75→80' },
      { id: 'a07', name: '蘑菇烤豬排', price: 85, priceNote: '80→85' },
      { id: 'a08', name: '狠辣烤豬排', price: 85, priceNote: '80→85' },
      { id: 'a09', name: '照燒烤G排', price: 100, priceNote: '95→100' },
      { id: 'a10', name: '泰式烤G排', price: 105, priceNote: '95→105' },
      { id: 'a11', name: '狠辣烤G排', price: 105, priceNote: '95→105' },
      { id: 'a12', name: '和風烤几腿', price: 105, priceNote: '100→105' },
      { id: 'a13', name: '蘑菇烤几腿', price: 110, priceNote: '100→110' },
      { id: 'a14', name: '泰式烤几腿', price: 110, priceNote: '100→110' },
      { id: 'a15', name: '狠辣烤几腿', price: 110, priceNote: '100→110' },
      { id: 'a16', name: '蒲燒烤鯛魚排', price: 95 },
      { id: 'a17', name: '蒜香烤鹹豬肉', price: 95 },
      { id: 'a18', name: '香烤骰子牛', price: 130 },
      { id: 'a19', name: '狠辣骰子牛', price: 140 }
    ]
  },
  {
    id: 'soup',
    name: '湯類',
    subtitle: '單點熱湯',
    hasSizes: false,
    items: [
      { id: 's01', name: '日式海帶芽湯', price: 20, priceNote: '15→20' }
    ]
  },
  {
    id: 'spicy_skewers',
    name: '烤麻辣',
    subtitle: '麻辣風味串燒（雙價項目依左側價格計）',
    hasSizes: false,
    items: [
      { id: 'm01', name: '麻辣甜不辣串', price: 45 },
      { id: 'm02', name: '麻辣豆干串', price: 50 },
      { id: 'm03', name: '麻辣豆皮串', price: 55 },
      { id: 'm04', name: '麻辣米血糕串', price: 55 },
      { id: 'm05', name: '麻辣花枝丸串', price: 60 },
      { id: 'm06', name: '麻辣尾椎串', price: 65 },
      { id: 'm07', name: '麻辣牛肉串', price: 75 },
      { id: 'm08', name: '麻辣青椒串', price: 60 },
      { id: 'm09', name: '麻辣香菇串', price: 60 }
    ]
  },
  {
    id: 'sauce_skewers',
    name: '串燒烤物',
    subtitle: '招牌醬烤串燒（雙價項目依左側價格計）',
    hasSizes: false,
    items: [
      { id: 'k01', name: '醬烤甜不辣串', price: 35 },
      { id: 'k02', name: '醬烤豆干串', price: 40 },
      { id: 'k03', name: '醬烤豆皮串', price: 45 },
      { id: 'k04', name: '醬烤米血糕串', price: 45 },
      { id: 'k05', name: '醬烤花枝丸串', price: 50 },
      { id: 'k06', name: '醬烤尾椎串', price: 55 },
      { id: 'k07', name: '醬烤牛肉串', price: 65 },
      { id: 'k08', name: '醬烤青椒串', price: 50 },
      { id: 'k09', name: '醬烤香菇串', price: 50 }
    ]
  }
];
