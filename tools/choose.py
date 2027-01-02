"""Review empty lists using local Vision revision 2 frames. Never change existing links."""

import argparse
import json
import re
from pathlib import Path

from build_v25_facets import DATA, LANES, fields, read, rows

GENERIC = {
    "with",
    "and",
    "negative",
    "grounds",
    "high",
    "low",
    "frame",
    "sit",
    "small",
    "near",
    "out",
    "art",
    "scenes",
    "pack",
    "pair",
    "details",
    "field",
    "forms",
    "value",
    "the",
    "hard",
    "key",
    "dark",
    "light",
    "focal",
    "look",
    "lines",
    "colored",
    "ground",
    "against",
    "fields",
    "backgrounds",
}
SURFACES = {
    "graphic": r"graphic|poster|flat shapes|flat color|flat vector|silhouette|high contrast|bold shapes",
    "wash": r"watercolou?r|washes|wash|wet edges|bleed",
    "brush": r"brush\w*|painterly|painted|impasto",
    "line": r"linework|outlines?|strokes?|ink|line art|hatching|etching|engraving",
    "grain": r"grain\w*|gritty|speckl\w*|dusty texture|noise|stipple\w*",
    "gloss": r"gloss\w*|specular|metallic|shiny|reflective|pearlescent|iridescent",
    "volume": r"3d|render\w*|sculpt\w*|modelled|modeled",
    "soft": r"blur\w*|soft focus|diffuse\w*|haze|hazy|soft edges",
    "light": r"light beams?|illuminated|lit|lighting|chiaroscuro|shadows?|shading|highlights?",
    "gradient": r"gradient\w*|smooth transitions|smooth shading",
}


def shared_features(item, r):
    text = " ".join(fields(item)).lower()
    return set(r["l"] + r["m"]) | {
        key
        for key, pattern in SURFACES.items()
        if re.search(r"\b(?:" + pattern + r")\b", text)
    }


def stage(visual, cover, best, facets, shared, safety=False):
    if safety:
        return "B" if visual >= 0.62 else None
    if visual >= 0.69 and cover >= 0.62 and (facets or set(shared) - GENERIC):
        return "A1" if facets and not set(shared) - GENERIC else "C"
    if visual >= 0.72 and best >= 0.76 and 0.48 <= cover < 0.62 and facets:
        return "A2"
    # Independent, manually screened wider pool. Do not relax cover gates.
    if visual >= 0.62 and cover >= 0.62:
        return "C"
    return None


def candidates(frames):
    import sys

    import numpy as np

    folder = LANES / "seedvault-v2-medium-search-dec29"
    sys.path.insert(0, str(folder))
    from build_medium_neighbors import (
        INCOMPATIBLE_ARCHETYPES as blocked,
    )
    from build_medium_neighbors import (
        SLOT_TO_ARCHETYPE as arch,
    )

    cat = read(DATA / "catalog.json")["items"]
    codes = [o["code"] for o in cat]
    n = read(DATA / "medium_neighbors_v2.json")["neighbors"]
    facets = read(DATA / "facets_v25.json")
    excluded = facets.get("neighbor_exclusions", {})
    prior = read(DATA / "style_suggestions.json")
    shortlist = read(
        LANES / "codex-plus-wave4-jan01/seedvault-sim-checks/shortlist.json"
    )
    shared = {(r["a"], p["b"]): p["shared"] for r in shortlist for p in r["pool"]}
    features = [shared_features(o, facets["styles"][o["code"]]) for o in cat]
    cache = {
        r["code"]: r
        for r in rows(folder / "full-catalog-1394-visual-medium-cache.jsonl")
    }

    def family(c):
        v = cache[c]
        return arch.get(n[c]["primary"]) or (
            arch.get(v["secondary_medium"]) if v["secondary_prob"] >= 0.15 else None
        )

    probs = np.sqrt(
        [[cache[c]["probabilities"].get(k, 0) for k in arch] for c in codes]
    )
    probs /= np.maximum(np.linalg.norm(probs, axis=1, keepdims=True), 1.0e-9)
    vectors = np.fromfile(frames, dtype="f").reshape(len(cat), 4, 768)
    for i, a in enumerate(codes):
        if n[a]["similar"] or a in prior:
            continue
        safety = n[a]["abstention"] == "safety_filter_abstained"
        sim = (vectors.reshape(-1, 768) @ vectors[i].T).reshape(len(cat), 4, 4)
        visual = (sim.max(1).mean(1) + sim.max(2).mean(1)) / 2
        affinity = probs @ probs[i]
        pool = []
        for j in np.argsort(-(visual + 0.10 * affinity))[:150]:
            b = codes[j]
            if a == b or b in excluded.get(a, []) or a in excluded.get(b, []):
                continue
            if frozenset([family(a), family(b)]) in blocked:
                continue
            cover = float(sim[j, cat[j]["cover"], cat[i]["cover"]])
            best = float(sim[j].max())
            v = float(visual[j])
            common = features[i] & features[j]
            words = shared.get((a, b), [])
            rule = stage(v, cover, best, common, words, safety)
            if not rule:
                continue
            score = (
                v
                + 0.08 * cover
                + 0.04 * float(affinity[j])
                + 0.018 * min(len(common), 2)
            )
            pool.append(
                {
                    "b": b,
                    "stage": rule,
                    "visual": round(v, 5),
                    "cover": round(cover, 5),
                    "best": round(best, 5),
                    "common": sorted(common),
                    "shared": words,
                    "score": round(score, 5),
                }
            )
        yield {"a": a, "pool": sorted(pool, key=lambda r: -r["score"])[:6]}


def merge(original, neighbors, approved):
    result = dict(original)
    for a, targets in approved.items():
        if (
            a in result
            or neighbors[a]["similar"]
            or not 1 <= len(targets) <= 4
            or a in targets
            or len(set(targets)) != len(targets)
            or not set(targets) <= neighbors.keys()
        ):
            raise ValueError("Invalid addition " + a)
        result[a] = targets
    return result


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("frames", type=Path)
    p.add_argument("review", type=Path)
    p.add_argument("--approved", type=Path)
    args = p.parse_args()
    pool = list(candidates(args.frames))
    if args.approved:
        if pool != read(args.review):
            raise ValueError("Review no longer matches input")
        selected = read(args.approved)
        for a, bs in selected.items():
            if not set(bs) <= {
                r["b"] for row in pool if row["a"] == a for r in row["pool"]
            }:
                raise ValueError("Not shortlisted " + a)
        result = merge(
            read(DATA / "style_suggestions.json"),
            read(DATA / "medium_neighbors_v2.json")["neighbors"],
            selected,
        )
        (DATA / "style_suggestions.json").write_text(
            "{\n"
            + ",\n".join(
                "  " + json.dumps(k) + ": " + json.dumps(v) for k, v in result.items()
            )
            + "\n}\n"
        )
    else:
        args.review.write_text(json.dumps(pool, indent=2))
