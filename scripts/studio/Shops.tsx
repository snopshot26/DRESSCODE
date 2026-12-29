import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Printer } from 'lucide-react'
import { byAsset } from '../../src/domain/catalog'
import { visible, type Stock } from '../../src/domain/market'
import { training } from '../training'
import { amend, figures, inventory, money, post, practice, type Scenario } from './data'
import { chooseJson, Demo, Files, Note, Reset, Save, Start, Stat } from './ui'

const stockState = (r: Stock, at: number) =>
  !r.quantity ? 'Out of stock' : visible(r, at) ? 'In stock' : 'Expired'
const filters = ['All statuses', 'In stock', 'Out of stock', 'Expired']
const size = 12
export function Shops() {
  const [s, set] = useState<Scenario>()
  const [now, time] = useState(Date.now),
    [filter, state] = useState(filters[0]),
    [q, query] = useState(''),
    [branch, pick] = useState(''),
    [page, go] = useState(0)
  const current = useRef<Scenario | undefined>(undefined)
  function apply(value?: Scenario) {
    set(value)
    current.current = value
    go(0)
    time(Date.now())
    if (!value) {
      query('')
      pick('')
      state(filters[0])
      window.scrollTo(0, 0)
    }
  }
  useEffect(() => {
    if (!s) return
    const tick = setInterval(() => time(Date.now()), 15000)
    return () => clearInterval(tick)
  }, [s])
  if (!s)
    return (
      <Start
        kicker="01 / Stores"
        title={
          <>
            Inventory
            <br />
            review
          </>
        }
        summary="Check stock by location, see when inventory expires, and review fees after refunds."
        action={
          <Files
            label="Check files"
            dark
            multiple
            accept=".csv,.json"
            help="Select the campaign JSON and the full inventory CSV together."
            load={async (files) => {
              const config = files.find((f) => /\.json$/i.test(f.name)),
                csv = files.find((f) => /\.csv$/i.test(f.name))
              if (!config || !csv || files.length !== 2)
                throw Error('Select one campaign JSON and one inventory CSV.')
              const [params, rows] = await Promise.all([config.text(), csv.text()])
              const parsed = inventory(chooseJson(params), rows)
              if (!current.current) apply(parsed)
            }}
          />
        }
        pieces={['coat', 'oxford', 'jeans', 'boots'].map((k) => byAsset[k])}
        demo={() => apply(practice(Date.now()))}
      />
    )
  const summary = figures(s, now)
  const example = training(now)
  const test = s.demo && s.campaign.id === 'preview' && s.campaign.partner === 'preview'
  const change = (f: (value: Scenario) => Scenario) => {
    if (!current.current || current.current.campaign !== s.campaign)
      throw Error('This review is already closed.')
    apply(f(current.current))
  }
  const selected = s.rows.filter(
    (r) =>
      (!branch || r.branch === branch) &&
      (filter === filters[0] || filter === stockState(r, now)) &&
      [r.title, r.district, r.city, r.store, r.size, r.variant]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  )
  const pages = Math.max(1, Math.ceil(selected.length / size)),
    index = Math.min(page, pages - 1)
  const paid = s.events.some((x) => x.order === example.payment.order && x.kind === 'paid'),
    refunded = s.events.some((x) => x.order === example.refund.order && x.kind === 'refund')
  return (
    <div className="report">
      <div className="heading">
        <div>
          <div className="eyebrow">01 / Stores</div>
          <h1>Inventory</h1>
          <p className="sub">
            {s.campaign.partner} · {s.campaign.id} · {summary.status}
          </p>
        </div>
        <div className="right">
          <Demo show={s.demo} />
          <Reset label="Close review" onReset={() => apply()} />
        </div>
      </div>
      <dl className="stats">
        <Stat
          n={summary.available}
          name="In stock"
          sub={'of ' + summary.total + ' variants across locations'}
        />
        <Stat n={summary.soldOut} name="Out of stock" />
        <Stat n={summary.expired} name="Expired" />
        <Stat n={summary.canShow} name="Eligible to display" sub="Before personal filters" />
      </dl>
      <div className="spread">
        <div>
          <div className="between">
            <h2>Inventory</h2>
            <span className="sub">Matches · {selected.length}</span>
          </div>
          <div className="filters">
            <input
              aria-label="Search inventory"
              type="search"
              placeholder="Item, size…"
              value={q}
              onChange={(e) => {
                query(e.target.value)
                go(0)
              }}
            />
            <select
              aria-label="Branch"
              value={branch}
              onChange={(e) => {
                pick(e.target.value)
                go(0)
              }}
            >
              <option value="">All locations</option>
              {s.campaign.branches.map((b) => (
                <option key={b} value={b}>
                  {b} · {s.rows.find((r) => r.branch === b)?.district || 'No stock'}
                </option>
              ))}
            </select>
            <select
              aria-label="Availability"
              value={filter}
              onChange={(e) => {
                state(e.target.value)
                go(0)
              }}
            >
              {filters.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </div>
          <ul className="stock">
            {selected.slice(index * size, (index + 1) * size).map((r) => (
              <li key={r.branch + '/' + r.variant}>
                <div className="product">
                  <b>
                    {r.title} · {r.size}
                  </b>
                  <small>
                    {r.city}, {r.district} · {r.branch}
                  </small>
                </div>
                <div className="stock-meta">
                  <span>
                    {r.price.toLocaleString('en-US')} {r.currency}
                  </span>
                  <small>Qty · {r.quantity}</small>
                </div>
                <small className={visible(r, now) ? 'ok' : 'bad'}>{stockState(r, now)}</small>
              </li>
            ))}
          </ul>
          {!selected.length && <Note>No variants match. Try different filters or search terms.</Note>}
          {pages > 1 && (
            <div className="pager">
              <button
                className="light"
                aria-label="Previous page"
                disabled={!index}
                onClick={() => go(index - 1)}
              >
                <ArrowLeft />
              </button>
              <span aria-live="polite">
                {index + 1} / {pages}
              </span>
              <button
                className="light"
                aria-label="Next page"
                disabled={index + 1 >= pages}
                onClick={() => go(index + 1)}
              >
                <ArrowRight />
              </button>
            </div>
          )}
          <div className="actions">
            <Files
              label="Update from CSV"
              accept=".csv"
              load={async ([f]) => {
                const csv = await f.text()
                change((x) => amend(x, csv))
                return 'Changes verified. Inventory updated in this window.'
              }}
            />
          </div>
          <small>
            Only the changes apply. Shoppers can’t see expired listings or inventory more than an hour
            old.
          </small>
        </div>
        <aside>
          <h2>Order reconciliation</h2>
          <dl className="lines">
            <div>
              <dt>Paid orders</dt>
              <dd>{summary.orders + summary.returns}</dd>
            </div>
            <div>
              <dt>Full refunds</dt>
              <dd>{summary.returns}</dd>
            </div>
            <div>
              <dt>Net orders</dt>
              <dd>{summary.orders}</dd>
            </div>
            <div>
              <dt>Sales</dt>
              <dd>{money(summary.turnover)}</dd>
            </div>
            <div>
              <dt>Fee per order</dt>
              <dd>{money(s.campaign.fee)}</dd>
            </div>
            <div>
              <dt>Budget</dt>
              <dd>{money(s.campaign.budget)}</dd>
            </div>
            <div>
              <dt>Remaining budget</dt>
              <dd>{money(summary.remaining)}</dd>
            </div>
          </dl>
          <div className="total" role="status">
            <span>Estimated charge</span>
            <strong>{money(summary.charge)}</strong>
          </div>
          <small>
            We count one payment per order. We don’t measure incremental sales or collect fees here.
          </small>
          {test ? (
            <div className="actions">
              <button
                className="solid"
                disabled={paid}
                onClick={() => change((x) => post(x, [example.payment]))}
              >
                {paid && <Check />}Record payment
              </button>
              <button
                className="light"
                disabled={!paid || refunded}
                onClick={() => change((x) => post(x, [example.refund]))}
              >
                Full refund
              </button>
              {paid && (
                <button className="text-link" onClick={() => apply({ ...s, events: [] })}>
                  Reset totals
                </button>
              )}
            </div>
          ) : (
            <div className="actions">
              <Files
                label="Load events"
                multiple
                accept=".json"
                help="Select one JSON file per payment or full refund. Studio processes payments first when you load both together."
                load={async (list) => {
                  const events = await Promise.all(
                    list.map(async (f) => chooseJson<{ kind?: string }>(await f.text())),
                  )
                  events.sort((a, b) => Number(a?.kind === 'refund') - Number(b?.kind === 'refund'))
                  change((x) => post(x, events))
                  return 'Events processed. Duplicates excluded.'
                }}
              />
            </div>
          )}
          {test && (
            <details>
              <summary>Store templates</summary>
              <div className="actions">
                <Save name="campaign.json" value={example.campaign}>
                  Campaign
                </Save>
                <Save csv name="inventory.csv" value={example.inventory}>
                  Inventory
                </Save>
                <Save csv name="delta.csv" value={example.delta}>
                  Changes
                </Save>
              </div>
              <small>
                Offers are off. Enter your store details and current dates before using these templates.
              </small>
            </details>
          )}
        </aside>
      </div>
      <div className="actions end">
        <Save name="dresscode-stock-summary.json" value={summary}>
          Download summary
        </Save>
        <button className="light" onClick={() => window.print()}>
          <Printer />
          Print summary
        </button>
      </div>
      <small>The printout includes the summary and the current page of inventory.</small>
    </div>
  )
}
