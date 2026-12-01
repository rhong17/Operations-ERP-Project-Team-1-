// Tests for src/lib/calc.js — run with: npm run test:calc
// 1) MRP reproduces the worked examples from the Chapter 10 slides.
// 2) Reorder point / EOQ reproduce the team workbook's Calculations sheet
//    (needs the local test database from scripts/test/run.sh).
import test from 'node:test'
import assert from 'node:assert/strict'
import { execSync } from 'node:child_process'
import { index, runMRP, inventoryPolicy, supplierScorecard, productionReport, addDays } from '../../src/lib/calc.js'

const MON = '2026-01-05' // a Monday = week 1
const wk = n => addDays(MON, 7 * (n - 1) + 2) // a date inside week n

function slideDb({ items, bom = [], so = [], po = [] }) {
  return {
    settings: [], locations: [{ id: 'L1', is_quality_hold: false }],
    items: items.map(i => ({ active: true, uom: 'unit', lot_rule: 'L4L', make_or_buy: 'Make', ...i })),
    stock: items.map(i => ({ item_id: i.id, location_id: 'L1', qty: i.oh })),
    bom, sales: so.map((s, k) => ({ id: 'SO' + k, kind: 'SO', status: 'placed', requested_date: s.date })),
    sales_lines: so.map((s, k) => ({ sale_id: 'SO' + k, item_id: s.item, qty: s.qty, qty_shipped: 0 })),
    purchase_orders: po.map((p, k) => ({ id: 'PO' + k, status: 'sent', expected_date: p.date })),
    po_lines: po.map((p, k) => ({ po_id: 'PO' + k, item_id: p.item, qty_ordered: p.qty, qty_received: 0 })),
    work_orders: [], wo_components: [],
  }
}
const rec = (mrp, id) => mrp.records.find(r => r.item.id === id)

test('MRP slide #1: Item A, 600 in week 6, OH 200, SR 100 wk 4, LT 2, L4L', () => {
  const db = slideDb({ items: [{ id: 'A', oh: 200, lead_time_days: 14 }], so: [{ item: 'A', qty: 600, date: wk(6) }], po: [{ item: 'A', qty: 100, date: wk(4) }] })
  const m = runMRP(db, index(db), { today: MON, weeks: 8 })
  const a = rec(m, 'A')
  assert.deepEqual(a.gross, [0, 0, 0, 0, 0, 600, 0, 0])
  assert.deepEqual(a.sched, [0, 0, 0, 100, 0, 0, 0, 0])
  assert.deepEqual(a.poh, [200, 200, 200, 300, 300, 0, 0, 0])
  assert.deepEqual(a.net, [0, 0, 0, 0, 0, 300, 0, 0])
  assert.deepEqual(a.por, [0, 0, 0, 0, 0, 300, 0, 0])
  assert.deepEqual(a.pol, [0, 0, 0, 300, 0, 0, 0, 0])
})

test('MRP slide #2: 300 tables wk 7; legs FOQ 250; top L4L', () => {
  const db = slideDb({
    items: [{ id: 'TABLE', oh: 40, lead_time_days: 7 }, { id: 'LEGS', oh: 120, lead_time_days: 14, lot_rule: 'FOQ', lot_qty: 250 },
            { id: 'TOP', oh: 0, lead_time_days: 21 }],
    bom: [{ parent_id: 'TABLE', component_id: 'LEGS', qty_per: 4, scrap_pct: 0 }, { parent_id: 'TABLE', component_id: 'TOP', qty_per: 1, scrap_pct: 0 }],
    so: [{ item: 'TABLE', qty: 300, date: wk(7) }],
    po: [{ item: 'LEGS', qty: 200, date: wk(2) }, { item: 'TOP', qty: 60, date: wk(3) }],
  })
  const m = runMRP(db, index(db), { today: MON, weeks: 7 })
  const t = rec(m, 'TABLE'), l = rec(m, 'LEGS'), p = rec(m, 'TOP')
  assert.equal(t.level, 0); assert.equal(l.level, 1)
  assert.deepEqual(t.por, [0, 0, 0, 0, 0, 0, 260]); assert.deepEqual(t.pol, [0, 0, 0, 0, 0, 260, 0])
  assert.deepEqual(l.gross, [0, 0, 0, 0, 0, 1040, 0])
  assert.deepEqual(l.poh, [120, 320, 320, 320, 320, 30, 30])
  assert.deepEqual(l.net, [0, 0, 0, 0, 0, 720, 0])
  assert.deepEqual(l.por, [0, 0, 0, 0, 0, 750, 0])       // 3 × FOQ 250
  assert.deepEqual(l.pol, [0, 0, 0, 750, 0, 0, 0])
  assert.deepEqual(p.gross, [0, 0, 0, 0, 0, 260, 0])
  assert.deepEqual(p.por, [0, 0, 0, 0, 0, 200, 0])
  assert.deepEqual(p.pol, [0, 0, 200, 0, 0, 0, 0])
  const s = m.suggestions.find(x => x.item.id === 'TOP')
  assert.equal(s.orderBy, addDays(addDays(MON, 35), -21))  // week 6 start minus 21-day lead time
})

