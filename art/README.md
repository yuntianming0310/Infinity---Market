# Infinity metal cards

Open `gpt.blend` and `credits.blend` in Blender 5. Both files have a parent object for the entire card, a studio lighting rig, a camera, and lettering converted to geometry. The pass has a white Blossom centered within 30 markers and a gold GPT label in the upper right. The Credits scene shows the first denomination. The generator lights one to four diamonds in pale gold from left to right, leaving the remaining diamonds in dark bronze. The unnumbered sample has no lit diamonds.

The OpenAI Blossom belongs to OpenAI. The white path in `blossom.svg` comes from the [brand page drawing](https://images.ctfassets.net/kftzwdyauwt9/3M8rPrJsENQL5tjaDzo6SL/f0f85c8e27090123c767ac3c8237b401/Blossom_Dark.svg). Near-duplicate endpoints were merged to keep Blender from losing faces on import. See [OpenAI’s brand guidelines](https://openai.com/brand/) before public use. This local preview does not imply endorsement.

Run these commands from Frontend on macOS with Blender 5, Arial Bold and cwebp installed. The optional final argument saves a portable scene. Omit that argument when rebuilding web images only.

```sh
blender=/Applications/Blender.app/Contents/MacOS/Blender
render_card() {
  "$blender" -b --factory-startup -t 6 --python-exit-code 1 -P art/cards.py -- "$1" "$2" "/tmp/inf-$1.png" "${@:5}" &&
    cwebp -q "$3" "/tmp/inf-$1.png" -o "src/assets/cards/$4.webp"
}
render_card gpt 1680 92 gpt art/gpt.blend
render_card 40 1680 92 credits-40 art/credits.blend
for amount in 100 220 500; do
  render_card "$amount" 1680 92 "credits-$amount"
done
# Unnumbered sample for custom amounts in the pricing calculator.
render_card credits 820 94 credits
```

`npm run showcase` runs without API requests. The two storefront entries and five purchasable preview items in `src/storefront/catalog.ts` use CNY. Each pack has its own local cart ID. The browser displays transparent WebP renders and only requests the additional denominations on the Credits page or when they appear in the bag. Account products in `npm run dev` keep their existing API pricing. Checkout follows the v2 catalogue.
