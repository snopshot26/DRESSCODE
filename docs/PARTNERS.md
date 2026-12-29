# Dress Code pilot operations

Use [Studio](STUDIO.md) offline to review inventory, sales, voluntary pilot reports and editorial editions. The server owner runs all write operations locally. There is no remote inventory editor. Users open partner offers explicitly from an item or **What’s missing?**. Daily outfit selection never reads the campaign table.

Run the tools from the same directory and with the same database settings as the server. The source command `npm run partner -- report preview` corresponds to `./runtime/node --env-file-if-exists=.env runtime/partner.mjs report preview` in portable Linux. The same convention applies to `edition.mjs` and `pilot.mjs`.

## How a suggestion is selected

The client checks stock only when the user opens the shopping view with offers enabled. It shows a sponsored item only after **Find in stores**. The server filters inventory by market. The client checks availability, expiration, size, district, category, budget and hidden campaigns. The wardrobe stays outside inventory requests.

For each distinct template the client tries its lowest-priced eligible variant. It drops near-duplicates and candidates that cannot form a new outfit. The score adds the strongest compatible outfit score, four points for each additional distinct look and one point per distinct owned piece used, capped at six pieces. Lower price breaks ties within the chosen currency. The score is a heuristic. Campaign fees, user gender, weight and community popularity have no influence.

The result shows one sponsored item and up to three combinations. Hiding a campaign does not automatically replace its offer. **Reset search** allows a new explicit search. The checkout link rechecks the variant against the feed. Inventory examples are for testing only.

## Comparing offers

Add optional CSV columns `brand`, `productCode`, `chestRange`, `waistRange` and `hipsRange`. Supply the brand's body measurements in centimeters for each size, for example `87-92`. Use a consistent product code across branches. Identical labels require both brand and product code. Other matches by template are alternatives. The client checks the same market, size system, size label and currency. Missing chart data may fall back to a previously saved size for that brand and garment category.

Watching a variant saves its current price under the member's profile. A lower price is shown in the app when a matching feed is loaded. Keep partner, branch and variant IDs stable. Hidden or unavailable offers are excluded. The combination counter checks up to 2,000 possible base looks and indicates when the result is partial.

## Regional inventory

Add optional `country` and `region` columns to the CSV. Use a two-letter country code and the region and city names shown in Map, for example `TR,Istanbul,Istanbul` for country, region and city. Use a distinct branch ID for each physical location across all countries for the same partner. Legacy files without country default to AZ. A row without a region is discoverable under **All regions**.

The unqualified stock endpoint returns AZN inventory in Azerbaijan. Clients can request `/api/stock?country=TR&region=Istanbul&currency=TRY`. The response includes filtered rows and a directory of available country, region and currency combinations. A budget applies to one currency at a time. The server still scans active campaign payloads on each request. Before a large rollout, index inventory by market and paginate responses. The current client validates up to 20,000 rows per response.

## Practice on an isolated database

For portable Linux, substitute `./runtime/node runtime/partner-example.mjs` for `npm run partner:example` and `./runtime/node runtime/partner.mjs` for `npm run partner --` in this exercise.

The example creates fresh dates and a disabled campaign. The subshell uses a separate database. Regenerating the example overwrites training files in `.local/operator-example`. Keep live files elsewhere.

```sh
npm run partner:example
(
  export DATABASE_URL="$PWD/.local/training-$$.sqlite"
  folder=.local/operator-example
  npm run partner -- inventory "$folder/campaign.json" "$folder/inventory.csv" full
  npm run partner -- inventory "$folder/campaign.json" "$folder/delta.csv" delta
  npm run partner -- event preview "$folder/sale.json"
  npm run partner -- event preview "$folder/sale.json"
  npm run partner -- event preview "$folder/return.json"
  npm run partner -- report preview
  npm run partner -- pause preview
)
```

The full file has 31 rows. The delta sets one quantity to zero. Submitting one sale twice earns a single 8 AZN fee. A full refund leaves one refund, zero net orders and zero fees. The example performs no external payments or invoicing.

## Connect a store

Agree on territory, currency, branch and variant IDs, refresh frequency, expiration, link domain, per-order fee and full refunds. Stock prices use the local currency. Campaign fees, budgets, sale events and reconciliation still use AZN. Convert settlement amounts outside the app using your agreed exchange rate. Give each campaign a separate ID. Confirm reuse rights and disclosure requirements for the launch.

Create a JSON object with `partner`, `id`, `start`, `end`, `budget`, `fee`, `enabled`, `branches` and `host`. Use ISO 8601 timestamps with time zones. Enter only the store domain in `host`. The `fee` is a fixed AZN amount per credited order. Start with `enabled: false`.

