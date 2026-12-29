import { useMemo } from 'react'
import { useApp } from './controller'
import { comparisons, watchAlerts, sizeHint, newCombinations } from '../domain/buy'
import { stockKey, type Stock, type ShoppingFilters } from '../domain/market'
import type { Garment } from '../domain/model'
export function Potential({ garment }: { garment: Garment }) {
  const { v } = useApp()
  const { count, limited } = useMemo(() => newCombinations(v, garment), [v, garment])
  return (
    <p>
      {count}
      {limited ? '+' : ''} compatible base outfits with this item ·{' '}
      {limited ? 'first 2,000 combinations' : 'ready clothes and current requirements'}.{' '}
      {!count ? 'Check whether the purchase fills a real gap.' : ''}
    </p>
  )
}
type Props = { rows: Stock[]; now: number; openStore: (r: Stock) => Promise<void> }
export function Watches({ rows, now, openStore }: Props) {
  const { v, patch } = useApp()
  const watches = v.profile.watches ?? []
  const reductions = watchAlerts(v, rows, now)
  if (!watches.length) return null
  return (
    <section className="shop-note">
      <strong>Price watch · {watches.length}</strong>
      {reductions.map(({ row, was }) => (
        <p role="status" key={stockKey(row)}>
          Price dropped · {row.title} · {was} → {row.price} {row.currency}{' '}
          <button className="text-link" onClick={() => void openStore(row)}>
            Check with store
          </button>
        </p>
      ))}
      <details>
        <summary>Manage price alerts</summary>
        <p>Checks this market when you open or refresh the shop. No push notifications.</p>
        {watches.map((w) => (
          <p key={w.key}>
            {w.title} · {w.price} {w.currency}{' '}
            <button
              className="text-link"
              onClick={() =>
                patch((s) => ({
                  ...s,
                  profile: { ...s.profile, watches: s.profile.watches?.filter((i) => i.key !== w.key) },
                }))
              }
            >
              Stop watching
            </button>
          </p>
        ))}
      </details>
    </section>
  )
}
export function Compare({
  rows,
  now,
  openStore,
  offer,
  filters,
}: Props & { offer: Stock; filters: ShoppingFilters }) {
  const { v, patch } = useApp()
  const matches = comparisons(v, rows, offer, filters, now)
  const watches = v.profile.watches ?? []
  return (
    <details className="more-fields">
      <summary>Compare prices & watch offers</summary>
      <p>
        Same currency and size label. Similar items can differ in fabric or fit. Only listings with
        matching brand and product codes are labeled identical.
      </p>
      {matches.map(({ row, exact }) => {
        const key = stockKey(row),
          watching = watches.some((w) => w.key === key)
        return (
          <div key={key} className="dc-panel">
            <strong>
              {row.store} · {row.price} {row.currency}
            </strong>
            <p>
              {row.brand} {row.title} · {row.size} · {exact ? 'Same product code' : 'Similar style'}
              <br />
              {sizeHint(v, row)}
            </p>
            <button className="text-link" onClick={() => void openStore(row)}>
              Check with store
            </button>{' '}
            <button
              disabled={watching || watches.length >= 50}
              className="outline"
              onClick={() =>
                patch((s) => ({
                  ...s,
                  profile: {
                    ...s.profile,
                    watches: [
                      ...(s.profile.watches ?? []),
                      {
                        key,
                        country: row.country ?? 'AZ',
                        region: row.region,
                        title: row.title,
                        currency: row.currency,
                        price: row.price,
                      },
                    ],
                  },
                }))
              }
            >
              {watching ? 'Watching' : 'Watch price'}
            </button>
          </div>
        )
      })}
    </details>
  )
}
