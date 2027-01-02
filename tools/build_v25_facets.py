"""Rebuild the v2.5 indexes from local evidence. No network or model calls."""

import argparse
import json
import re
from collections import Counter
from hashlib import sha256
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / "v2/data"
CODE = Path.home() / "Code"
LANES = CODE / ".dot-work/active/brain-lanes"
PASSES = ("taxonomy", "medium", "search", "neighbors", "provenance", "review")
CUTOFF = "2027-01-02T10:47:28Z"
RUNS = (
    "output/day-quiet-2026-12-31",
    "output/eve-2x-2026-12-31",
    "run_overnight_jan02_v3",
)
LABELS = {
    "lighting": {
        "chiaroscuro": "Chiaroscuro",
        "low_key_shadow": "Low-Key Shadow",
        "neon_glow": "Neon & Rim Glow",
        "soft_diffused": "Soft Diffused",
        "high_key_daylight": "High-Key Bright",
        "silhouette_contrast": "Stark Silhouette",
        "dusk_golden": "Dusk & Warm Amber",
        "iridescent_specular": "Iridescent Specular",
        "backlit_haze": "Backlit Haze",
        "flat_even": "Flat Graphic Light",
    },
    "mood": {
        "brooding": "Brooding & Dark",
        "whimsical": "Whimsical & Folk",
        "eerie_uncanny": "Eerie & Eldritch",
        "dreamy_ethereal": "Dreamy & Ethereal",
        "playful": "Playful & Pop",
        "serene_cozy": "Serene & Quiet",
        "dramatic_epic": "Dramatic & Monumental",
        "nostalgic_vintage": "Nostalgic & Worn",
        "surreal_psychedelic": "Surreal & Psychedelic",
        "bleak_gothic": "Bleak & Gothic",
    },
    "era": {
        "antique_engraving": "Antique Plate / Folio",
        "medieval_folklore": "Medieval & Mythic",
        "art_nouveau_deco": "Art Nouveau / Deco",
        "ukiyo_eastern": "Ukiyo-e & East Asian",
        "mid_century_print": "Mid-Century Print",
        "retro_70s_80s": "1970s-80s Analog",
        "y2k_synthwave": "Y2K & Synthwave",
        "cyberpunk_scifi": "Cyberpunk & Sci-Fi",
        "contemporary_studio": "Contemporary Graphic",
    },
}
FORMULAS = [
    "Poincaré disk",
    "Apollonian gasket",
    "Julia set",
    "De Jong attractor",
    "Differential growth",
    "Gray-Scott",
    "Gosper curve",
    "Harmonic web",
    "Penrose",
    "Burning Ship",
    "Ikeda and Gumowski-Mira",
    "Chladni",
    "Truchet",
    "Farey and Ford circles",
    "Weighted Voronoi",
    "Dielectric coral",
]
# Match phrases within fields, never across tag boundaries.
CUES = {
    "chiaroscuro": "chiaroscuro|tenebrism",
    "low_key_shadow": "low key|deep shadows?|dark lighting|dark shadows?|nocturne|dark backgrounds?",
    "neon_glow": "neon|glow(?:ing)?|rim light(?:ing)?|luminous|bioluminescent",
    "soft_diffused": "soft (?:blurred|lighting|light|glow|shadows?)|diffus(?:e|ed) (?:light(?:ing)?|glow)|softly lit",
    "high_key_daylight": "high key|bright (?:daylight|sunlight|light)|sunlit|daylight",
    "silhouette_contrast": "high contrast|stark contrast|silhouettes?|silhouetted|hard shadows?",
    "dusk_golden": "dusk|sunset|golden hour|twilight|warm (?:amber|light|lighting)|amber light",
    "iridescent_specular": "iridescen(?:t|ce)|specular|metallic sheen|glossy highlights|pearlescent",
    "backlit_haze": "backlit|backlight(?:ing)?|haze|hazy|light beams?|volumetric light",
    "flat_even": "flat (?:graphic|lighting|light|colors?|shading)|even lighting|evenly lit",
    "brooding": "brooding|moody|somber|sombre|melanchol(?:y|ic)|dark mood",
    "whimsical": "whimsical|whimsy|folk art|fairy tale|storybook",
    "eerie_uncanny": "eerie|eldritch|uncanny|disquieting|unsettling|horror|haunting|creepy",
    "dreamy_ethereal": "dreamy|ethereal|dreamlike|dreamcore|otherworldly",
    "playful": "playful|pop art|cheerful|joyful|quirky",
    "serene_cozy": "serene|quiet|tranquil|cozy|cosy|peaceful|calm",
    "dramatic_epic": "dramatic|epic|monumental|theatrical|majestic",
    "nostalgic_vintage": "nostalgic|nostalgia|vintage|weathered|worn|retro",
    "surreal_psychedelic": "surreal(?:ism|ist)?|psychedeli[ac]|trippy",
    "bleak_gothic": "bleak|gothic|desolate|dystopian|grim",
    "antique_engraving": "antique|etchings?|engravings?|folio|copperplate|woodcuts?",
    "medieval_folklore": "medieval|folklore|mythic(?:al)?|illuminated manuscript",
    "art_nouveau_deco": "art nouveau|art deco",
    "ukiyo_eastern": "ukiyo(?: e)?|japanese woodblock|sumi e|east asian|chinese ink",
    "mid_century_print": "mid century|1950s|1960s|bauhaus",
    "retro_70s_80s": "(?:19)?[78]0s|seventies|eighties|retrowave",
    "y2k_synthwave": "y2k|synthwave|vaporwave",
    "cyberpunk_scifi": "cyberpunk|sci fi|science fiction|cybernetic",
    "contemporary_studio": "contemporary|modern graphic|modernist|digital graphic|vector poster",
}
PATTERNS = {key: re.compile(r"\b(?:" + value + r")\b") for key, value in CUES.items()}
FAMILIES = [
    ("fine_ink etching architectural_ink", [9, 10, 14], "Directional ink lines"),
    ("flat_vector_poster screenprint risograph", [12, 15, 8], "Graphic tone bands"),
    ("comic_ink linocut woodblock coloring_book", [13, 7, 1], "Bold contours"),
    ("sumi_ink_wash charcoal stipple_pointillism", [5, 6, 4, 16], "Tonal gradients"),
]
ROUTES = {slot: formulas for slots, formulas, _ in FAMILIES for slot in slots.split()}