// ---------- against the real seed (local Postgres) ----------
let db = null
try {
  const tables = ['settings', 'locations', 'suppliers', 'items', 'bom', 'stock', 'customers', 'sales', 'sales_lines', 'purchase_orders',
    'po_lines', 'po_receipts', 'supplier_payments', 'work_orders', 'wo_components', 'wo_issues']
  const sql = 'select json_build_object(' + tables.map(t => `'${t}', (select coalesce(json_agg(x),'[]') from ${t} x)`).join(',') + ')'
  execSync('psql -q -d tm_erp_test -c "select load_seed()"', { stdio: 'ignore' })
  db = JSON.parse(execSync(`psql -At -d tm_erp_test -c "${sql}"`, { maxBuffer: 1 << 28 }).toString())
  for (const t of Object.values(db)) for (const r of t) for (const k in r) if (typeof r[k] === 'string' && /^-?\d+(\.\d+)?$/.test(r[k]) && !['id', 'ean', 'po_id', 'sale_id', 'item_id'].includes(k)) r[k] = Number(r[k])
} catch { /* no local database — skip */ }

test('ROP and EOQ match the workbook Calculations sheet (May 1 – Oct 31 window)', { skip: !db && 'local test DB not found' }, () => {
  const d = structuredClone(db)
  d.settings.find(s => s.key === 'demand_window_days').value = 184     // May 1 .. Oct 31
  d.sales = d.sales.filter(s => s.is_history && !s.id.endsWith('-R'))  // real workbook history only (not the gap replay)
  const pol = inventoryPolicy(d, index(d), '2026-10-31')
  const fg02 = pol.find(p => p.item.id === 'FG02'), c01 = pol.find(p => p.item.id === 'C01')
  assert.equal(fg02.days, 158)
  assert.ok(Math.abs(fg02.d - 6.3481) < 0.001, 'FG02 avg daily demand incl. kit usage = 6.348 ' + fg02.d)
  assert.ok(Math.abs(fg02.rop - 118) <= 1, 'FG02 ROP ≈ 118 got ' + fg02.rop)
  assert.ok(Math.abs(fg02.eoq - 283) <= 1, 'FG02 EOQ ≈ 283 got ' + fg02.eoq)
  assert.ok(c01.d > 0 && c01.rop > 0 && c01.eoq > 0, 'components get demand through the BOM')
})

test('MRP on seed data produces suggestions with order-by dates', { skip: !db && 'local test DB not found' }, () => {
  const ix = index(db)
  const m = runMRP(db, ix, { today: new Date().toISOString().slice(0, 10), weeks: 4 })
  const fg11 = m.records.find(r => r.item.id === 'FG11')
  assert.ok(fg11.gross.some(x => x >= 180), 'school order of 180 men tees is a gross requirement')
  assert.ok(m.suggestions.some(s => s.item.id === 'FG11'), 'net shortage of FG11 is planned')
  const c01 = m.records.find(r => r.item.id === 'C01')
  assert.ok(c01.dependent.some(x => x > 0), 'FG11 planned release explodes into black jersey requirements')
  for (const s of m.suggestions) assert.ok(s.orderBy <= s.needDate)
})

