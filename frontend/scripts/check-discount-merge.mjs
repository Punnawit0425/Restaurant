// Checks that a ส่วนลด survives everything that adds food to an open bill:
// another round (mergeOrder), รวมบิล (absorbBill), and the server's own
// reconciliation of what a phone or a staff tablet sends back.
//   npm run check:discount-merge      (from frontend/)
// Exits non-zero if any case fails.
import { mergeOrder, absorbBill, withDiscount, billDiscount, isDiscountItem } from '../src/orders.js';
import { publicBill, reconcileCustomerBill, reconcileStaffOrdersWrite, withRoundKeys } from '../../backend/order-merge.js';

let failed = 0;
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed += 1;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `\n       got    ${JSON.stringify(got)}\n       wanted ${JSON.stringify(want)}`}`);
};

const T0 = 1_700_000_000_000;
const order = (id, table, price, at) => ({
  id, table, no: `#66_${id}`, createdAt: at, time: '12:00', type: 'day', note: '', status: 'new', total: price,
  items: [{ name: `จาน ${id}`, group: 'food', category: 'ตามสั่ง', qty: 1, price, addonCost: 0, addOns: [], note: '' }],
});
const open = (id, table, price, at) => mergeOrder([], order(id, table, price, at))[0];
// A discount line from before the baht option existed: a percentage, no `mode`.
const asLegacy = (bill) => ({
  ...bill,
  items: bill.items.map((it) => {
    if (!isDiscountItem(it)) return it;
    const { mode: _mode, ...line } = it;
    return line;
  }),
});
// What matters about a bill afterwards: the total, and one discount line, last,
// with its terms and the name that authorised it.
const summary = (bill) => {
  const line = billDiscount(bill);
  return {
    total: bill.total,
    off: line ? -line.price : 0,
    name: line?.name ?? null,
    by: line?.by ?? null,
    lines: bill.items.filter(isDiscountItem).length,
    last: isDiscountItem(bill.items.at(-1)),
  };
};
const want = (total, off, label, by = 'peet') => ({ total, off, name: `ส่วนลด ${label}`, by, lines: 1, last: true });

const percent = (bill, by = 'peet') => withDiscount(bill, { mode: 'percent', value: 10 }, by);
const baht = (bill, by = 'peet') => withDiscount(bill, { mode: 'baht', value: 45 }, by);
const KINDS = [
  // [kind, put it on a bill, total + discount once the bill holds ฿200 of food]
  ['10%', percent, want(180, 20, '10%')],
  ['฿45', baht, want(155, 45, '45 บาท')],
  ['legacy 10% (no mode)', (b) => asLegacy(percent(b)), want(180, 20, '10%')],
];

for (const [kind, discounted, expected] of KINDS) {
  console.log(`\n${kind}`);
  const bill = withRoundKeys(discounted(open('A', '5', 100, T0)));
  const other = withRoundKeys(open('B', '8', 100, T0 + 1000));
  const round2 = order('X', '5', 100, T0 + 5000);

  const reordered = mergeOrder([bill], round2);
  check('second round', summary(reordered[0]), expected);
  check('third round', summary(mergeOrder(reordered, order('Y', '5', 100, T0 + 9000))[0]).total, expected.name.includes('%') ? 270 : 255);

  const intoPlain = absorbBill([bill, other], 'A', 'B');
  check('รวมบิล: discounted table joins a plain one', summary(intoPlain[0]), expected);
  const intoDiscounted = absorbBill([bill, other], 'B', 'A');
  check('รวมบิล: plain table joins the discounted one', summary(intoDiscounted[0]), expected);

  // The server, handed what each screen sends.
  check('server keeps it on a staff second round', summary(reconcileStaffOrdersWrite(reordered, [bill])[0]), expected);
  check('server keeps it on a staff รวมบิล', summary(reconcileStaffOrdersWrite(intoPlain, [bill, other])[0]), expected);

  // A phone holds the public copy (no name on the discount) and adds a round.
  const phoneBill = mergeOrder([publicBill(bill)], round2)[0];
  check('phone shows it on a second round', summary(phoneBill), { ...expected, by: '' });
  check('server keeps it on a phone second round', summary(reconcileCustomerBill(bill, phoneBill)), expected);
  // Phones still running the build that dropped the line send the bill without it.
  const oldPhoneBill = { ...phoneBill, items: phoneBill.items.filter((it) => !isDiscountItem(it)), total: 200 };
  check('server keeps it when an old phone build drops it', summary(reconcileCustomerBill(bill, oldPhoneBill)), expected);
}

console.log('\nother cases');
const plain = open('A', '5', 100, T0);
check('no discount stays no discount', mergeOrder([plain], order('X', '5', 100, T0 + 5000))[0].total, 200);
check('both tables discounted: the surviving bill keeps its own terms',
  summary(absorbBill([baht(plain, 'nok'), percent(open('B', '8', 100, T0 + 1000))], 'A', 'B')[0]), want(180, 20, '10%'));

console.log(failed ? `\n${failed} FAILED` : '\nall discount cases pass');
process.exitCode = failed ? 1 : 0;
