# Large-unit sprite references

These original game sprites were generated for this project, then cropped and reduced to their in-game pixel dimensions. They do not copy museum photographs.

Historical shape references:

- `daimler-armored-car.png`: Daimler Mk I Armoured Car — Imperial War Museums collection
- `m3-stuart.png`: M3A1 Stuart — The Tank Museum collection
- `m4-sherman.png`: M4 Sherman — The Tank Museum collection
- `churchill-heavy.png`: Churchill Mk IV — The Tank Museum collection
- `qf-25-pounder.png`: Ordnance QF 25-pounder — Imperial War Museums collection

The original filenames remain assigned to enemy units so their established orientation is unchanged. The matching `*-ne.png` files are the allied set: each hull rear begins at screen-lower-left while its bow and weapon point screen-upper-right. These replacements use a 96 × 96 transparent canvas, a measured contact baseline, smooth full-RGBA edge pixels, no baked shadow or detached particles, and per-class muzzle anchors. Runtime mirroring is used only when a unit genuinely turns across the battlefield.