test('supplier scorecard and production report compute from history', { skip: !db && 'local test DB not found' }, () => {
  const ix = index(db)
  const sc = supplierScorecard(db, ix, '2026-11-16')
  for (const s of sc) {
    assert.ok(s.deliveredCount > 0, s.supplier.id + ' has delivered POs')
    assert.ok(s.onTimeRate >= 0 && s.onTimeRate <= 1 && s.fillRate > 0.5 && s.fillRate <= 1)
  }
  const reliable = sc.find(s => s.supplier.id === 'SUP03'), china = sc.find(s => s.supplier.id === 'SUP07')
  assert.ok(reliable.score > china.score, 'reliable thread supplier outscores slow importer')
  const pr = productionReport(db, ix, '2026-05-01', '2026-10-31')
  assert.ok(pr.count > 20 && pr.yield > 0.9 && pr.yield <= 1 && pr.scrap > 0)
  console.log('scorecard:', sc.map(s => `${s.supplier.id} ${s.score} ${s.rating} ontime ${(s.onTimeRate * 100).toFixed(0)}% fill ${(s.fillRate * 100).toFixed(1)}% LT ${s.avgLT.toFixed(1)}/${s.avgQuoted.toFixed(1)} owed ${s.owed}`).join('\n  '))
  console.log('production:', pr.count, 'WOs, yield', pr.yield.toFixed(3), 'FPY', pr.fpy.toFixed(3), 'on-time', pr.onTimeRate.toFixed(2), 'cycle h', pr.avgCycleHours.toFixed(1))
})

test('Allocation: two open orders cannot both claim the same stock', async () => {
  const { allocations } = await import('../../src/lib/calc.js')
  const db = {
    settings: [], locations: [{ id: 'L1', is_quality_hold: false }, { id: 'QH', is_quality_hold: true }],
    items: [{ id: 'T', active: true }], stock: [{ item_id: 'T', location_id: 'L1', qty: 40 }, { item_id: 'T', location_id: 'QH', qty: 5 }],
    bom: [], purchase_orders: [], po_lines: [], work_orders: [],
    sales: [{ id: 'B', kind: 'SO', status: 'placed', location_id: 'L1', requested_date: '2026-11-25' },
            { id: 'A', kind: 'SO', status: 'placed', location_id: 'L1', requested_date: '2026-11-20' }],
    sales_lines: [{ id: 2, sale_id: 'B', item_id: 'T', qty: 30, qty_shipped: 0 }, { id: 1, sale_id: 'A', item_id: 'T', qty: 30, qty_shipped: 0 }],
  }
  const a = allocations(db, index(db))
  assert.deepEqual(a.lines.get(1), { open: 30, allocated: 30, short: 0 })   // earlier requested date served first
  assert.deepEqual(a.lines.get(2), { open: 30, allocated: 10, short: 20 })
  assert.equal(a.committedOf('T'), 60)
  assert.equal(a.freeAt('T', 'L1'), 0)
})

test('Returns are subtracted from sales totals on the return date (matches the P&L)', async () => {
  const { salesLinesInRange, salesByPeriod } = await import('../../src/lib/calc.js')
  const db = {
    settings: [], locations: [{ id: 'L1', is_quality_hold: false }], items: [{ id: 'T', active: true }], stock: [], bom: [],
    purchase_orders: [], po_lines: [], work_orders: [],
    sales: [{ id: 'P1', kind: 'POS', status: 'completed', customer_id: 'C', order_date: '2026-11-10T17:00:00Z', fulfilled_at: '2026-11-10T17:00:00Z' }],
    sales_lines: [{ id: 1, sale_id: 'P1', item_id: 'T', qty: 3, qty_shipped: 3, qty_returned: 1, unit_price: 20, discount_pct: 0.1, unit_cost: 8 }],
    returns: [{ id: 'R1', sale_id: 'P1', at: '2026-11-12T17:00:00Z' }],
    return_lines: [{ id: 1, return_id: 'R1', sale_line_id: 1, item_id: 'T', qty: 1, unit_price: 18, unit_cost: 8 }],
  }
  const rows = salesLinesInRange(db, index(db), '2026-11-01', '2026-11-30')
  assert.equal(Math.round(rows.reduce((a, r) => a + r.revenue, 0) * 100) / 100, 36)   // 3 x 18 - 1 x 18
  assert.equal(rows.reduce((a, r) => a + r.cost, 0), 16)                             // 3 x 8 - 1 x 8
  const onlySaleWeek = salesLinesInRange(db, index(db), '2026-11-10', '2026-11-10')
  assert.equal(onlySaleWeek.reduce((a, r) => a + r.revenue, 0), 54)                  // return falls on the 12th
  assert.equal(salesByPeriod(rows, 'month')[0].orders, 1)                            // a return is not an extra order
})