def read(path):
    return json.loads(path.read_bytes())


def rows(path):
    with path.open() as stream:
        for line in stream:
            if line.strip():
                yield json.loads(line)


def fields(item):
    return [
        item["title"],
        item.get("description") or "",
        *item["tags"],
        *item.get("aesthetics", []),
    ]


def strings(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, (list, dict)):
        for v in value.values() if isinstance(value, dict) else value:
            yield from strings(v)


def checkpoints(root, catalog, cutoff=CUTOFF):
    jobs = {}
    for run in RUNS:
        snapshot = {
            j["id"]: j
            for j in rows(root / run / "queue.jsonl")
            if j["kind"] == "seedvault"
        }
        count = 0
        for event in rows(root / run / "checkpoint.jsonl"):
            key = event["job_id"]
            if (
                event["at"][:19] > cutoff[:19]
                or not event["valid"]
                or key not in snapshot
            ):
                continue
            p = event["payload"]
            source = snapshot[key]["source_record"]
            code = source["code"]
            digest = sha256(
                json.dumps(
                    source, sort_keys=True, ensure_ascii=False, separators=(",", ":")
                ).encode()
            ).hexdigest()
            if (
                code not in catalog
                or p.get("needs_visual_review") is not True
                or key != p["job_id"]
                or key != f"seedvault:{code}:{p['task']}:{digest[:16]}"
                or digest != snapshot[key]["source_sha256"]
                or p["task"] not in PASSES
            ):
                raise ValueError(f"Invalid job {key}")
            quotes = [f["source_quote"] for f in p["findings"]]
            if not quotes or not all(
                q and any(q in s for s in strings(source)) for q in quotes
            ):
                raise ValueError(f"Unanchored quote {key}")
            # Latest valid review wins for a repeated style/pass.
            jobs[code, p["task"]] = (p, source)
            count += 1
        print(run, count, "accepted;", len(jobs), "unique so far")
    return jobs


