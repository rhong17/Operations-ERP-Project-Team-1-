import { useEffect, useMemo, useState } from 'react'
import { useData } from '../lib/data.jsx'
import { Page, Card, Badge, Empty, Modal, ItemName, Icon } from '../components/ui.jsx'
import { runMRP, num, dfmt, dshort, qtyFmt, todayLima, addDays, effQty } from '../lib/calc.js'
import { NewPO } from './Purchasing.jsx'
import { NewWO } from './Production.jsx'

const ROWS = [
  ['gross', 'Gross Requirements'], ['sched', 'Scheduled Receipts'], ['poh', 'Projected On Hand'],
  ['net', 'Net Requirements'], ['por', 'Planned Order Receipts'], ['pol', 'Planned Order Releases'],
]

// Which items are expanded, remembered in this browser tab until sign-out (App.jsx clears it)
const loadOpen = () => { try { return JSON.parse(sessionStorage.getItem('mrpOpen')) || {} } catch { return {} } }

export default function MRP() {
  const { db, ix } = useData()
  const [weeks, setWeeks] = useState(4)
  const [show, setShow] = useState('active')
  const [focus, setFocus] = useState('')
  const [po, setPo] = useState(null)
  const [wo, setWo] = useState(null)
  const [bom, setBom] = useState(null)
  const [openIds, setOpenIds] = useState(loadOpen)     // id → true when expanded; everything starts closed
  useEffect(() => { try { sessionStorage.setItem('mrpOpen', JSON.stringify(openIds)) } catch { /* not saved */ } }, [openIds])
  const mrp = useMemo(() => runMRP(db, ix, { today: todayLima(), weeks }), [db, ix, weeks])
  const records = mrp.records.filter(r => (show === 'all' || r.gross.some(x => x > 0) || r.sched.some(x => x > 0) || r.pastDueRelease > 0)
    && (!focus || r.item.id === focus || (ix.bomBy.get(focus) || []).some(b => b.component_id === r.item.id)))
  const levels = [...new Set(records.map(r => r.level))].sort()
  const isOpen = r => !!openIds[r.item.id]
  const setAll = v => setOpenIds(Object.fromEntries(records.map(r => [r.item.id, v])))
  const fmt = (r, v) => (v ? num(v, r.item.uom === 'unit' || r.item.uom === 'pack' ? 0 : 2) : '')

  return (
    <Page title="Material Requirements Planning (MRP)" subtitle={`Weekly plan · week 1 starts ${dfmt(mrp.weekStarts[0])} · recalculates whenever orders, stock or POs change`}
      how={<>
        <p><b>MRP answers: what do we need to buy or make, how much, and when must we order it?</b> It starts from the <b>master production schedule</b> — the parent quantities on confirmed sales orders (Order Placed), placed in the week they are requested — then works down each bill of materials.</p>
        <p>Each item gets the record from class, laid out like the Chapter 10 slides (item, lead time <b>LT</b> in weeks and lot rule <b>Q</b> on top, then the six rows): <code>Net req. = Gross req. − Scheduled receipts − Projected on hand (prior week)</code>; a planned order covers the net requirement (<b>L4L</b> = exactly the net amount, <b>FOQ</b> = multiples of a fixed lot); it is <b>released</b> earlier by the item's lead time (days ÷ 7, rounded up to weeks). A parent's <b>planned order releases × quantity per</b> (incl. scrap allowance) become its components' <b>gross requirements</b> — that's dependent demand. Items are processed by level so each parent is planned before its components (the 3-pack kit is level 0, the tees inside it level 1, fabric level 2).</p>
        <p><b>Scheduled receipts</b> = open purchase orders (by expected date) and open work orders (by due date). Anything requested before this week counts in week 1. A release that would fall before week 1 is <b className="neg">past due</b>: the order-by date has already passed, so expedite it.</p>
        <p>Every item starts <b>closed</b> with a one-line status. Click any item (or <b>Expand all</b>) to see its full record; what you open stays open when you come back to this page, until you sign out.</p>
      </>}>
      <Card>
        <div className="row gap wrap">
          <label className="row gap small">Horizon <select value={weeks} onChange={e => setWeeks(Number(e.target.value))} style={{ width: 110 }}>{[4, 6, 8].map(w => <option key={w} value={w}>{w} weeks</option>)}</select></label>
          <label className="row gap small">Show <select value={show} onChange={e => setShow(e.target.value)} style={{ width: 200 }}><option value="active">Items with requirements</option><option value="all">All items</option></select></label>
          <label className="row gap small">Focus on parent <select value={focus} onChange={e => setFocus(e.target.value)} style={{ width: 260 }}><option value="">All items</option>{db.items.filter(i => ix.bomBy.has(i.id)).map(i => <option key={i.id} value={i.id}>{i.name}</option>)}</select></label>
          <div className="spacer" />
          <button className="btn small ghost" onClick={() => setAll(true)}>Expand all</button>
          <button className="btn small ghost" onClick={() => setAll(false)}>Collapse all</button>
        </div>
      </Card>

      <Card title={`Planned orders — what to order and by when (${mrp.suggestions.length})`}>
        {mrp.suggestions.length === 0 ? <Empty icon="check" title="Everything is covered">Stock plus open orders cover every requirement in the horizon.</Empty> : <div className="tbl-wrap"><table className="tbl compact"><thead><tr><th>Item</th><th>Level</th><th className="num">Qty</th><th>Needed (week)</th><th className="num">Lead time</th><th>Order by</th><th>Action</th></tr></thead><tbody>
          {mrp.suggestions.map((s, k) => <tr key={k}>
            <td><ItemName item={s.item} /><div className="small muted">{s.item.id} · {s.item.lot_rule}{s.item.lot_rule === 'FOQ' ? ` ${s.item.lot_qty}` : ''}</div></td><td>{s.level}</td>
            <td className="num"><b>{qtyFmt(s.qty, s.item.uom)}</b></td><td className="nowrap">{dshort(s.needDate)} (wk {s.week})</td><td className="num">{s.item.lead_time_days} d</td>
            <td>{s.late ? <><Badge tone="red">Past due</Badge> <span className="neg">{dfmt(s.orderBy)}</span></> : dfmt(s.orderBy)}</td>
            <td>{s.action === 'Work order'
              ? <button className="btn small" onClick={() => setWo({ item_id: s.item.id, qty: Math.ceil(s.qty), due_date: s.needDate, notes: `MRP planned order, needed ${s.needDate}` })}>Create WO</button>
              : <button className="btn small" onClick={() => setPo({ supplier_id: s.item.supplier_id, item_id: s.item.id, qty: s.qty, notes: `MRP planned order, needed ${s.needDate}` })}>Create PO</button>}</td>
          </tr>)}
        </tbody></table></div>}
      </Card>

      {levels.map(level => (
        <div key={level}>
          <h3>Level {level} · {level === 0 ? 'parent items (master production schedule from sales orders)' : level === 1 ? 'components / sub-assemblies of level-0 items' : 'components of level-1 items'}</h3>
          {records.filter(r => r.level === level).map(r => (
            <Card key={r.item.id} className={'mrp-card' + (isOpen(r) ? ' open' : '')}>
              <div className="mrp-head">
                <h2><button className="mrp-toggle" onClick={() => setOpenIds(o => ({ ...o, [r.item.id]: !isOpen(r) }))} aria-expanded={isOpen(r)}>
                  <Icon name="chevron" /><ItemName item={r.item} /></button></h2>
                <MrpSummary r={r} fmt={fmt} />
                <div className="mrp-meta">
                  <Badge>{r.item.make_or_buy === 'Make' ? 'Make' : 'Buy · ' + (ix.suppliers.get(r.item.supplier_id)?.name || '')}</Badge>
                  {ix.bomBy.has(r.item.id) && <button className="btn small ghost" onClick={() => setBom(r.item)}>View BOM</button>}
                  {r.beyond > 0 && <Badge tone="amber">{r.beyond} more demand after horizon</Badge>}
                </div>
              </div>
              {isOpen(r) && <>
              <MrpTable r={r} weekStarts={mrp.weekStarts} fmt={fmt} />
              {r.sources.length > 0 && <p className="small muted" style={{ marginBottom: 0 }}>Where the numbers come from: {r.sources.slice(0, 8).map(s => `${s.type} ${s.doc} wk${s.week}: ${num(s.qty, 2)}`).join(' · ')}{r.sources.length > 8 ? ' …' : ''}</p>}
              </>}
            </Card>
          ))}
        </div>
      ))}
      {po && <NewPO preset={po} onClose={() => setPo(null)} onCreated={() => setPo(null)} />}
      {wo && <NewWO preset={wo} onClose={() => setWo(null)} onCreated={() => setWo(null)} />}
      {bom && <Modal title={`Bill of materials · ${bom.name}`} onClose={() => setBom(null)}>
        <table className="tbl compact"><thead><tr><th>Component</th><th className="num">Qty per</th><th className="num">Scrap %</th><th className="num">Effective qty</th><th className="num">Lead time</th></tr></thead><tbody>
          {(ix.bomBy.get(bom.id) || []).map(b => { const c = ix.items.get(b.component_id); return <tr key={b.component_id}><td>{c?.name}</td><td className="num">{b.qty_per} {c?.uom}</td><td className="num">{(b.scrap_pct * 100).toFixed(0)}%</td><td className="num">{num(effQty(b), 4)}</td><td className="num">{c?.lead_time_days} d</td></tr> })}
        </tbody></table>
        <p className="muted small">Planned releases of {bom.id} are multiplied by the effective quantity to get each component's gross requirement in the same week. Release dates use {dfmt(addDays(todayLima(), 0))} as today.</p>
      </Modal>}
    </Page>
  )
}

