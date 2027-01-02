"""Run from Seed Vault using the Plotter Art Python environment. Simulation only."""

import argparse
import json
import os
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

DATA = Path(__file__).resolve().parents[1] / "v2/data"


def resolve(data, code, frame, mode):
    bridge = json.loads((data / "plotter_bridge_v25.json").read_bytes())
    r = bridge["styles"].get(code)
    if not r or not code.isdecimal() or frame not in range(1, 5):
        raise ValueError("Select a compatible SREF and a frame from 1 to 4")
    source = data / "images" / code / f"{frame}.webp"
    if not source.is_file():
        raise FileNotFoundError(source)
    facets = json.loads((data / "facets_v25.json").read_bytes())["styles"][code]
    meta = {
        "source_sref": code,
        "source_frame": frame,
        "source_medium_slot": r["slot"],
        "source_facets": {k: facets[k] for k in ("l", "m", "e")},
    }
    numbers = list(range(1, 17)) if mode == "all" else r["formulas"][:4]
    if (
        not numbers
        or len(numbers) != len(set(numbers))
        or not set(numbers) <= set(range(1, 17))
    ):
        raise ValueError("Invalid formula routing")
    return source, numbers, meta, bridge["plotter_formulas"]


def subset(engine, source, label, root, numbers):
    # study() hardcodes range(1,17). Keep the same field extraction and physical gates.
    sha = engine.digest(source)
    folder = root / "reimagine16" / sha[:16]
    folder.mkdir(exist_ok=True, parents=True)
    im = engine.reference(source)
    grid = engine.extract_fields(im)
    im.thumbnail((1600, 1600))
    im.save(folder / "input.png")
    engine.field_maps(grid, folder)
    maps = []
    for field in ("tone", "flow", "silhouette", "depth", "warmth"):
        path = folder / f"{field}.png"
        maps.append(
            {
                "file": path.relative_to(root).as_posix(),
                "id": f"r16-{sha[:16]}-{field}-{engine.digest(path)[:10]}",
            }
        )
    return {
        "label": label,
        "sha256": sha,
        "input": (folder / "input.png").relative_to(root).as_posix(),
        "maps": maps,
        "rows": [engine.plate(grid, num, root, sha[:16]) for num in numbers],
    }


def export_subset(engine, item, root):
    # The original studio starts at the eighth formula and numbers by position.
    template = (engine.HERE / "studio.html").read_text()
    for old, new in [
        ("index = 7,", "index = 0,"),
        ("String(i + 1).padStart", "String(row.formula).padStart"),
        ("16 formulas", f"{len(item['rows'])} formulas"),
    ]:
        if old not in template:
            raise ValueError("Check compatibility with the Plotter Art studio")
        template = template.replace(old, new)
    content = json.dumps([item], ensure_ascii=True).replace("<", "\\u003c")
    (root / engine.STUDIO).write_text(template.replace("/*CATALOG*/[]", content))
    index = root / "reimagine16/index.json"
    index.write_text(content)
    with ZipFile(
        root / "reimagine16-plots.zip", "w", compression=ZIP_DEFLATED
    ) as archive:
        archive.write(index, index.relative_to(root))
        archive.writestr(
            "README.txt",
            "A5 simulations only. Z0 contact and Z2 clear are uncalibrated. Wine, cobalt, black.",
        )
        for row in item["rows"]:
            folder = root / row["path"]
            report = json.loads((folder / "metrics.json").read_bytes())
            for file in ["metrics.json", "final.svg", *report["grbl"]]:
                archive.write(folder / file, (folder / file).relative_to(root))
    from playwright.sync_api import sync_playwright

    with sync_playwright() as pw:
        brave = Path("/Applications/Brave Browser.app/Contents/MacOS/Brave Browser")
        browser = pw.chromium.launch(
            executable_path=str(brave) if brave.exists() else None
        )
        page = browser.new_page(
            viewport={"width": 560 * len(item["rows"]), "height": 840},
            device_scale_factor=2,
        )
        page.goto((root / engine.STUDIO).as_uri())
        page.evaluate(
            """rows => {
            document.body.removeAttribute('class');
            document.body.style='display:flex;margin:0;background:white';
            document.body.replaceChildren(...rows.map(r=>{
                const el=document.createElement('div');
                el.style='width:560px;text-align:center;font:24px Helvetica;color:black';
                const img=new Image(560,795); img.src=r.steps[2].file;
                el.append(img,document.createElement('br'),r.formula+'  '+r.title);
                return el;
            }));
            return Promise.all([...document.images].map(img=>img.decode()));
        }""",
            item["rows"],
        )
        page.screenshot(path=root / engine.PROOF)
        browser.close()


def run(engine, data, code, frame, mode, root):
    source, numbers, meta, labels = resolve(data, code, frame, mode)
    if list(engine.FORMULAS) != labels:
        raise ValueError("Formula index changed")
    label = f"SREF {code} / {frame}"
    item = (
        engine.study(source, label, root)
        if mode == "all"
        else subset(engine, source, label, root, numbers)
    )
    item.update(meta)
    for row, num in zip(item["rows"], numbers, strict=True):
        path = root / row["path"] / "metrics.json"
        report = json.loads(path.read_bytes())
        if (
            report["formula"] != num
            or len(report["grbl"]) != 3
            or not all(report["metrics"]["gates"].values())
        ):
            raise ValueError("Invalid plate")
        row.update(meta, formula=num)
        path.write_text(json.dumps({**report, **meta}, indent=2))
    if mode == "all":
        engine.publish(root, [item])
    else:
        export_subset(engine, item, root)
    print(root / engine.STUDIO)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sref", required=True)
    parser.add_argument("--frame", type=int, default=1, choices=range(1, 5))
    parser.add_argument("--formulas", choices=["auto", "all"], default="auto")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument(
        "--plotter", type=Path, default=Path.home() / "Code/plotter-art"
    )
    args = parser.parse_args()
    root = args.out.resolve()
    project = args.plotter.resolve()
    sys.path.insert(0, str(project))
    os.chdir(project)
    from tools import reimagine_16_formulas as engine

    run(engine, DATA, args.sref, args.frame, args.formulas, root)


if __name__ == "__main__":
    main()
