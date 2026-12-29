# Your first five minutes with Dress Code

For passkeys on desktop, open [localhost](http://localhost:4173/) or your configured HTTPS domain. Back up an existing guest wardrobe before changing addresses. Browser storage belongs to one origin. See **Account protection** and **Regional editions** in OPERATION.md.

## Open the app

**Computer.** Open [the local app](http://127.0.0.1:4173/). If the server is stopped, open a terminal in the prepared `DRESSCODE` directory and run `./start-dresscode.sh`. Extract the whole portable Linux x86-64 archive first. It includes Node.js and the built site. Leave the terminal open and press Ctrl+C to stop.

**Android.** Install the preview APK or open your hosted site in Chrome and install it from the menu. The APK includes the wardrobe, camera tools and models. To sign in and sync, open **Profile → Sign in or create account** and enter the trusted HTTPS address of your Dress Code server.

**iPhone.** Open your HTTPS site in Safari and choose Share → Add to Home Screen. The source project also includes an Xcode project. A signed IPA is unavailable.

`127.0.0.1` points to the device you're using. A phone cannot reach your computer through that address. Use a backup file to transfer a wardrobe without a shared server.

## Choose your first outfit

1. You can enter measurements now or skip this step. In **Ideas**, swipe right to like a look or left to skip it. Tap the heart counter to revisit favorites. Ratings leave your wardrobe unchanged.
2. Tap **Choose my items**. Try a sweater, trousers, shirt, loafers, white sneakers and Chelsea boots. A dress and matching shoes are enough to start. Choose things you have at home.
3. Tap **Build an outfit**. Enter a city in the weather bar or set the temperature and precipitation manually.
4. Open **Plans and weather** and describe your day. Try “Office in the morning, dinner tonight, walking for 40 minutes. I want to wear these trousers. Back by 9 pm.” Choose **Fill in from description** to review the fields or tap **Suggest an outfit** directly. If several items match, pick one or skip. The device parses the description and saves the selected conditions.
5. Tap the shoes in the collage. Swap them, pin your favorite pair or mark them for laundry. If nothing fits the conditions, read the explanation.
6. Tap **I'll wear this**. Later, open **Outfits → Diary**, confirm what you wore and rate your comfort. Each date has one entry. The heart saves favorites independently.

In manual weather mode, try “14° now, 10° later, rain.” A selected city forecast takes priority over the text. Switch to manual weather to override it.

## Add clothes at your own pace

In **Wardrobe**, choose an illustration, enter details manually or use **Add from photo**. Photograph one item at a time in diffuse light against a contrasting background. Select up to 12 JPEG, WebP or PNG photos, each up to 18 MiB. If several garments share a frame, try the suggested split or crop the draft.

Take consecutive shots of the front, back and details. Similar pictures with the same detected type and color may be grouped. Separate different garments or assign a missed view to the first frame. You can change the cover later or merge two saved cards. The first card supplies the description and status.

Check each name, category, background and color. Choosing a suggestion below a photo selects the type and marks the item for saving. Tap the image or name to make other changes. The bottom button shows how many items will be added. Confirm whether shoes suit rain or long walks. Adjust warmth and style, then copy the fabric composition from the label. You can crop manually or skip recognition.

Originals are processed locally. Confirmed items keep a smaller image. Saving drafts is optional. Drafts expire after a day and are cleared on the next open. If processing stops, select queued photos again.

In the browser, open the offline options under Profile to prepare the models. The first full download is about 109 MB. You can remove the models while keeping wardrobe photos. Browsers may reclaim storage when space runs low. Keep backups of important data.

## Try these next

- **Make your own outfit.** In Outfits, start with one piece, complete the look, swap a detail and name it. Export a PNG with your photos and title.
- **Exclude colors or fabrics.** In your style settings, choose unwanted colors, fits or materials such as wool and acrylic. Matching uses the material field. Require a known composition to exclude unlabeled items. Check the actual garment label.
- **Adjust warmth.** When confirming what you wore, indicate whether the shoes, upper layers or whole outfit felt too cold or hot. This affects similar days. Edit feedback in the diary.
- **Change direction.** Ask for a bolder, warmer or simpler look. Profile shows the current editorial suggestion when one applies. Hide it or return to your usual settings.
- **Check a purchase.** Start from an item or open **What’s missing?** in Outfits. Photograph the candidate in the fitting room and check combinations and similar pieces at home. Add it only if you decide to keep it.
- **Browse Baku.** Choose a piece below a favorite look or open **Map**. Use your location or drop a pin. Distances are straight lines. The stock filter shows products with published Wolt quantities. Check size, freshness and physical availability before traveling. Directions open Google Maps at the store coordinates.
- **Check fit.** Open **Profile → Sizes and measurements**. Enter your usual size, height and circumferences in centimeters. Compare with the specific model's chart. Adults can opt into an experimental estimate from two clothed photos. Verify with a tape measure before buying.

## Back up or transfer your wardrobe

A guest wardrobe stays in the current browser or installed app. Another browser, address or fresh installation may open an empty wardrobe. In **Profile → Data and privacy**, choose **Download backup** to save a JSON file containing photos, settings, measurements and diary entries. Keep it private. On another device, restore from the file after backing up the current wardrobe.

For sync, register on one server, optionally transfer guest data and sign in to the same server elsewhere. Store credentials in a password manager. The preview has no email recovery. If two devices disagree, download the local copy before choosing a version. Merging keeps additions from both devices, honors deletions and favors current edits when both devices changed an item. Without a common baseline, choose a version and check the backup separately.

If photos are missing, the items stay listed. Check the server connection or, for guests, find an export with the pictures. If the wardrobe fails to open, retry before restoring a guest file or the last account copy. Compare item, outfit and diary counts. Replacement can discard newer changes and temporary drafts.

Back up before uninstalling or clearing storage. Deleting an account requires password confirmation. Files you exported remain wherever you saved them.
