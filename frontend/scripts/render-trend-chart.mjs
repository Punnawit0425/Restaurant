// Same idea as render-dashboard-chart.mjs but drives TrendChart directly, so the
// bar counts are exact: one sales + one expense bar per point — week (7 pairs),
// year (12, one loss month), month (30, dense), and a month with gaps (days of
// no trade and days with no expenses keyed, which must leave their slot empty).
//   OUT=/tmp/charts npm run render:trend-chart        (from frontend/)
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TrendChart } from '../src/components/OwnerDashboard.jsx';
import fs from 'node:fs';

const day = (i) => { const d = new Date(); d.setDate(d.getDate() - i); d.setHours(12,0,0,0); return d; };
const mk = (n, fn) => Array.from({ length: n }, (_, k) => {
  const { revenue, expense } = fn(k);
  return { key: `k${k}`, date: day(n - 1 - k), revenue, expense, profit: revenue - expense };
});

const cases = {
  // 7 bars — the closest shape to the reference image
  'week':  ['week',  mk(7,  k => ({ revenue: [12000,20000,24000,9000,23000,30000,50000][k], expense: [7000,14000,16000,11000,15000,19000,30000][k] }))],
  // 12 bars, one loss month
  'year':  ['year',  mk(12, k => ({ revenue: 300000 + k * 18000, expense: k === 3 ? 420000 : 210000 + k * 9000 }))],
  // 30 bars, the dense case
  'month': ['month', mk(30, k => ({ revenue: 3000 + Math.round(2200 * Math.sin(k / 3)), expense: k % 5 === 0 ? 5200 : 1800 }))],
  // every 7th day closed (no sales, rent still paid); every 4th no expenses keyed
  'gaps':  ['month', mk(30, k => ({ revenue: k % 7 === 6 ? 0 : 4000, expense: k % 4 === 0 ? 0 : 1500 }))],
};

const CSS = `
 svg{--c-chart-income:#15803D;--c-chart-expense:#DC2626}
 .stroke-chart-grid{stroke:#eceae5}.fill-chart-axis{fill:#8a8880}.stroke-chart-zero{stroke:#b8b4ab}`;

for (const [name, [range, points]] of Object.entries(cases)) {
  const html = renderToStaticMarkup(React.createElement(TrendChart, { points, range }));
  const svg = /<svg[\s\S]*?<\/svg>/.exec(html)[0]
    .replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg" style="background:#fff"')
    .replace('>', `><style>${CSS}</style>`);
  fs.writeFileSync(`${process.env.OUT}/look-${name}.svg`, svg);
  const count = (cls) => (svg.match(new RegExp(`class="${cls}"`, 'g')) || []).length;
  const want = (key) => points.filter((p) => p[key] !== 0).length;
  const sales = count('chart-bar-income');
  const exps = count('chart-bar-expense');
  const ok = sales === want('revenue') && exps === want('expense') && !/NaN/.test(svg);
  console.log(name.padEnd(6), `sales bars: ${sales}/${want('revenue')}`, `| expense bars: ${exps}/${want('expense')}`,
    '| NaN:', /NaN/.test(svg), ok ? '| OK' : '| BAD');
}
