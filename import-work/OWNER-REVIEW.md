# PawnNest bulk image import — owner review

Batch: `pawnest-image-import-2026-12-22`  
Generated: 2026-12-22T08:14:58.765Z  
Operator: existing Admin session (rkinfinity.official@gmail.com, role admin) through RLS-protected tables and the `catalog-images` bucket. No service-role key was used for product/image writes.

## Result

- Source images processed: **24 / 24** (every filename is in `import-work/manifest.json` and `import-work/manifest.csv`).
- Product drafts prepared: **11** — all saved as **Draft**, with placeholder price **0** and no stock row; nothing was published.
- Product images uploaded and linked: **17** (all public URLs reachable).
- Live-animal photos excluded and awaiting confirmation: **7** (not created as products).
- Exact byte-duplicate images: **0** groups.
- Failures: **0**. None.
- Existing products overwritten: **0**. Existing images deleted: **0**.

## Categories

The Supabase `categories` table was empty at the start. I seeded only the four existing PawNest storefront categories needed for these products, using the Admin session:
- `cages-habitats` — Cages & Habitats
- `food-nutrition` — Food & Nutrition
- `toys-enrichment` — Toys & Enrichment
- `accessories` — Pet Accessories
- These category rows were inserted on the initial import run and were already present on the retry run.

## Drafts ready for owner review

Each product below is a complete Draft record with English/Arabic titles, short and full descriptions, specs, SEO title/description, category link and image alt text. Price is **0 (not set)** and **actual stock quantity is not set**.

### Colourful Bird Seed & Cereal Mix — خلطة بذور وحبوب ملونة للطيور
- Product ID: `colourful-bird-seed-cereal-mix` | SKU: `PN-SEED-COLOUR-01`
- Category: `food-nutrition` | Status: **draft** | Price: 0 (placeholder; owner must enter actual price)
- Images: 2/2 (`only_keep_one_product_pack_23f2c12c.jpg`, `Create_plain_political_packet_24053201.jpg`)
- Result: draft-ready-for-owner-review
- Owner input needed:
  - Actual price (saved as 0 in Draft)
  - Actual stock quantity
  - Net weight and full ingredients list
  - Origin/manufacturer and any claims to verify
  - Photo #1 also shows the plain seed mix; it is used once in this gallery to avoid a duplicate upload

### Classic Bird Seed & Sunflower Mix — خلطة بذور وعباد الشمس الكلاسيكية للطيور
- Product ID: `classic-bird-seed-sunflower-mix` | SKU: `PN-SEED-PLAIN-01`
- Category: `food-nutrition` | Status: **draft** | Price: 0 (placeholder; owner must enter actual price)
- Images: 1/1 (`Keep_right_side_product_pack_7324ee8e.jpg`)
- Result: draft-ready-for-owner-review
- Owner input needed:
  - Actual price (saved as 0 in Draft)
  - Actual stock quantity
  - Net weight and full ingredients list
  - Origin/manufacturer and any claims to verify

### Teal Metal Bird Cage with Wooden Perches — قفص طيور معدني باللون الأزرق المخضر مع مجاثم خشبية
- Product ID: `teal-metal-bird-cage-wood-perches` | SKU: `PN-CAGE-TEAL-01`
- Category: `cages-habitats` | Status: **draft** | Price: 0 (placeholder; owner must enter actual price)
- Images: 2/2 (`Photographing_luxury_bird_cage_f…_3c0d8e94.jpg`, `Photographing_luxury_bird_cage_f…_814413d0.jpg`)
- Result: draft-ready-for-owner-review
- Owner input needed:
  - Actual price (saved as 0 in Draft)
  - Actual stock quantity
  - Confirm whether metal cups or clear feeders are supplied; photos differ
  - Dimensions, exact frame material/finish, bar spacing and origin
  - Confirm whether the two photos are the same sellable model

### Gold Bird Cage with White Top Hood & Water Bottle — قفص طيور ذهبي مع غطاء علوي أبيض وزجاجة ماء
- Product ID: `gold-hooded-bird-cage-water-bottle` | SKU: `PN-CAGE-GOLD-HOOD-01`
- Category: `cages-habitats` | Status: **draft** | Price: 0 (placeholder; owner must enter actual price)
- Images: 2/2 (`Photographing_luxury_pet_product_93e165a8.jpg`, `Photographing_luxury_pet_product_a1c749dc.jpg`)
- Result: draft-ready-for-owner-review
- Owner input needed:
  - Actual price (saved as 0 in Draft)
  - Actual stock quantity
  - Confirm whether photos #6 and #8 are the same model (proportions/feeders differ)
  - Dimensions, exact frame material/finish and origin
  - Confirm function/details of the white top hood