test('Mountain time inputs handle standard and daylight time', async () => {
  const { toLimaInput, fromLimaInput, limaDate } = await import('../../src/lib/calc.js')
  assert.equal(toLimaInput('2026-12-03T20:30:00Z'), '2026-12-03T13:30')
  assert.equal(toLimaInput('2026-07-01T20:30:00Z'), '2026-07-01T14:30')
  for (const t of ['2026-12-03T20:30:00.000Z', '2026-07-01T20:30:00.000Z', '2026-11-01T06:30:00.000Z', '2026-11-01T10:30:00.000Z', '2026-03-08T10:30:00.000Z'])
    assert.equal(fromLimaInput(toLimaInput(t)), t)
  assert.equal(limaDate('2026-12-04T06:30:00Z'), '2026-12-03')
})

// ---------- order promising ----------
const P = (over = {}) => ({
  settings: [], locations: [{ id: 'L1' }, { id: 'QH', is_quality_hold: true }],
  items: [{ id: 'T', active: true, uom: 'unit', make_or_buy: 'Make', lead_time_days: 7, labor_cost: 3, avg_cost: 7 },
          { id: 'F', active: true, uom: 'kg', make_or_buy: 'Buy', lead_time_days: 18, avg_cost: 20, lot_rule: 'L4L' }],
  stock: [{ item_id: 'T', location_id: 'L1', qty: 40 }, { item_id: 'T', location_id: 'QH', qty: 99 }, { item_id: 'F', location_id: 'L1', qty: 10 }],
  bom: [{ parent_id: 'T', component_id: 'F', qty_per: 0.2, scrap_pct: 0 }],
  purchase_orders: [], po_lines: [], work_orders: [], wo_components: [], sales: [], sales_lines: [], ...over,
})
const so = (id, qty, date) => [{ id, kind: 'SO', status: 'placed', requested_date: date, order_date: '2026-11-01' }, { sale_id: id, item_id: 'T', qty, qty_shipped: 0 }]
const withSO = (...list) => ({ sales: list.map(x => x[0]), sales_lines: list.map(x => x[1]) })
const ask = async (db, o) => (await import('../../src/lib/calc.js')).promiseOrder(db, index(db), { itemId: 'T', today: '2026-12-01', price: 10, ...o })