def compile_style(item, jobs):
    code = item["code"]
    source = fields(item)
    text = "\n".join(re.sub("[^a-z0-9]+", " ", s.lower()) for s in source)
    terms, held, typed, excluded = [], [], set(), set()
    mask = 0
    hold = conflict = False
    for i, task in enumerate(PASSES):
        if (code, task) not in jobs:
            continue
        p, record = jobs[code, task]
        mask |= 1 << i
        hold |= p["disposition"] == "HOLD"
        f = p.get("facets") or {}
        excluded.update(f.get("neighbor_exclusions", []))
        if task == "provenance":
            conflict = any(
                re.search(r"contradict|conflict", r["assessment"], re.IGNORECASE)
                and re.search(
                    r"title.*tags?|tags?.*title", r["assessment"], re.IGNORECASE
                )
                for r in p["findings"]
            )
        for name, labels in LABELS.items():
            typed.update(set(f.get(name, [])) & labels.keys())
        review = " ".join(strings(p))
        held.extend(
            h
            for h in [
                *record.get("proposed_aesthetics", []),
                *f.get("withheld_guesses", []),
            ]
            if h in review
            and not any(h.casefold() in field.casefold() for field in source)
        )
        if task not in ("taxonomy", "search"):
            continue
        quotes = [
            r["source_quote"]
            for r in p["findings"]
            if not re.search(
                "unsupported|contradict|incorrect|unverified|reject",
                r["assessment"],
                re.IGNORECASE,
            )
            and any(r["source_quote"] in s for s in source)
        ]
        candidates = [
            *f.get("suggested_terms", []),
            *re.findall(r"""["“]([^"”\n]{3,50})["”]""", " ".join(p["proposals"])),
            *quotes,
        ]
        for quote in quotes:
            # Keep the source phrase when a proposed synonym changes the ending.
            for word in re.findall(
                r"\b(?:luminous|glowing|fine|soft|warm|deep) [\w-]+ [\w-]+",
                quote,
                re.IGNORECASE,
            ):
                if word.rsplit(" ", 1)[0] in " ".join(p["proposals"]):
                    candidates.append(word)
        for term in candidates:
            if (
                2 <= len(term.split()) <= 5
                and len(term) <= 42
                and term[-1] not in ".:;,"
                and term.split()[-1].lower()
                not in {
                    "in",
                    "of",
                    "on",
                    "and",
                    "a",
                    "with",
                    "the",
                    "or",
                    "to",
                    "for",
                    "at",
                    "from",
                }
                and any(term in q for q in quotes)
            ):
                terms.append(term)
    result = {}
    for name, labels in LABELS.items():
        # A typed proposal can prioritize a grounded cue but cannot create one.
        hits = [key for key in labels if PATTERNS[key].search(text)]
        result[name[0]] = sorted(hits, key=lambda k: k not in typed)[:2]
    result["qp"] = mask
    if held:
        result["qh"] = list(dict.fromkeys(held))
    result["qa"] = [
        t
        for t in dict.fromkeys(terms)
        if not any(h.casefold() in t.casefold() for h in held)
    ][:1]
    return result, hold, conflict, excluded