### Large Dark Grey Play-Top Bird Cage — قفص طيور كبير داكن مع منطقة لعب علوية
- Product ID: `large-dark-grey-play-top-bird-cage` | SKU: `PN-CAGE-PLAYTOP-01`
- Category: `cages-habitats` | Status: **draft** | Price: 0 (placeholder; owner must enter actual price)
- Images: 1/1 (`Photographing_luxury_pet_products_d1edb243.jpg`)
- Result: draft-ready-for-owner-review
- Owner input needed:
  - Actual price (saved as 0 in Draft)
  - Actual stock quantity
  - External dimensions, bar spacing, exact frame material/finish and origin
  - Confirm all included accessories and suitable bird sizes

### Gold Square Bird Cage with Wooden Perch — قفص طيور مربع ذهبي مع مجثم خشبي
- Product ID: `gold-square-bird-cage-wood-perch` | SKU: `PN-CAGE-GOLD-SQ-01`
- Category: `cages-habitats` | Status: **draft** | Price: 0 (placeholder; owner must enter actual price)
- Images: 1/1 (`remove_water_from_cage_a2065ba4.jpg`)
- Result: draft-ready-for-owner-review
- Owner input needed:
  - Actual price (saved as 0 in Draft)
  - Actual stock quantity
  - External dimensions, bar spacing, exact frame material/finish and origin
  - Confirm whether this is a separate model from the gold hooded cage

### Colourful Wooden Block Hanging Bird Toy with Bells — لعبة طيور معلقة من مكعبات خشبية ملونة مع أجراس
- Product ID: `colourful-wooden-block-hanging-bird-toy` | SKU: `PN-TOY-BLOCK-01`
- Category: `toys-enrichment` | Status: **draft** | Price: 0 (placeholder; owner must enter actual price)
- Images: 2/2 (`Photographing_luxury_pet_product…_73845068.jpg`, `Photographing_luxury_pet_product…_fd2aca68.jpg`)
- Result: draft-ready-for-owner-review
- Owner input needed:
  - Actual price (saved as 0 in Draft)
  - Actual stock quantity
  - Confirm whether photos #16 and #19 show one supplied design, assorted styles, or two separate products
  - Dimensions, exact wood type, dye/finish safety and origin

### Parrot Play Stand with Rectangular Tray & Coconut Toys — منصة لعب للببغاوات بصينية مستطيلة وألعاب جوز الهند
- Product ID: `rectangular-tray-parrot-play-stand` | SKU: `PN-STAND-RECT-01`
- Category: `cages-habitats` | Status: **draft** | Price: 0 (placeholder; owner must enter actual price)
- Images: 1/1 (`Photographing_luxury_pet_product…_a2d43493.jpg`)
- Result: draft-ready-for-owner-review
- Owner input needed:
  - Actual price (saved as 0 in Draft)
  - Actual stock quantity
  - Confirm the live macaw is not included in the sale
  - Dimensions, wood type, finish safety and origin
  - Confirm included accessories and whether stand is for indoor use

### Parrot Play Stand with Round Tray & Two Bowls — منصة لعب للببغاوات بصينية دائرية وأوعية اثنتين
- Product ID: `round-tray-parrot-play-stand` | SKU: `PN-STAND-ROUND-01`
- Category: `cages-habitats` | Status: **draft** | Price: 0 (placeholder; owner must enter actual price)
- Images: 1/1 (`Photographing_luxury_pet_product…_d2082505.jpg`)
- Result: draft-ready-for-owner-review
- Owner input needed:
  - Actual price (saved as 0 in Draft)
  - Actual stock quantity
  - Confirm the live macaw is not included in the sale
  - Dimensions, wood type, finish safety and origin
  - Confirm included accessories and whether stand is for indoor use

### Engraved Metal Bird Leg Bands (Custom Numbered) — حلقات أرجل طيور معدنية محفورة (مرقمة حسب الطلب)
- Product ID: `engraved-metal-bird-leg-bands` | SKU: `PN-BAND-ENGRAVED-01`
- Category: `accessories` | Status: **draft** | Price: 0 (placeholder; owner must enter actual price)
- Images: 3/3 (`Photographing_luxury_pet_product_fad0a672.jpg`, `Photographing_luxury_pet_product_bbf5b484.jpg`, `Product_photographer_editing_pet…_74fc72a4.jpg`)
- Result: draft-ready-for-owner-review
- Owner input needed:
  - Actual price (saved as 0 in Draft)
  - Actual stock quantity
  - Pack quantity (single ring or set)
  - Available diameters/sizes and species fit
  - Exact material, engraving options, origin/manufacturer
  - Confirm the Arabic wording is correct for your business and whether custom text is offered

