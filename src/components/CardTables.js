// Phones: every data table (class "tbl" with a header row) is shown as a stack of cards instead of a
// squeezed table. CSS does the layout (styles.css, "phone cards"); this copies each column heading
// onto its cells as data-label so a card can show "Status  Order Placed" without any page changes.
import { useEffect } from 'react'

function labelTables(root) {
  for (const table of root.querySelectorAll('table.tbl')) {
    const head = table.tHead?.rows[0]
    if (!head) continue
    table.classList.add('cardify')
    const labels = []
    for (const th of head.cells) {
      // a heading with two parts (e.g. "LOC01" + "Fabric & Trims") reads "LOC01 · Fabric & Trims"
      const text = [...th.childNodes].map(n => n.textContent.trim()).filter(Boolean).join(' · ')
      for (let k = 0; k < (th.colSpan || 1); k++) labels.push(text)
    }
    for (const body of table.tBodies) for (const tr of body.rows) {
      let col = 0
      for (const td of tr.cells) {
        const label = labels[col] || ''
        if (td.dataset.label !== label) td.dataset.label = label
        col += td.colSpan || 1
      }
    }
  }
}

export function useCardTables() {
  useEffect(() => {
    let frame = 0
    const run = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => labelTables(document.body)) }
    run()
    const obs = new MutationObserver(run)          // tables re-render as data changes; relabel on the next frame
    obs.observe(document.body, { childList: true, subtree: true })
    return () => { obs.disconnect(); cancelAnimationFrame(frame) }
  }, [])
}