Prepare one UTF-8 CSV row per branch and variant. Use commas between columns, a decimal point in prices and this header.

```text
partner,branch,variant,store,address,district,city,asset,title,size,price,currency,quantity,observed,expires,link,campaign
```

| Fields | Required content |
| --- | --- |
| `partner`, `branch`, `variant`, `campaign` | Latin letters, digits, hyphens and underscores. A variant uniquely identifies model, color and size at the branch. |
| `store`, `address`, `district`, `city` | Display name, physical address, district and city. Partner search does not compute distance. |
| `asset`, `title` | Closest illustration in `public/wardrobe` without extension, such as `chinos`, and the real product name. The image is labeled as an example. Portable builds use `dist/wardrobe`. |
| `size` | Up to 16 characters including the size system when needed. Matching ignores case. |
| `price`, `currency`, `quantity` | Positive price, three-letter currency code and integer quantity. Zero hides the variant. |
| `observed`, `expires` | ISO 8601 check and expiry timestamps with time zones. Display lasts at most one hour from observation. |
| `link` | HTTPS on the agreed domain, with no embedded credentials. |

1. Run `npm run partner -- inventory campaign.json inventory.csv full`. Each file can contain up to 5,000 rows. The required first `full` load replaces the snapshot, removing absent rows. Later `delta` loads change only listed rows. Invalid dates, unknown illustrations, duplicates or domain changes in a delta fail before writing. The previous snapshot remains valid until expiry.
2. After review, enable the campaign in JSON and import fresh inventory. To stop it immediately, run `npm run partner -- pause ID`. Also set `enabled` to false in the next file to prevent reactivation.
3. On a phone, check city, district, size, price and time. If nothing appears, check for new compatible combinations, wardrobe duplicates, pins, color exclusions and expiry. Each view offers one model. Users can recheck freshness before following a link. There are no reservations.

**Reconciliation.** Run `npm run partner -- event ID event.json`. Provide `order` (a nonpersonal code), `campaign`, `kind` (`paid` or `refund`) and a positive `amount` in AZN. A full refund must follow payment. Repeated events with the same amount leave totals unchanged. Check `npm run partner -- report ID`. Placements stop when the remaining budget falls below one fee. Avoid overlapping active campaigns for the same variant and branch.

**Limits.** The device applies filters to approximate templates. Partners provide neither pattern measurements nor licensed product photos in the pilot. Check brand charts manually. Clicks and code matches alone cannot establish incremental sales. Reconciliation excludes partial refunds and does not replace accounting. The complete response must fit within 20,000 current rows.

## Editorial editions

```sh
npm run edition -- current
npm run edition -- example issue.json
npm run edition -- check issue.json
```

The example copies the starter edition. Set a new `version`, an `issued` date and rules. Give each rule a unique `id`, `title`, short `explanation`, `author`, verified `source`, `season` and inclusive `start` and `end` dates in YYYY-MM-DD format. Limit each tip to 28 days. Exercises make no claims about popularity.

- Choose `match` from `accent`, `layers`, `mono`, `repeat`, `contrast`, `line`, `quiet` or `pattern`. The `check` command describes the rule and shows an example.
- Use `cities` for city spellings, `contexts` for relevant occasions, `exclude` for exceptions and `requires` for required categories. Empty lists impose no restrictions. The first matching rule wins. Edition requests leave city and profile on the device.
- Test a control wardrobe and complete editorial review before `npm run edition -- publish issue.json`. Old versions remain available. Restore the initial version with `npm run edition -- activate studio-01`. Never reuse an edition ID.
- No server restart is needed. Clients check on open, hourly and after reconnecting. They retain the last valid version offline. Ordinary selection resumes after expiry. A tip can add at most five points in the bolder mode only.

## Research reports

Adults can opt in under **Profile → Data and privacy** and enter previous decision times in seconds for comparable days. Participants download their own report. The app never sends files automatically or uses third-party analytics.

Place consented reports alone in a separate directory. Run `npm run pilot -- reports 30`, replacing `reports` with that directory and `30` with the original enrollment. For each random code the tool prefers the longest period, then the most events. Keep only the newest export when edited reports tie.

The summary distinguishes intention, confirmed suggested outfits, personal modifications and missed days. Repeat decision medians exclude the first choice and intervals over 15 minutes. Expansion requires complete cohort data and a researcher’s check that days are comparable. Participant codes are separate from logins. Rejoining after withdrawal assigns a new code. Export after day 14 while the 30-day local log still includes the start.