### Royal Canin Kitten Dry Food 4 kg — طعام جاف للقطط الصغيرة رويال كانين 4 كجم
- Product ID: `royal-canin-kitten-dry-food-4kg` | SKU: `PN-FOOD-RC-KITTEN-4KG`
- Category: `food-nutrition` | Status: **draft** | Price: 0 (placeholder; owner must enter actual price)
- Images: 1/1 (`Photographing_luxury_pet_product_9734c0a1.jpg`)
- Result: draft-ready-for-owner-review
- Owner input needed:
  - Actual price (saved as 0 in Draft)
  - Actual stock quantity
  - Confirm product authenticity, importer/supplier, batch details and expiry
  - Confirm all pack/label claims and nutrition information from the physical pack
  - Confirm this cat product belongs in the PawNest catalogue and its species filters

## Excluded — live-animal photos (owner confirmation needed)

These photos show live birds. They were **not** saved as products because live-animal listings need owner confirmation and any required permits/health documentation.

- `Photographing_luxury_pet_product_09b06a97.jpg`, `Photographing_luxury_pet_product_c9ce3bb0.jpg`, `Photographing_luxury_pet_products_aa76aa6f.jpg` — Live African grey parrot on a branch (three photos of the same bird type). Status: `excluded-owner-confirmation`.
- `Photographing_luxury_pet_product_e634e245.jpg` — Live yellow canary on a branch. Status: `excluded-owner-confirmation`.
- `Photographing_luxury_pet_products_59d7aebb.jpg` — Live white cockatoo with pale yellow crest on a branch. Status: `excluded-owner-confirmation`.
- `Product_photographer_editing_pet…_db3ba598.jpg` — Live green parrot with blue and yellow markings on a branch. Status: `excluded-owner-confirmation`.
- `Product_photography_retouching_i…_9bb8a72f.jpg` — Live green parakeet with red beak on a branch. Status: `excluded-owner-confirmation`.

## Grouping and duplicate decisions

- **Photo #1** (`Create_plain_political_packet_24053201.jpg`) shows two bags: colourful mix and plain mix. It is assigned once, to the colourful mix gallery, to avoid a duplicate upload; the plain mix uses photo #2.
- **Photos #3 and #4** show the same teal cage with different feeders (metal cups vs clear feeders). Grouped as one Draft; owner must confirm supplied feeder style.
- **Photos #6 and #8** show similar gold hooded cages with slight proportion/feeder differences. Grouped as one Draft with a model-confirmation flag.
- **Photos #16 and #19** show similar colourful wooden block toys in two arrangements. Grouped as one Draft with a design/variant-confirmation flag.
- **Photos #9, #12 and #20** show the same engraved leg-band style (single ring and pile). Grouped as one Draft.
- **Photos #17 and #18** show two different parrot play stands (rectangular tray vs round tray). Saved as two separate Drafts; a live macaw appears in both photos and must be confirmed as excluded from sale.
- **Photos #5, #10, #14** show the same African grey parrot type; grouped in the excluded live-animal review list.

## Verification checks

- All 11 products exist and are Draft: **PASS**
- All prices are 0 placeholder: **PASS**
- No active product from this batch: **PASS**
- All 17 image rows exist with public URLs reachable: **PASS**
- All products linked to primary category: **PASS**
- All images kept out of public Gallery (`visible_in_gallery = false`): **PASS**
- Inventory rows created: **0** (stock intentionally not invented; actual stock needs owner input)

## Next steps for owner

1. Open Admin → Products, review each Draft, enter the actual price and stock quantity. Use the approved stock function so a movement record is created.
2. Confirm the flagged identities/styles (teal cage feeders, gold hooded cage model, wooden toy design, play-stand bird exclusion, leg-band sizes/material/pack quantity).
3. Verify the Royal Canin Kitten 4 kg pack authenticity/label claims and confirm it belongs in the PawNest catalogue.
4. Decide whether to list the live-bird photos and provide any required permits/health documentation.
5. Publish only after the Draft is complete and verified.