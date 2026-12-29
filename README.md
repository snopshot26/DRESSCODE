# Dress Code

**What can I wear today from clothes I already own?** Pick a few items or photograph them, describe your day and check the weather. Tap a piece to swap it, save a look and come back tonight to record what you wore.

![Today in a desktop browser](docs/screens/web.png)

## Wardrobe studio

Open **Outfits → Studio**. The week planner uses the clothes you own, an occasion for each day and the conditions you enter. Save open days to the diary and use the next-week arrow to review them. **Travel capsule** favors reuse and builds a packing checklist. **Laundry** excludes scheduled pieces from that day forward until you mark them clean. **Style DNA** summarizes style votes, favorite colors, actual wears, cost per wear and possible duplicates. Add a purchase price and currency under **Fit, size and other details**.

**Local fashion** opens a separate edition for the saved weather city. Use a one-time location lookup or search for another city. Archived runway reporting, dated editorial tips, optional community color counts and personal suggestions have separate labels. The on-device language model can expand the report in supported browsers with an installed model. The written stylist works without it. Read [how the local edition works](docs/OPERATION.md#regional-editions).

- **Ask stylist** keeps the occasion as you refine a look. Ask for a warmer outfit or another fabric. Pick a color from a photo locally and choose whether to remember your palette. Recording a recommended look as worn helps rank future suggestions in similar weather.
- **Fashion atlas** compares up to three cities. Use the weekly recap, inspect regional samples and plan for a destination with your own weather and venue details. The atlas labels dated editorial material separately from member data. It withholds projections until there is enough history.

## Sharing and shopping

- In **Friends, private sharing & polls**, share your member code, approve followers and hold a seven-day vote between two illustrated looks. Mutual followers can message and exchange a small selection of illustrated clothes. The server can read messages. Members can organize inspiration into private collections and see verified stylist badges.
- Under a requested offer, open **Compare prices & watch offers**. Review sizing evidence, possible duplicates and combinations before buying. Price drops appear when you revisit the relevant market. Inventory comes from participating stores.

- Save an outfit with the heart in **Today**. Open **Outfits → Community → Share a favorite** and check the illustration. Only **Publish to community** shares it with other accounts on this server. Other members see template illustrations, colors and a generated alias. Photos, login, measurements, personal titles and notes stay out of the feed.
- **Try this look** opens the member’s illustrations in your own fitting room. Your wardrobe is unchanged.
- Rate another member’s outfit from one to five stars. Change your rating or use **Clear rating**. **Follow** adds a creator to **Following**. Bookmarks are private to the signed-in account. **My posts → Remove** withdraws a shared copy and removes its ratings and bookmarks. Editing or deleting the original favorite does not withdraw a shared copy.
- **Community profile, activity & safety** controls bio visibility, discovery, activity notifications and unblocking. Listed profiles can appear in **For you**. Published looks enter a weekly ranking. Open **Discuss, remix & report** to comment, react, propose a variation, find similar pieces in your own wardrobe, report a problem or block a member.
- Enter a test purchase’s price and currency to request a lower-priced item in the same category and currency. Partner availability depends on the inventory feed.
- Open **Outfits → What’s missing? → Nearby stores** to check partner inventory. **Find in stores** requests one labeled recommendation with compatible looks from your own wardrobe. Hide an unwanted offer or turn off **Show offers**. Partner inventory and community ratings never enter the daily stylist.

## Protect an account

Open **Profile → Account and sign out → Security and devices**. Save the one-time recovery code before enabling the platform passkey. Login then requires the password and a device check. A device may use biometrics or a PIN. Use **Profile → Data and privacy → Encrypted backup** for a password-protected export. Plain JSON exports remain available. Server-side vault encryption needs a separately managed key. See [operator settings](docs/OPERATION.md#account-protection).

**Enable end-to-end encryption** protects a signed-in wardrobe with a separate passphrase. Keep it safe. Resetting the account password cannot recover it. The server still handles social data. Optional login emails and paid, consent-based photo rendering require operator configuration. See [security and deployment checks](docs/SECURITY-READINESS.md).

## Open Dress Code

- **Windows x64.** Extract the entire portable ZIP into your user folder, run `start-dresscode.cmd` and open [Dress Code](http://localhost:4173/) for passkeys. Existing users should back up guest data before switching from 127.0.0.1 because browser storage is separate. The ZIP includes Node.js and both vision models.
- **Linux.** Open [the local app](http://127.0.0.1:4173/). If the server is off, run `./start-dresscode.sh` from the prepared project root. Extract the full portable Linux x86-64 archive first. It includes Node.js. For a fresh checkout, follow the development instructions below.
- **Android.** Install the preview APK if supplied. Camera tools, wardrobe and recognition work offline. Signing in on another device requires a shared server.
- **iPhone and iPad.** Open the [Xcode project on a Mac](docs/IOS.md). The separate Xcode archive includes the built interface, resources and local plugins.
- **Mobile browser.** Add your HTTPS site to the home screen. The address `127.0.0.1` always points to the current device. Starting the server locally keeps it private to your computer.

[First five minutes](docs/LAUNCH.md) · [Operations and builds](docs/OPERATION.md) · [Checks and limits](docs/PROGRESS.md) · [Models and data](docs/MODELS.md) · [Operator guide](docs/PARTNERS.md) · [Studio](docs/STUDIO.md) · [QA report](docs/qa-2026-12-29/README.md)

The build machine uses `delivery` for separate artifacts such as `DRESSCODE-android.apk`, `DRESSCODE-iOS-Xcode.zip`, `DRESSCODE-linux-x64.tar.gz`, `DRESSCODE-windows-x64.zip`, `DRESSCODE-studio.html` and `DRESSCODE-source.zip`. The English walkthrough is available as `DRESSCODE-demo.webm`. Binary builds are separate from the source archive. Verify distributed files against their matching `SHA256SUMS`.

## Start with an empty wardrobe

- In **Profile → Sizes and measurements**, enter height in centimeters, weight in kilograms and gender if you wish. The two-photo tool uses your stated height to estimate chest, waist and hips. It cannot determine height, weight or gender from a photo. Signed-in profiles sync with the account. Community members never receive these fields.
- In **Ideas**, browse 152 combinations made from 32 illustrations. Swipe, use the buttons or press arrow keys with the collage focused. Ratings influence future suggestions without adding clothes to your wardrobe.
- In **Wardrobe**, import up to 12 photos. Shoot each item's angles consecutively and review groups before confirming. Later, add a view, change a cover or merge saved cards.
- **Add to wardrobe** saves the selected items for future suggestions. To store them without using them in new suggestions, turn on **Save to archive only** before confirming. Use **Wardrobe → View archive → Restore from archive** to enable suggestions later. Both options store the edited photos locally for guests and sync them for signed-in accounts. **Save drafts** is optional and local. Drafts never enter suggestions.
- **Save and style this item** appears when you confirm a single garment with no existing pins. Check its suggested type and colors first. The saved piece is pinned in **Today**. A complete outfit needs compatible pieces in your wardrobe, including shoes. Recent ratings of pieces worn together can change their ranking for similar plans and temperatures.
- **Try on this look** opens a rotating 3D silhouette and a photo board. Enter measurements in your profile to adjust the silhouette. In **Photo try-on**, load an optional clothed photo, choose **Auto-align outfit** for a first placement based on your outline or drag and resize each layer yourself. Use **Undo alignment** to restore the previous placement. The background stays in memory until you close the panel. The avatar uses simplified shapes and solid colors. Neither preview predicts physical fit.
- **Map** lets you choose a country, region and city from the offline directory. Outside Baku, open an external Google Maps search or request partner offers. A directory entry does not imply store coverage. Baku has five mapped storefronts. Start from a look or place a pin, choose a category and filter for published quantities. Check availability with the store before traveling.

## Try a morning routine

1. On **Today**, tap **Choose my items**. Try a sweater, shirt, jeans, trousers, bomber jacket, white sneakers and Chelsea boots. Tap **Build an outfit**.
2. Choose a city from the weather bar. Offline, enter conditions manually in **Plans and weather**.
3. Describe your plans. Try “Office this morning, dinner tonight. I want jeans. Walking 40 minutes, back by 9 pm.” Tap **Suggest an outfit**.
4. Tap the shoes and try a swap or pin the pair. Select **I'll wear this**. Later, confirm wear in **Outfits → Diary**. You can also favorite a look and download a PNG.
5. Add a shirt photo in **Wardrobe**. Check the name, color, fit and weather suitability. New photos appear in your wardrobe after confirmation.

<p>
<img src="docs/screens/mobile.png" alt="A suggested outfit on mobile" width="29%">
<img src="docs/screens/closet.png" alt="Wardrobe search and filters" width="29%">
<img src="docs/screens/baku.png" alt="Nearby stores in Baku" width="29%">
</p>

## Features

| Area | What you can do |
| --- | --- |
| Wardrobe | Start with 32 illustrations, use a form or import photos with background removal, cropping and type and color suggestions. Search, filter, favorite, archive or mark laundry. |
| Daily choice | Combine one or two occasions, walking time, return time, dress code, fit, color and fabric restrictions with manual or hourly weather. Compare up to three explained options. |
| Styling | Pin, swap, undo, skip for today or complete an outfit by hand. Record warmth separately for shoes and upper layers. Export a personal PNG. |
| Fit | Compare optional measurements with an individual product chart or try experimental two-view estimation. |
| Community | Preview and publish illustrated favorites, follow stylists, rate outfits and save bookmarks. |
| Shopping | Check a purchase by photo without adding it. Filter by country, region, currency, city, district, budget and size. Paid placements are labeled. |
| Editorial | Try optional styling exercises with version, date, region and disable controls. There is no external popularity feed. |
| Data | Use guest mode, export and restore JSON, sync accounts, reconcile offline changes, delete profiles or opt into a separate pilot report. |
| Platforms | React, TypeScript, Vite, PWA and Capacitor. Fastify with SQLite or PostgreSQL. ONNX Runtime in a browser worker and native Android module. |

## Studio for teams

Open `DRESSCODE-studio.html` offline to check stock and full refunds, draft editions and summarize voluntary pilot reports. The samples are fictional. Download your work before closing the tab. The operator publishes separately.

[Studio preview](docs/screens/studio.png) · [Studio instructions](docs/STUDIO.md)

## Development

Use Node.js 24 and npm. After cloning, the first `npm run dev` or `npm run build` downloads the [89 MB CLIP model](https://huggingface.co/Xenova/clip-vit-base-patch32/tree/6b7c523703ae26e39be4b03774966f8571c7f523/onnx) from Hugging Face and verifies SHA-256. Subsequent runs reuse the local file. Recognition runs on the device.

```sh
npm ci --include=dev
npm run build
npm start
```

Use `npm run dev` for live reload. Run `npm run lint` and `npm test`. Build and install Playwright browsers before `npm run test:e2e` and `npm run test:visual`. The latter checks three screenshots. Run `npm run studio:build` and `npm run studio:check -- --all` for Studio. See [operations](docs/OPERATION.md) for release and mobile commands.

- `src/domain` contains data contracts, matching, conditions and metrics.
- `src/vision` handles local photos. `src/storage` handles persistence, offline access and sync.
- `src/components` and `src/styles` contain screens, dialogs and responsive typography.
- `server` handles accounts, revisions, weather, partner data and deletion.
- `android` and `ios` hold mobile projects. `npm run mobile:sync` fills generated content.
- `scripts` contains operator, data and packaging tools. `tests` covers domain logic, server, storage and UI.

## Preview limits

Baku stores need connectivity. Public Wolt stock describes orders through that service. Only store data can confirm physical branch availability. The preview includes no advertising agreements. Personal styling works independently of shopping.

Local body measurement scans discard raw photos. A separate optional render sends the selected adult photo and garment to FASHN after explicit consent. Check experimental estimates with a tape measure. The app does not infer age or weight. Local rules interpret English day descriptions. No hosted chatbot or external photo classifier is required.

Read the [product plan](PLAN.md) or open its [offline HTML edition](DRESSCODE.html). The HTML file is a reading copy. Start the server to use the app.