// One-line status shown next to each item, so a collapsed record still says whether action is needed
function MrpSummary({ r, fmt }) {
  if (r.pastDueRelease > 0) return <Badge tone="red">Past due · release {fmt(r, r.pastDueRelease)} now</Badge>
  const wk = r.pol.findIndex(x => x > 0)
  if (wk >= 0) return <Badge tone="amber">Release {fmt(r, r.pol[wk])} in week {wk + 1}</Badge>
  return <Badge tone="green">Covered</Badge>
}

// The MRP record in the same layout as the Chapter 10 class slides: Start + one column per week;
// item, lead time (LT, in weeks) and lot rule (Q) rows on top, a blank row, then the six MRP rows.
// Projected on hand always shows a number (0 included); other rows leave zero weeks blank, as on the slides.
function MrpTable({ r, weekStarts, fmt }) {
  const past = r.pastDueRelease > 0
  const dec = r.item.uom === 'unit' || r.item.uom === 'pack' ? 0 : 2
  const blanks = n => Array.from({ length: n }, (_, k) => <td key={k} />)
  const empty = blanks(1 + weekStarts.length + (past ? 1 : 0))
  const lot = r.item.lot_rule === 'FOQ' ? `FOQ ${num(r.item.lot_qty, 0)}` : 'L4L'
  return (
    <div className="tbl-wrap"><table className="mrp">
      <thead><tr><th />{past && <th className="late">Past due</th>}<th>Start</th>
        {weekStarts.map((w, k) => <th key={w}>{k + 1}<span className="mrp-date">{dshort(w)}</span></th>)}</tr></thead>
      <tbody>
        <tr><td>Item {r.item.id}</td>{empty}</tr>
        <tr><td>LT = {r.ltWeeks} <span className="mrp-note">({r.item.lead_time_days} d)</span></td>{empty}</tr>
        <tr><td>Q: {lot}</td>{empty}</tr>
        <tr className="mrp-gap"><td />{empty}</tr>
        {ROWS.map(([k, label]) => (
          <tr key={k}>
            <td>{label}</td>
            {past && <td className="late">{k === 'pol' ? fmt(r, r.pastDueRelease) : ''}</td>}
            <td>{k === 'poh' ? num(r.onHand, dec) : ''}</td>
            {r[k].map((v, t) => <td key={t}>{k === 'poh' ? num(v, dec) : fmt(r, v)}</td>)}
          </tr>))}
      </tbody>
    </table></div>
  )
}
