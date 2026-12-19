// Smoke-checks the CustomerView layout by server-rendering it once and comparing
// where things land in the HTML: drinks after food, the history button under the
// 3-step guide and above the dishes, exactly one of it.
//   npm run check:customer-view      (from frontend/)
import React from 'react';
import { renderToString } from 'react-dom/server';
import CustomerView from '../src/components/CustomerView.jsx';

const menu = [
  { id: 'f1', name: 'ข้าวผัด', category: 'ตามสั่ง', theme: 'both', price: 60, available: true },
  { id: 'f2', name: 'ต้มยำ',  category: 'ต้ม',     theme: 'both', price: 90, available: true },
  { id: 'd1', name: 'ชาเย็น',  category: 'ชา',      theme: 'both', price: 35, available: true, group: 'drink' },
  { id: 'd2', name: 'กาแฟ',   category: 'กาแฟ',    theme: 'both', price: 45, available: true, group: 'drink' },
];
const html = renderToString(React.createElement(CustomerView, {
  theme: 'day', lang: 'th', tableNo: 5, menu, orders: [], setOrders() {},
  stock: {}, cart: [], setCart() {}, addons: {}, choices: {}, addonPresets: [], showToast() {},
}));

const at = (s) => html.indexOf(s);
// A dish name as rendered text (">ข้าวผัด<"), so the search box's placeholder
// "เช่น ข้าวผัดกะเพรา" doesn't count as the dish.
const dish = (name) => html.indexOf(`>${name}<`);
const rows = [
  ['food anchor id',      at('id="menu-group-food"')],
  ['drink anchor id',     at('id="menu-group-drink"')],
  ['ข้าวผัด (food)',       dish('ข้าวผัด')],
  ['ต้มยำ (food)',         dish('ต้มยำ')],
  ['ชาเย็น (drink)',       dish('ชาเย็น')],
  ['กาแฟ (drink)',         dish('กาแฟ')],
  ['ประวัติการสั่ง button', at('ตรวจสอบประวัติการสั่งของโต๊ะนี้')],
  ['3-step guide',        at('สั่งอาหารง่ายๆ ใน 3 ขั้นตอน')],
  ['off-menu notice',     at('หากต้องการสั่งอะไรนอกเหนือจากเมนู')],
];
rows.forEach(([n, i]) => console.log((i >= 0 ? 'ok  ' : 'MISS') + ` ${String(i).padStart(6)}  ${n}`));
console.log('\nall four dishes on one page:', ['ข้าวผัด','ต้มยำ','ชาเย็น','กาแฟ'].every(n => html.includes(n)));
console.log('drinks come after food:', dish('กาแฟ') > dish('ต้มยำ') && dish('ชาเย็น') > dish('ข้าวผัด'));
console.log('history button is above the dishes:', at('ตรวจสอบประวัติการสั่งของโต๊ะนี้') < dish('ข้าวผัด'));
console.log('history button sits under the 3-step guide:', at('สั่งอาหารง่ายๆ ใน 3 ขั้นตอน') < at('ตรวจสอบประวัติการสั่งของโต๊ะนี้') && at('ตรวจสอบประวัติการสั่งของโต๊ะนี้') < at('หากต้องการสั่งอะไรนอกเหนือจากเมนู'));
console.log('only ONE history button:', html.split('ตรวจสอบประวัติการสั่งของโต๊ะนี้').length - 1);

// ค้นหาเมนู — the box renders above the storefront cards, and the search it
// runs (menu-search.js, scoped to this shift's menu) forgives the way diners
// actually type. Each case: query -> the dish that must come out on top.
console.log('\nsearch box sits above the menu:', at('ค้นหาเมนู เช่น ข้าวผัดกะเพรา') >= 0 && at('ค้นหาเมนู เช่น ข้าวผัดกะเพรา') < at('id="menu-group-food"'));
const { searchMenu } = await import('../src/menu-search.js');
const searchable = [
  { id: 's1', name: 'ข้าวผัดกะเพรา', nameEn: 'Basil fried rice', category: 'ตามสั่ง', theme: 'both', price: 60, available: true },
  { id: 's2', name: 'ข้าวผัด',       nameEn: 'Fried rice',       category: 'ตามสั่ง', theme: 'both', price: 55, available: true },
  { id: 's3', name: 'ผัดซีอิ๊ว',      nameEn: 'Pad see ew',       category: 'ผัด',     theme: 'both', price: 60, available: true },
  { id: 's4', name: 'ชาเย็น',         nameEn: 'Thai iced tea',    category: 'ชา',      theme: 'both', price: 35, available: true, group: 'drink' },
];
let searchOk = true;
[
  ['ข้าวผัดกะเพรา',  'ข้าวผัดกะเพรา'], // exact
  ['ขาวผดกะเพรา',   'ข้าวผัดกะเพรา'], // no tone/vowel marks
  ['ข้าวผัด กะเพรา', 'ข้าวผัดกะเพรา'], // with a space
  ['กะเพรา ข้าว',    'ข้าวผัดกะเพรา'], // words out of order
  ['กระเพา',        'ข้าวผัดกะเพรา'], // common misspelling
  ['basil',         'ข้าวผัดกะเพรา'], // English
  ['ข้าวผัด',        'ข้าวผัด'],       // exact name beats the longer one
  ['ชา',            'ชาเย็น'],
].forEach(([q, want]) => {
  const got = searchMenu(searchable, q)[0]?.name;
  const ok = got === want;
  searchOk &&= ok;
  console.log(`${ok ? 'ok  ' : 'FAIL'} search "${q}" -> ${got ?? '(nothing)'}${ok ? '' : `  (wanted ${want})`}`);
});
console.log('nonsense query finds nothing:', searchMenu(searchable, 'zzzzqqq').length === 0);
console.log('all search cases pass:', searchOk);
