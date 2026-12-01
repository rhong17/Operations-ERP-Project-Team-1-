import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useData } from '../lib/data.jsx'
import { Page, Card, Field, Badge, Empty, ItemName, Stat } from '../components/ui.jsx'
import { promiseOrder, money, qtyFmt, dfmt, pct, num, todayLima, addDays, daysBetween, setting } from '../lib/calc.js'
import { netPrice } from './POS.jsx'
import { NewOrder, OrderDetail } from './SalesOrders.jsx'

// "Can we take this order?" — one answer from sales, stock, BOMs, work orders, purchasing and cost. Read-only.
export default function OrderPromise() {
  const { db, ix } = useData()
  const igv = setting(db, 'igv_rate', 0.18), today = todayLima()
  const sellable = useMemo(() => db.items.filter(i => i.active && i.item_type !== 'Component' && i.sale_price), [db.items])
  const [f, setF] = useState({ customer: 'CUS03', item: '', qty: '300', date: addDays(today, 14), price: '' })
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value, ...(k === 'item' || k === 'customer' ? { price: '' } : {}) }))
  const [ordering, setOrdering] = useState(false)
  const [openId, setOpenId] = useState(null)
  const item = ix.items.get(f.item), cust = ix.customers.get(f.customer) || db.customers[0]
  const list = item ? netPrice(item, cust, igv) : 0
  const price = f.price === '' ? list : Number(f.price)
  const qty = Number(f.qty)
  const problem = !item ? null : !(Number.isInteger(qty) && qty > 0 && qty <= 100000) ? 'Enter a whole quantity between 1 and 100,000.'
    : !f.date || f.date < today ? 'Choose today or a later date.' : !(price >= 0) ? 'Enter a price of 0 or more.' : null
  const r = useMemo(() => item && !problem ? promiseOrder(db, ix, { itemId: item.id, qty, date: f.date, price, today }) : null, [db, ix, item, qty, f.date, price, today, problem])
  const q = n => item?.uom === 'pack' ? `${num(n)} pack${n === 1 ? '' : 's'}` : qtyFmt(n, item?.uom)

  return (
    <Page title="Can we take this order?" subtitle="Pick an item, quantity and date. The answer is worked out live from stock, open orders, BOMs, lead times and cost."
      how={<>
        <p>This is <b>capable-to-promise</b>. It looks for units in this order: stock on the shelf, then open purchase and work orders, then what we would have to <b>make</b> or <b>buy</b>, working down the bill of materials. Each step adds its lead time, so buying fabric delays the start of the tees.</p>
        <p><b>Orders we already accepted come first.</b> The new order can only take its turn by requested date (as stock allocation does) if that leaves every accepted order on time, or no later than it already is. Otherwise it goes last. If the date only works by making someone late, the answer names them.</p>
        <p><b>Profit</b> = quantity × price before IGV − cost. Stock is costed at its average cost; units to make at materials (average cost) + labour. Nothing here changes any data until you place the order.</p>
        <p><b>Assumes</b> the workshop has capacity within the normal lead time, whatever the quantity; moving stock between our locations takes no time; a late PO or WO needs one more full lead time; delivery time to the customer is not included.</p>
      </>}>
      <Card>
        <div className="form">
          <Field label="Item"><select value={f.item} onChange={set('item')}><option value="">Choose an item…</option>{sellable.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}</select></Field>
          <Field label="Quantity"><input type="number" min="1" step="1" value={f.qty} onChange={set('qty')} /></Field>
          <Field label="Customer wants it by"><input type="date" min={today} value={f.date} onChange={set('date')} /></Field>
          <Field label="Customer"><select value={cust?.id} onChange={set('customer')}>{db.customers.map(c => <option key={c.id} value={c.id}>{c.name} · {c.price_list}</option>)}</select></Field>
          <Field label="Price each, before IGV (S/)"><input type="number" min="0" step="0.01" value={f.price} placeholder={item ? `List price ${list.toFixed(2)}` : ''} onChange={set('price')} /></Field>
        </div>
        {problem && <p className="error-text small" style={{ marginBottom: 0 }}>{problem}</p>}
      </Card>
      {!item && <Card><Empty icon="cart" title="What does the customer want?">Choose an item to see if we can deliver it on time, and whether it makes money.</Empty></Card>}
      {r && <Answer r={r} q={q} />}
      {r && <>
        <div className="stats">
          <Stat label="Revenue" value={money(r.revenue)} soles={r.revenue} sub={`${num(qty)} × ${money(price)} before IGV`} />
          <Stat label="Cost" value={money(r.cost)} soles={r.cost} sub={`${money(r.unitCost)} each`} />
          <Stat label="Profit" value={money(r.profit)} soles={r.profit} tone={r.profit < 0 ? 'bad' : 'good'} sub={r.margin === null ? 'gross, before overheads' : `${pct(r.margin)} gross margin`} />
        </div>
        <Plan r={r} q={q} />
        {r.delayed.length > 0 && r.verdict === 'bump' && <Card title="Orders that would become late or later">
          <table className="tbl"><thead><tr><th>Order</th><th>Customer</th><th>Requested</th><th>Could be ready</th><th>Would become</th></tr></thead><tbody>
            {r.delayed.map(d => <tr key={d.id}><td><button className="btn ghost small" onClick={() => setOpenId(d.id)}>{d.id}</button></td><td>{ix.customers.get(d.customer_id)?.name}</td><td>{dfmt(d.requested)}</td><td>{dfmt(d.from)}</td>
              <td className={d.to > d.requested ? 'neg' : ''}>{dfmt(d.to)} ({daysBetween(d.from, d.to)} d later)</td></tr>)}
          </tbody></table>
        </Card>}
        <Card>
          <div className="row gap wrap"><button className="btn primary" onClick={() => setOrdering(true)}>Create sales order…</button>
            <Link className="btn" to="/mrp">See MRP</Link>
            <span className="muted small">Opens the order form filled in. Nothing is saved until you click Place order there.</span></div>
        </Card>
      </>}
      {ordering && r && <NewOrder preset={{ customer_id: cust.id, requested_date: f.date, item, qty, price }} onClose={() => setOrdering(false)} onCreated={id => { setOrdering(false); setOpenId(id); setF(x => ({ ...x, item: '', price: '' })) }} />}
      {openId && <OrderDetail id={openId} onClose={() => setOpenId(null)} />}
    </Page>
  )
}