test('Promise: in stock today; Quality Hold is not counted', async () => {
  const r = await ask(P(), { qty: 40, date: '2026-12-01' })
  assert.equal(r.verdict, 'yes'); assert.equal(r.ready, '2026-12-01'); assert.equal(r.free, 40)
  assert.equal(r.profit, 120)                                    // 40 × (10 − 7)
})
test('Promise: stock + make from fabric on hand takes the tee lead time', async () => {
  const r = await ask(P(), { qty: 90, date: '2026-12-08' })      // 40 stock + 50 made (exactly 10 kg)
  assert.equal(r.ready, '2026-12-08'); assert.equal(r.verdict, 'yes'); assert.equal(r.makes[0].qty, 50); assert.equal(r.buys.length, 0)
  assert.equal(r.cost, 40 * 7 + 50 * (0.2 * 20 + 3))
})
test('Promise: short fabric adds its lead time, and offers the most it can do by the date', async () => {
  const r = await ask(P(), { qty: 91, date: '2026-12-08' })      // 0.2 kg short: 18 d + 7 d
  assert.equal(r.ready, '2026-12-26'); assert.equal(r.verdict, 'no'); assert.equal(r.maxByDate, 90)
  assert.equal(r.buys[0].qty, 0.2); assert.equal(r.buys[0].date, '2026-12-19'); assert.equal(r.makes[0].start, '2026-12-19')
})
test('Promise: orders already accepted keep their stock', async () => {
  const r = await ask(P(withSO(so('S1', 40, '2026-12-05'))), { qty: 10, date: '2026-12-07' })
  assert.equal(r.free, 0); assert.equal(r.ready, '2026-12-08'); assert.equal(r.verdict, 'no'); assert.equal(r.maxByDate, 0)
})
test('Promise: says so when it only works by delaying a later order', async () => {
  const r = await ask(P(withSO(so('S1', 40, '2026-12-05'))), { qty: 10, date: '2026-12-02' })
  assert.equal(r.verdict, 'bump'); assert.equal(r.ready, '2026-12-08'); assert.deepEqual(r.delayed.map(d => [d.id, d.from, d.to]), [['S1', '2026-12-01', '2026-12-08']])
})
test('Promise: uses an open PO when sooner; a late PO needs another lead time', async () => {
  const po = d => ({ purchase_orders: [{ id: 'PO1', status: 'sent', expected_date: d }], po_lines: [{ po_id: 'PO1', item_id: 'F', qty_ordered: 50, qty_received: 0 }] })
  assert.equal((await ask(P(po('2026-12-04')), { qty: 100, date: '2026-12-11' })).ready, '2026-12-11')
  const late = await ask(P(po('2026-11-20')), { qty: 100, date: '2026-12-11' })
  assert.equal(late.ready, '2026-12-26'); assert.equal(late.late[0].doc, 'PO1')
})
test('Promise: planned work order keeps its materials, issued one already used them', async () => {
  const wo = status => ({ work_orders: [{ id: 'W', item_id: 'T', qty_planned: 30, status, due_date: '2026-12-06' }], wo_components: [{ wo_id: 'W', item_id: 'F', qty_required: 6 }] })
  assert.equal((await ask(P(wo('planned')), { qty: 70, date: '2026-12-06' })).verdict, 'yes')       // 40 + the WO's 30
  assert.equal((await ask(P(wo('planned')), { qty: 91, date: '2026-12-08' })).verdict, 'no')        // needs 4.2 kg, 4 left
  assert.equal((await ask(P(wo('in_progress')), { qty: 91, date: '2026-12-08' })).verdict, 'yes')
})
test('Promise: fixed lot sizes and kits (two levels)', async () => {
  const db = P()
  db.items.push({ id: 'K', active: true, uom: 'pack', make_or_buy: 'Make', lead_time_days: 2, labor_cost: 1, avg_cost: 20 },
    { id: 'B', active: true, uom: 'unit', make_or_buy: 'Buy', lead_time_days: 5, avg_cost: 2, lot_rule: 'FOQ', lot_qty: 300 })
  db.bom.push({ parent_id: 'K', component_id: 'T', qty_per: 2, scrap_pct: 0 }, { parent_id: 'K', component_id: 'B', qty_per: 1, scrap_pct: 0 })
  const r = await ask(db, { itemId: 'K', qty: 30, date: '2026-12-10' })   // 60 tees = 40 + 20 made by Dec 8; boxes Dec 6; kit +2 d
  assert.equal(r.ready, '2026-12-10'); assert.equal(r.buys[0].qty, 300); assert.equal(r.buys[0].need, 30)
  assert.equal(r.cost, 30 * 1 + 30 * 2 + 40 * 7 + 20 * 7)
})
test('Promise: yes when taking its turn leaves every accepted order on time', async () => {
  const r = await ask(P(withSO(so('S1', 40, '2026-12-20'))), { qty: 10, date: '2026-12-02' })   // S1 refilled by Dec 8
  assert.equal(r.verdict, 'yes'); assert.equal(r.ready, '2026-12-01'); assert.equal(r.delayed.length, 0); assert.equal(r.cost, 70)
})