def quality(active, catalog, data):
    scored = {}
    for folder in (
        "seedvault-quality-dashboard-dec18/catalogue/review-dec20/data",
        "seedvault-rolling-dec25",
    ):
        for code, row in read(active / folder / "quality-scores.json")["items"].items():
            if (
                code in catalog
                and all(
                    sha256(
                        (data / "images" / code / f"{i}.webp").read_bytes()
                    ).hexdigest()
                    == h
                    for i, h in enumerate(row["imageSha"], 1)
                )
                and len(row["imageSha"]) == 4
            ):
                scored[code] = row["scores"]
    print(len(scored), "quartets with matching Decision 2 image hashes")
    tail = set()
    for metric in ("coherence", "transfer"):
        order = sorted(scored, key=lambda c: scored[c][metric])
        tail.update(order[: len(order) // 10])
    tail.update(c for c, r in scored.items() if r["coherence"] < 0.35)
    return tail


def risk(item, visual, tier, hold, conflict, low, nope):
    if nope:
        return 2
    if tier in ("pick", "boost", "yep"):
        return 0
    if low or conflict:
        return 2
    return int(
        len(item["tags"]) <= 3
        and visual["primary_medium"] == "NONE_OR_MIXED"
        and (hold or visual["visual_medium_confidence"] < 0.45)
    )


def feedback(path, neighbors, lanes=LANES):
    # Only explicitly attributed plates affect a slot. Never count unrelated votes.
    latest = {r["plate_id"]: r for r in rows(path) if r.get("plate_id")}
    counts = Counter()
    for r in latest.values():
        # The review service persists a plate ID and a local image URL.
        # Recover attribution only for an actual pass with a matching content hash.
        url = r.get("image_path", "")
        match = re.fullmatch(
            r"/local/lanes/(.+/reimagine16/[a-f0-9]{16}/[0-9]{2}-[a-f0-9]{12}/pass-[123]\.png)",
            url,
        )
        if match:
            image = (lanes / match[1]).resolve()
            metrics = image.with_name("metrics.json")
            if (
                image.is_relative_to(lanes.resolve())
                and image.is_file()
                and metrics.is_file()
                and r["plate_id"].endswith(
                    "-" + sha256(image.read_bytes()).hexdigest()[:10]
                )
            ):
                r = {**r, **read(metrics)}
        slot = r.get("source_medium_slot")
        number = r.get("formula")
        if slot in neighbors.get(str(r.get("source_sref")), {}).get(
            "slots", []
        ) and number in ROUTES.get(slot, []):
            counts[slot, number] += {"YEP+BOOST": 2, "YEP": 1, "NOPE": -1}.get(
                r.get("vote"), 0
            )
    return counts


def bridge(catalog, neighbors, votes):
    styles = {}
    for code, item in catalog.items():
        n = neighbors[code]
        slot = next(
            (s for s in [n["primary"], *n["verified"], *n["slots"]] if s in ROUTES),
            None,
        )
        if not slot:
            continue
        styles[code] = {
            "score": round(n["conf"], 3),
            "tier": "A" if slot in n["verified"] else "B",
            "slot": slot,
            "formulas": sorted(ROUTES[slot], key=lambda i: -votes[slot, i]),
            "cover_frame": item["cover"] + 1,
        }
    return {
        "schema_version": "2.5.0",
        "plotter_formulas": FORMULAS,
        "compatible_count": len(styles),
        "styles": styles,
        "pens": ["layer-2-wine", "layer-3-cobalt", "layer-1-black"],
        "reasons": {s: why for slots, _, why in FAMILIES for s in slots.split()},
    }


def build(lanes, brain, data, cutoff=CUTOFF):
    catalog = {r["code"]: r for r in read(data / "catalog.json")["items"]}
    neighbors = read(data / "medium_neighbors_v2.json")["neighbors"]
    visual = {
        r["code"]: r
        for r in rows(
            lanes
            / "seedvault-v2-medium-search-dec29/full-catalog-1394-visual-medium-cache.jsonl"
        )
    }
    if (
        len(catalog) != 1394
        or catalog.keys() != neighbors.keys()
        or catalog.keys() != visual.keys()
    ):
        raise ValueError("Catalog/medium snapshots do not match")
    votes = read(brain / "inbox/seedvault-held-dec25-triage-2026-12-27.json")
    votes["pick"] = read(brain / "inbox/seedvault-505-sref-picks-2026-12-29.json")[
        "codes"
    ]
    tail = quality(lanes.parent, catalog, data)
    jobs = checkpoints(lanes / "oxil-local-bakeoff-dec31", catalog, cutoff)
    styles, guards = {}, {}
    for c, item in catalog.items():
        v, n = visual[c], neighbors[c]
        r, hold, conflict, excluded = compile_style(item, jobs)
        if excluded:
            guards[c] = sorted(excluded)
        r["t"] = next(
            (t for t in ("boost", "pick", "yep") if c in votes[t]),
            "clean" if n["verified"] and not conflict else "mixed",
        )
        r["nr"] = risk(item, v, r["t"], hold, conflict, c in tail, c in votes["nope"])
        if v["primary_medium"] == "NONE_OR_MIXED" and v["secondary_prob"] >= 0.15:
            r.update(rm=v["secondary_medium"], rp=v["secondary_prob"])
        styles[c] = r
    dictionaries = {
        name: [
            {
                "id": k,
                "label": v,
                "count": sum(k in r[name[0]] for r in styles.values()),
            }
            for k, v in labels.items()
        ]
        for name, labels in LABELS.items()
    }
    facets = {
        "schema_version": "2.5.0",
        "generated_at": cutoff,
        "catalog_count": len(styles),
        "dictionaries": dictionaries,
        "styles": styles,
    }
    if guards:
        facets["neighbor_exclusions"] = guards
    print(
        "Risk",
        Counter(r["nr"] for r in styles.values()),
        "terms",
        sum(len(r["qa"]) for r in styles.values()),
    )
    return facets, bridge(
        catalog,
        neighbors,
        feedback(brain / "state/visual-feedback.jsonl", neighbors, lanes),
    )


def encode(obj):
    return (json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + "\n").encode()


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--lanes", type=Path, default=LANES)
    p.add_argument("--brain", type=Path, default=CODE / "Brain")
    p.add_argument("--data", type=Path, default=DATA)
    p.add_argument(
        "--through", default=CUTOFF, help="UTC snapshot, YYYY-MM-DDTHH:MM:SSZ"
    )
    args = p.parse_args()
    facets, plotter = build(args.lanes, args.brain, args.data, args.through)
    a, b = encode(facets), encode(plotter)
    print(len(a), len(b))
    if len(a) > 165000 or len(b) > 42000 or len(plotter["styles"]) != 394:
        raise ValueError("Static budget or routing coverage changed")
    (args.data / "facets_v25.json").write_bytes(a)
    (args.data.parent / "facets_v25.json").write_bytes(a)
    (args.data / "plotter_bridge_v25.json").write_bytes(b)