function Answer({ r, q }) {
  const loss = r.profit < 0
  const tone = r.verdict === 'yes' ? (loss ? 'warn' : 'yes') : r.verdict === 'bump' ? 'warn' : 'no'
  const days = daysBetween(r.date, r.ready)
  const head = r.verdict === 'yes' ? (loss ? 'Yes on time, but at a loss' : 'Yes') : r.verdict === 'bump' ? 'Only by making another customer late' : 'Not by that date'
  return (
    <section className={'promise ' + tone} aria-live="polite">
      <div className="promise-head">{head}</div>
      <div className="promise-text">
        {r.verdict === 'yes' && <>All {q(r.qty)} can be ready <b>{r.ready === r.today ? 'today' : dfmt(r.ready)}</b>{days < 0 ? `, ${-days} day${days === -1 ? '' : 's'} early` : ''}, without making any order we already accepted late or later.</>}
        {r.verdict === 'bump' && <>It could be ready {dfmt(r.priority)} by going ahead of {r.delayed.length} order{r.delayed.length > 1 ? 's' : ''} requested later, which would then be late. Without that, the earliest is <b>{dfmt(r.ready)}</b>.</>}
        {r.verdict === 'no' && <>The earliest we can have all {q(r.qty)} ready is <b>{dfmt(r.ready)}</b>, {days} day{days === 1 ? '' : 's'} after the customer wants them.</>}
      </div>
      {r.verdict !== 'yes' && <div className="promise-offer">{r.maxByDate > 0
        ? <><b>Offer instead:</b> {q(r.maxByDate)} by {dfmt(r.date)} and the other {q(r.qty - r.maxByDate)} by {dfmt(r.ready)}.</>
        : <><b>Offer instead:</b> {dfmt(r.ready)}. None can be ready by {dfmt(r.date)} without making another order late.</>}</div>}
    </section>
  )
}

function Plan({ r, q }) {
  const { ix } = useData()
  const main = r.makes.find(m => m.item.id === r.item.id)
  const subs = r.makes.filter(m => m !== main)
  const row = (k, step, what, n, when) => <tr key={k}><td>{step}</td><td>{what}</td><td className="num">{n}</td><td>{when}</td></tr>
  return (
    <Card title="How we'd do it">
      <table className="tbl"><thead><tr><th>Step</th><th>What</th><th className="num">Quantity</th><th>When</th></tr></thead><tbody>
        {r.uses.map(u => row('u' + u.doc, u.doc === 'stock' ? 'Ship from stock' : `Wait for ${u.doc}`, <ItemName item={u.item} />, q(u.qty), u.date <= r.today ? 'today' : dfmt(u.date)))}
        {r.buys.map(b => row('b' + b.item.id, 'Buy', <><ItemName item={b.item} /><div className="small muted">{ix.suppliers.get(b.item.supplier_id)?.name}{b.item.lot_rule === 'FOQ' && b.qty > b.need ? ` · need ${qtyFmt(b.need, b.item.uom)}, sold in fixed lots` : ''}</div></>, qtyFmt(b.qty, b.item.uom), `order today → ${dfmt(b.date)}`))}
        {r.waits.map(u => row('w' + u.item.id + u.doc, `Wait for ${u.doc}`, <ItemName item={u.item} />, qtyFmt(u.qty, u.item.uom), dfmt(u.date)))}
        {subs.map(m => row('s' + m.item.id, 'Make first', <ItemName item={m.item} />, qtyFmt(m.qty, m.item.uom), `${m.start <= r.today ? 'start today' : 'start ' + dfmt(m.start)} → ${dfmt(m.date)}`))}
        {main && row('main', 'Make', <ItemName item={main.item} />, q(main.qty), `${main.start <= r.today ? 'start today' : 'start ' + dfmt(main.start)} → ${dfmt(main.date)}`)}
      </tbody></table>
      <div className="row gap wrap" style={{ marginTop: 12 }}>
        {r.makes.length > 0 && r.buys.length === 0 && <Badge tone="green">No new materials to buy</Badge>}
        {r.openOrders > 0 && <Badge tone="blue">{r.openOrders} open order{r.openOrders > 1 ? 's' : ''} protected first</Badge>}
        {r.late.length > 0 && <Badge tone="amber" title="Assumed to need one more full lead time from today">Late: {r.late.map(l => l.doc).join(', ')}</Badge>}
      </div>
      {r.late.length > 0 && <p className="muted small" style={{ marginBottom: 0 }}>Late orders are assumed to need one more full lead time from today, so a late PO is never counted on too early.</p>}
    </Card>
  )
}
