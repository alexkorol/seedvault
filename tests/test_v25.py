import hashlib
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import build_v25_facets as build
from build_v25_facets import DATA, read
from choose import merge, stage
from seedvault_to_reimagine16 import resolve


class Release(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.items = {o["code"]: o for o in read(DATA / "catalog.json")["items"]}
        cls.neighbors = read(DATA / "medium_neighbors_v2.json")["neighbors"]
        cls.f = read(DATA / "facets_v25.json")
        cls.rows = cls.f["styles"]

    def test_preserve_release(self):
        for name, digest in [
            (
                "catalog",
                "dd21da2bcf4e14b0cf04defc400f782e330d9314b16700d24216d6b5a5c4a43d",
            ),
            (
                "medium_neighbors_v2",
                "423eed2db6d74b1fd4826c075e7636e5a39d0c73b258c9ab388ee1b37feffcae",
            ),
        ]:
            self.assertEqual(
                hashlib.sha256((DATA / (name + ".json")).read_bytes()).hexdigest(),
                digest,
            )
        graph = read(DATA / "style_suggestions.json")
        original = dict(list(graph.items())[:575])
        raw = (
            "{\n"
            + ",\n".join(
                "  " + json.dumps(k) + ": " + json.dumps(v) for k, v in original.items()
            )
            + "\n}\n"
        )
        self.assertEqual(
            hashlib.sha256(raw.encode()).hexdigest(),
            "6544c75bd3fa44a01c75502b89a447b0a21a4669c6ba98b8e2f55699f9c47174",
        )
        covered = verified = 0
        self.assertLessEqual(graph.keys(), self.items.keys())
        for code, n in self.neighbors.items():
            self.assertFalse(code in graph and n["similar"])
            ids = [x["code"] for x in n["similar"]] or graph.get(code, [])
            verified += sum(bool(x.get("verified")) for x in n["similar"])
            self.assertTrue(
                len(ids) == len(set(ids)) <= 4
                and code not in ids
                and set(ids) <= self.items.keys()
            )
            covered += bool(ids)
        self.assertEqual(verified, 1855)
        self.assertGreaterEqual(covered, 1339)
        self.assertTrue(graph["1586074116"] and graph["4042763614"])

    def test_controlled_vocabulary(self):
        self.assertEqual(self.items.keys(), self.rows.keys())
        self.assertEqual(len(self.rows), 1394)
        self.assertEqual(
            (DATA / "facets_v25.json").read_bytes(),
            (DATA.parent / "facets_v25.json").read_bytes(),
        )
        self.assertLessEqual((DATA / "facets_v25.json").stat().st_size, 165000)
        for name, labels in build.LABELS.items():
            for entry in self.f["dictionaries"][name]:
                self.assertEqual(entry["label"], labels[entry["id"]])
                self.assertEqual(
                    entry["count"],
                    sum(entry["id"] in r[name[0]] for r in self.rows.values()),
                )
            for r in self.rows.values():
                self.assertTrue(
                    set(r[name[0]]) <= labels.keys() and len(r[name[0]]) <= 2
                )

    def test_terms(self):
        self.assertEqual(sum(r["qp"] == 1 for r in self.rows.values()), 708)
        self.assertIn("Vaporwave", self.rows["2034715544"]["qh"])
        self.assertEqual(self.rows["2034715544"]["qa"], ["luminous white glow"])
        for c, r in self.rows.items():
            self.assertIn(r["nr"], range(3))
            if r["t"] in ("boost", "pick", "yep"):
                self.assertEqual(r["nr"], 0)
            if "rm" in r:
                self.assertGreaterEqual(r["rp"], 0.15)
            for term in r["qa"]:
                self.assertTrue(
                    any(term in field for field in build.fields(self.items[c]))
                )
                self.assertFalse(
                    any(h.lower() in term.lower() for h in r.get("qh", []))
                )

    def test_risk(self):
        item = {"tags": ["a"]}
        visual = {"primary_medium": "NONE_OR_MIXED", "visual_medium_confidence": 0.40}
        for tier, conflict, low, nope, expected in [
            ("pick", False, True, False, 0),
            ("boost", False, False, True, 2),
            ("mixed", False, False, False, 1),
            ("mixed", True, False, False, 2),
            ("clean", False, True, False, 2),
        ]:
            self.assertEqual(
                build.risk(item, visual, tier, False, conflict, low, nope), expected
            )

    def test_matching(self):
        self.assertEqual(
            stage(0.69, 0.62, 0.75, {"low_key_shadow"}, ["low", "key"]), "A1"
        )
        self.assertNotEqual(stage(0.69, 0.62, 0.75, set(), ["high", "scenes"]), "A1")
        self.assertEqual(stage(0.72, 0.48, 0.76, {"grain"}, []), "A2")
        for v, c, b, f in [
            (0.71, 0.55, 0.80, {"grain"}),
            (0.78, 0.47, 0.8, {"line"}),
            (0.72, 0.55, 0.75, {"line"}),
            (0.72, 0.55, 0.8, set()),
        ]:
            self.assertIsNone(stage(v, c, b, f, []))
        for code, target in [
            ("1666824567", ["2034715544"]),
            ("2034715544", ["2034715544"]),
            ("2034715544", ["1"]),
        ]:
            with self.assertRaises(ValueError):
                merge({}, self.neighbors, {code: target})

    def test_routing(self):
        bridge = read(DATA / "plotter_bridge_v25.json")
        self.assertLessEqual((DATA / "plotter_bridge_v25.json").stat().st_size, 42000)
        routes = bridge["styles"]
        self.assertEqual(len(routes), 394)
        self.assertEqual(
            routes.keys(),
            {
                c
                for c, n in self.neighbors.items()
                if set(n["slots"]) & build.ROUTES.keys()
            },
        )
        for c, r in routes.items():
            self.assertIn(r["slot"], self.neighbors[c]["slots"])
            self.assertCountEqual(r["formulas"], build.ROUTES[r["slot"]])
            self.assertEqual(r["cover_frame"], 1 + self.items[c]["cover"])
        for mode, expected in [("auto", [9, 10, 14]), ("all", list(range(1, 17)))]:
            src, ids, meta, labels = resolve(DATA, "1666824567", 1, mode)
            self.assertEqual(ids, expected)
            self.assertEqual(meta["source_medium_slot"], "etching")
            self.assertEqual(src.name, "1.webp")
            self.assertEqual(len(labels), 16)
        with self.assertRaises(ValueError):
            resolve(DATA, "../bad", 1, "all")

    def test_taste_uses_only_attributed_plates(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "feedback"
            r = {
                "plate_id": "test",
                "source_sref": "1666824567",
                "source_medium_slot": "etching",
                "formula": 14,
                "vote": "YEP+BOOST",
            }
            path.write_text(
                "\n".join(
                    map(
                        json.dumps,
                        [r, r, {"plate_id": "other", "vote": "NOPE", "formula": 14}],
                    )
                )
            )
            weights = build.feedback(path, self.neighbors)
            self.assertEqual(weights["etching", 14], 2)
            self.assertEqual(
                build.bridge(self.items, self.neighbors, weights)["styles"][
                    "1666824567"
                ]["formulas"][0],
                14,
            )

    @unittest.skipUnless(
        os.getenv("PLOTTER_PROOF"), "Set PLOTTER_PROOF to audit actual CLI output"
    )
    def test_real_grbl(self):
        for name, expected in [("study", [9, 10, 14]), ("all", list(range(1, 17)))]:
            root = Path(os.environ["PLOTTER_PROOF"]) / name
            item = read(root / "reimagine16/index.json")[0]
            self.assertEqual([r["formula"] for r in item["rows"]], expected)
            self.assertEqual(
                item["sha256"],
                hashlib.sha256(
                    (DATA / "images/1666824567/1.webp").read_bytes()
                ).hexdigest(),
            )
            with ZipFile(root / "reimagine16-plots.zip") as zipfile:
                self.assertIsNone(zipfile.testzip())
                for r in item["rows"]:
                    self.assertEqual(r["title"], build.FORMULAS[r["formula"] - 1])
                    m = json.loads(zipfile.read(r["path"] + "/metrics.json"))
                    self.assertEqual(m["source_sref"], "1666824567")
                    self.assertEqual(m["source_medium_slot"], "etching")
                    self.assertEqual(
                        m["source_facets"],
                        {k: self.rows["1666824567"][k] for k in "lme"},
                    )
                    self.assertEqual(len(m["metrics"]["gates"]), 6)
                    self.assertTrue(all(m["metrics"]["gates"].values()))
                    self.assertEqual(
                        sum(x["strokes"] for x in m["grbl"].values()), r["strokes"]
                    )
                    for layer in read(DATA / "plotter_bridge_v25.json")["pens"]:
                        self.assertTrue(zipfile.read(r["path"] + "/" + layer + ".nc"))
