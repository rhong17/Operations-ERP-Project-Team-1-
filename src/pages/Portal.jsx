import { useEffect, useMemo, useRef, useState } from 'react'
import { useData } from '../lib/data.jsx'
import { supabase } from '../lib/supabase.js'
import { Page, Card, Field, Btn, StatusBadge, Empty, Badge, Swatch } from '../components/ui.jsx'
import { money, dt, dfmt, setting, todayLima, addDays, round } from '../lib/calc.js'

const PICKUP = ['LOC04', 'LOC03']   // store and finished-goods warehouse
const SHORT = { LOC04: 'Gamarra store', LOC03: 'Warehouse' }   // short names on product cards

// Customer-facing portal: see what's available where, and order for pickup.
export default function Portal({ tab = 'shop', preview }) {
  const { db, ix, call, profile, version } = useData()
  // Stock a customer can actually take: on hand minus what's promised to open orders.
  // Comes from the database because customers can't see other customers' orders.
  const [free, setFree] = useState(null)
  useEffect(() => {
    let stop = false
    supabase.rpc('free_stock').then(({ data, error }) => { if (!stop && !error && data) setFree(new Map(data.map(r => [r.item_id + '|' + r.location_id, Number(r.qty)]))) })
    return () => { stop = true }
  }, [version])
  const avail = (id, l) => free ? (free.get(id + '|' + l) || 0) : Math.max(0, ix.onHand(id, l))
  const igv = setting(db, 'igv_rate', 0.18)
  const [q, setQ] = useState('')
  const [cart, setCart] = useState({})
  const [loc, setLoc] = useState('LOC04')
  const [date, setDate] = useState(addDays(todayLima(), 1))
  const products = useMemo(() => db.items.filter(i => i.active && i.item_type !== 'Component' && i.sale_price && (!q || i.name.toLowerCase().includes(q.toLowerCase()))), [db.items, q])
  const me = db.customers.find(c => c.id === profile.customer_id)
  const myOrders = db.sales.filter(s => s.customer_id === profile.customer_id && s.kind === 'SO').sort((a, b) => b.order_date.localeCompare(a.order_date))
  // Price this customer pays, IGV included: the same rule the database uses when the order is placed
  // (wholesale customers get the wholesale list; export customers are IGV-exempt)
  const unitPrice = i => (me?.price_list === 'wholesale' && i.wholesale_price ? i.wholesale_price * (1 + (me?.igv_exempt ? 0 : igv)) : Number(i.sale_price))
  const lines = Object.entries(cart).filter(([, n]) => n > 0).map(([id, n]) => ({ item: ix.items.get(id), qty: n, avail: avail(id, loc) }))
  const total = lines.reduce((a, l) => a + l.qty * unitPrice(l.item), 0)
  const units = lines.reduce((a, l) => a + l.qty, 0)
  const orderRef = useRef(null)
  const setQty = (id, n) => setCart(c => ({ ...c, [id]: Math.max(0, n) }))
  const bad = lines.filter(l => l.qty > l.avail)

  const place = async () => {
    const r = await call('place_pickup_order', { p: { location_id: loc, requested_date: date, notes: 'Pickup order from customer portal', lines: lines.map(l => ({ item_id: l.item.id, qty: l.qty })) } },
      { success: r => `Order ${r.id} placed — we'll have it ready for pickup`, showRipple: false })
    if (r) setCart({})
  }

  if (tab === 'orders') return (
    <Page title="My orders" subtitle={me?.name}>
      <Card>{myOrders.length === 0 ? <Empty icon="cart" title="No orders yet">Pick items above and place a pickup order — it will show here.</Empty> : <table className="tbl"><thead><tr><th>Order</th><th>Placed</th><th>Pickup at</th><th>Pickup date</th><th>Items</th><th>Status</th><th></th></tr></thead><tbody>
        {myOrders.map(s => <tr key={s.id}><td><b>{s.id}</b></td><td className="nowrap">{dt(s.order_date)}</td><td>{ix.locations.get(s.location_id)?.name}</td><td className="nowrap">{dfmt(s.requested_date)}</td>
          <td className="small">{(ix.linesBySale.get(s.id) || []).map(l => `${l.qty}× ${ix.items.get(l.item_id)?.name}`).join(', ')}</td>
          <td><StatusBadge status={s.status} /></td>
          <td>{s.status === 'placed' && s.channel === 'portal' && <Btn small kind="danger" onClick={() => call('cancel_sales_order', { p_id: s.id, p_reason: 'Cancelled by customer' }, { success: 'Order cancelled', showRipple: false })}>Cancel</Btn>}</td></tr>)}
      </tbody></table>}</Card>
    </Page>
  )

  return (
    <Page title={preview ? 'Customer portal (staff preview)' : `Hi${me ? ', ' + me.name.split(' ')[0] : ''} 👋`} subtitle="See what's in stock at our Gamarra store and warehouse, and order for pickup"
      how={preview ? <p>This is what a customer sees after signing up without a team code. Live stock comes from the same database as the ERP; placing an order creates a sales order (status Order Placed) that staff fulfil. Staff logins can't place portal orders.</p> : null}>
      <div className="pos-grid">
        <div>
          <Card><input placeholder="Search products…" value={q} onChange={e => setQ(e.target.value)} /></Card>
          <div className="shop">{products.map(i => { const n = cart[i.id] || 0; return (
            <div className={'product' + (n ? ' in-cart' : '')} key={i.id}>
              <div className="product-name"><Swatch color={i.color} /><b>{i.name}</b></div>
              <div className="es">{i.name_es}</div>
              <div className="product-price">{money(unitPrice(i))}</div>
              <div className="product-avail">{PICKUP.map(l => { const a = avail(i.id, l); return (
                <div key={l}><span title={ix.locations.get(l)?.name}>{SHORT[l] || ix.locations.get(l)?.name}</span>{a > 0 ? <Badge tone={a > 10 ? 'green' : 'amber'}>{a} available</Badge> : <Badge tone="red">out of stock</Badge>}</div>) })}</div>
              <div className="product-qty">{n === 0
                ? <button className="btn small" onClick={() => setQty(i.id, 1)}>+ Add</button>
                : <div className="stepper"><button className="btn small" onClick={() => setQty(i.id, n - 1)} aria-label="One less">−</button><b>{n}</b><button className="btn small" onClick={() => setQty(i.id, n + 1)} aria-label="One more">+</button></div>}</div>
            </div>) })}</div>
        </div>
        <div ref={orderRef} className="order-anchor"><Card title="Pickup order">
          <div className="form"><Field label="Pick up at" hint={ix.locations.get(loc)?.address}><select value={loc} onChange={e => setLoc(e.target.value)}>{PICKUP.map(l => <option key={l} value={l}>{ix.locations.get(l)?.name}</option>)}</select></Field>
          <Field label="Pickup date"><input type="date" min={todayLima()} value={date} onChange={e => setDate(e.target.value)} /></Field></div>
          {lines.length === 0 ? <p className="muted">Add products with +.</p> : <table className="tbl compact" style={{ marginTop: 10 }}><tbody>{lines.map(l => <tr key={l.item.id}><td>{l.qty}× {l.item.name}</td><td className={'num ' + (l.qty > l.avail ? 'neg' : '')}>{l.qty > l.avail ? `only ${l.avail}` : money(l.qty * unitPrice(l.item))}</td></tr>)}
            <tr className="total"><td>Total (pay at pickup, IGV incl.)</td><td className="num">{money(round(total, 2))}</td></tr></tbody></table>}
          {bad.length > 0 && <p className="error-text small">Some items aren't available at this location in that quantity.</p>}
          <div style={{ marginTop: 10 }}><Btn kind="primary" disabled={!lines.length || bad.length > 0 || preview} onClick={place}>Place pickup order</Btn></div>
          {preview && <p className="muted small" style={{ margin: '8px 0 0' }}>Preview only — ordering is turned off for staff logins.</p>}
        </Card></div>
      </div>
      {/* Phones: running total pinned to the bottom; "Review order" jumps to pickup place, date and the order button */}
      {units > 0 && <div className="pos-bar portal-bar">
        <div><b>{money(round(total, 2))}</b><span className="muted small">{units} item{units === 1 ? '' : 's'} · pay at pickup</span></div>
        <button className="btn primary" onClick={() => orderRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>Review order</button>
      </div>}
    </Page>
  )
}
