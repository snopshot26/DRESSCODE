# Dress Code recognition and data sources

Built releases and the offline source archive include both models and precomputed vectors. Git contains the smaller model and vectors. On first use, `npm run assets:check` retrieves the missing CLIP file from Hugging Face and verifies its checksum. Development and build scripts run the check automatically.

Normal use needs no Python, external AI key or cloud image classifier. Guest wardrobes stay on the device. With an account, the sync server receives confirmed items and reduced photos.

## From photo to wardrobe

1. Check file contents. Web uploads accept up to 12 JPEG, PNG or WebP files per batch. Each file must fit within 18 MiB, 32 megapixels and 12,000 pixels on the longest side. Undersized and unreadable files have separate errors.
2. Decode and reduce the longest side to 1,000 pixels. Edge comparison helps with solid backgrounds. U²-Netp processes a 320 × 320 input and produces a foreground mask. Several large regions can prompt separate crops. Two similarly sized shoes or socks usually stay together.
3. Fit the image onto white at 224 × 224. Compare the CLIP image vector with precomputed text vectors for 32 garments and four fallback classes for unrelated or ambiguous images. Similarity scores do not express probabilities.
4. Estimate color independently from transparency, saturation and hue. When the background remains, favor the center. On a cutout, include edges such as a sandal upper around a contrasting insole.
5. Show an editable draft. Change the name, color, category and restrictions, restore the background, crop or choose a similar garment. Confirm fabric, waterproofing and walking comfort yourself. Manual entry works without the models.
6. Save a smaller, re-encoded image. Temporary draft storage is optional. Archive-only imports keep the processed photo and remain ineligible for new recommendations until restored. Both archived and active items sync with a signed-in account. Unconfirmed originals stay out of the wardrobe API. Inspect the crop for stray background before saving.

Browsers and iOS use a Web Worker. Android uses LocalVision and [ONNX Runtime Java](https://onnxruntime.ai/docs/api/java/ai/onnxruntime/OrtEnvironment.html). WebAssembly remains bundled. Prepare browser models for offline use in Profile. Weights, WASM and vectors total about 109 MB. Mobile builds include them.

## Fitting room

The fitting background is separate from wardrobe photos. Selecting a photo displays a local preview. Only **Auto-align outfit** runs silhouette extraction. The same local mask pipeline used for measurements checks a front-facing outline and locates the chest and hips. The projection accounts for unused space around a photo in the 3:4 frame. Garment category and body proportions determine the initial position and size of each layer. Adjust the layers by hand when the silhouette is unclear. Closing the fitting room discards its background and placement data. This feature makes no size or fit prediction.

## Assets and attribution

| File | Source and purpose |
| --- | --- |
| `public/models/clip-vision.onnx` | [CLIP ViT-B/32 ONNX visual encoder](https://huggingface.co/Xenova/clip-vit-base-patch32/blob/main/onnx/vision_model_quantized.onnx), 89,117,001 bytes. [Original OpenAI project](https://github.com/openai/CLIP) |
| `public/models/u2netp.onnx` | Compact [U²-Net](https://github.com/xuebinqin/U-2-Net), 4,574,861 bytes. [rembg release](https://github.com/danielgatis/rembg/releases/tag/v0.0.0) and [loader checksum](https://raw.githubusercontent.com/danielgatis/rembg/main/rembg/sessions/u2netp.py) |
| `public/models/labels.json` | 36 vectors of 512 components, 75,541 bytes. Prompts live in `scripts/clip-labels.py`. |
| `ort-wasm-simd-threaded.wasm` | Single-thread use of the `onnxruntime-web` module, 14,848,852 bytes. |
| `public/cities.json` | 34,313 [GeoNames](https://www.geonames.org/export/) records with names, time zones and city centers rounded to hundredths of a degree. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/wardrobe` | 32 transparent illustrations. See [image preparation](IMAGERY.md). These examples cannot establish what a store item looks like. |
| `public/licenses.txt` | Notices and licenses for Manrope, Prata, models and libraries. Regenerate with `npm run notices`. |

City lookup runs locally by name. Forecast requests use rounded city centers. Hourly conditions account for return time, precipitation and wind. See [Open-Meteo plans](https://open-meteo.com/en/pricing) and [configuration](OPERATION.md). Store requests exclude photos and measurements. Filters run locally.

## Verifying and replacing models

`npm run assets:check` verifies model, city and vector checksums, WASM availability and 32 readable images. Install Playwright Chromium and run `npm run benchmark:vision` to process 32 plain-background control pictures with the actual import worker. See `.local/vision-benchmark.json` for results. Independent photos across devices, angles and backgrounds are still needed to estimate real-world accuracy.

The [saved comparison](vision-benchmark.json) used the same 32 illustrations before and after color and suggestion changes. Color matches rose from 19 to 29. Category matched in 30 cases, first choice in 22 and top three in 30. The last run suggested no false shoe splits. Producing a mask establishes processing success. Boundary quality requires separate annotations.

To extend the precomputed vocabulary, place the [matching CLIP text model and tokenizer](https://huggingface.co/Xenova/clip-vit-base-patch32/tree/main) at `.local/clip-text.onnx` and `.local/tokenizer.json`. Preparation used Python 3.12, numpy 2.5.5, onnxruntime 1.32.0 and tokenizers 0.21.4. Running `python scripts/clip-labels.py` overwrites `labels.json`. After changing labels or weights, verify inputs, checksums, sizes in `src/storage/offline.ts` and cache updates in `vite.config.ts` and the app. A replacement at the old URL can leave browsers with stale bytes.

To rebuild city data, unpack `cities15000.txt` as `.local/cities.txt` and run `node scripts/cities.mjs`. Review multiple countries and duplicate names before changing checksums.

## Optional measurement experiment

Adults can provide height and two clothed photos, front and side. The device extracts silhouettes. Adjust the cross-section height and use width and depth at that level as ellipse axes for a rough circumference. Photos stay out of the wardrobe, exports and sync. Only confirmed numbers persist. Usual sizes, tape measurements and product charts work without photos.

Posture, loose clothing, optics and camera angle affect estimates. Synthetic contours cannot establish accuracy on people. Dress Code does not infer age, weight, attractiveness or personal traits from images.

## Regional directory

The first-level administrative index uses [GeoNames](https://download.geonames.org/export/dump/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Place `cities15000.zip` and `admin1CodesASCII.txt` from the same export in one directory. Run `python scripts/regions.py PATH_TO_DIRECTORY` from the source root. The index follows the exact order of `public/cities.json`. Rebuild it whenever the city list changes, inspect unmatched rows and update the expected digest in `scripts/check-assets.mjs`. Ambiguous or missing matches appear under **Other areas**.
