# Seed Vault v2.5

Use [Plotter mode](https://alexkorol.github.io/seedvault/v2/?plotter=1&card=1666824567) to see formula matches in the viewer. The copied command runs from the Seed Vault checkout with Plotter Art installed at `~/Code/plotter-art`.

```sh
uv run --project ~/Code/plotter-art --frozen python tools/seedvault_to_reimagine16.py --sref 1666824567 --frame 1 --formulas auto --out out/sv-1666824567
```

Frames run from 1 to 4. Auto runs the three or four formulas mapped to the medium. Use `--formulas all` for all 16. The studio, proof and ZIP are local simulations. No hardware commands are sent. Plate metrics include the SREF, frame, medium and facets. The local review service requires registration of the maps and passes for voting.

## Static build

The published viewer needs only static files. The following maintenance commands use the original local evidence archives.

* Run `python3 tools/build_v25_facets.py` to rebuild both indexes. The release cutoff freezes three checkpoint streams. Use `--through YYYY-MM-DDTHH:MM:SSZ` for a newer snapshot. Quality scores require matching hashes for all four images.
* The viewer reads `v2/data/facets_v25.json`. The copy at `v2/facets_v25.json` is identical. Missing runner-up fields mean no qualifying physical alternative. Missing withheld guesses mean an empty list. Clean Only retains risk level 0. Risk levels are heuristics and do not remove items from the catalog.
* Plotter scores use the medium confidence. Tier A requires visual verification of the selected slot. Pen order and per-slot reasons are shared across rows. Attributed votes reorder matches within each slot.
* Run `python3 tools/choose.py frames.bin review.json` with NumPy and Apple Vision revision 2 feature prints in catalog order. Inspect the four-frame sets side by side. Repeat with `--approved selections.json` to append a mapping from source codes to reviewed candidate codes. The tool checks the review snapshot and rejects changes to populated lists.

## Checks

Run `python3 -m unittest discover -s tests` and `node tests/browser.cjs /tmp` with Playwright and Brave installed. For the full archive check, generate frame 1 of SREF 1666824567 in both modes under a common folder, using subfolders named `study` for auto and `all` for all 16. Set `PLOTTER_PROOF` to that common folder before running the tests.
