"""FSDE 2.6: local retrieval ablations on immutable Git fixtures (Linux, Python 3.12+)."""

import argparse
import collections
import json
import math
import os
import re
import resource
import subprocess
import tarfile
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PLAN = json.loads((ROOT / "bench/retrieval-v2/cases.json").read_text())
NAMES = {
    "small": ["packages/cli/src/bin.ts", "packages/cli/src/main.ts"],
    "medium": ["packages/integrations"],
    "mono": [],
}
CODE = {".ts", ".js", ".tsx", ".jsx", ".mjs", ".cjs", ".cts", ".mts", ".rs"}


def tokens(s):
    return math.ceil(len(s.replace("\r\n", "\n").encode()) * 5 / 16)


def words(s):
    return set(re.findall(r"[a-z0-9]+", re.sub(r"([a-z])([A-Z])", r"\1 \2", s).lower()))


def process(args, cwd, allowed=(0,)):
    start = time.perf_counter()
    with tempfile.TemporaryFile() as out:
        child = subprocess.Popen(args, cwd=cwd, stdout=out)
        _, status, usage = os.wait4(child.pid, 0)
        child.returncode = os.waitstatus_to_exitcode(status)
        if child.returncode not in allowed:
            raise RuntimeError((args, child.returncode))
        out.seek(0)
        return out.read().decode(), [
            round(1000 * (time.perf_counter() - start), 2),
            round(1000 * (usage.ru_utime + usage.ru_stime), 2),
            usage.ru_maxrss,
        ]


def fixture(directory, name, cli):
    archive = directory / "src.tar"
    root = directory / name
    root.mkdir()
    subprocess.run(
        ["git", "archive", "-o", archive, PLAN["revision"], *NAMES[name]],
        cwd=ROOT,
        check=True,
    )
    with tarfile.open(archive) as tar:
        tar.extractall(root, filter="data")
    subprocess.run(["git", "init", "-q"], cwd=root, check=True)
    subprocess.run(["git", "add", "."], cwd=root, check=True)
    subprocess.run(
        [
            "git",
            "-c",
            "user.name=bench",
            "-c",
            "user.email=b@localhost",
            "commit",
            "-qm",
            "fixture",
        ],
        cwd=root,
        check=True,
    )
    _, cost = process(["node", cli, "map", "--json"], root)
    path = root / ".foker/project-map.json"
    project = json.loads(path.read_text())
    ids = {
        f["id"]
        for f in project["files"]
        if f["kind"] != "generated" and f["parse_status"] != "skipped"
    }
    tracked = subprocess.check_output(
        ["git", "ls-files"], cwd=root, text=True
    ).splitlines()
    # Rust has no map candidates. The fixed archive is the source corpus of the text arms.
    ids.update(p for p in tracked if p.startswith("crates/") and p.endswith(".rs"))
    lines = {
        p: (root / p).read_text().splitlines()
        for p in sorted(ids)
        if Path(p).suffix in CODE
    }
    return (
        root,
        project,
        lines,
        {
            "cli_wall_cpu_ms_rss_kib": cost,
            "map_bytes": path.stat().st_size,
            "map_files": len(project["files"]),
            "text_files": len(lines),
        },
    )


def pack_blocks(pack):
    ids = [f["id"] for f in pack["files"]]
    blocks = {p: [] for p in ids}
    current = None
    for line in pack["rendered"].splitlines():
        tag = re.match(r'<foker:file id="([^"]+)"', line)
        if tag:
            current = tag[1]
        elif line.startswith(("</foker:", "<foker:", "## ")):
            current = None
        elif line in blocks:
            current = line
        elif current in blocks:
            blocks[current].append(line.strip())
    return ids, blocks


def lexical(lines, query):
    terms = words(query)
    matched = {}
    df = collections.Counter()
    for path, source in lines.items():
        hits = [(i, words(line) & terms) for i, line in enumerate(source)]
        hits = [(i, overlap) for i, overlap in hits if overlap]
        if hits:
            df.update(set.union(*(overlap for _, overlap in hits)))
            matched[path] = hits
    scored = []
    for path, hits in matched.items():
        for i, overlap in hits:
            score = sum(math.log1p(len(lines) / df[x]) for x in sorted(overlap))
            scored.append((-score, path, i))
    return [(p, i) for _, p, i in sorted(scored)]


def alternatives(arm, root, project, lines, query):
    if arm == "A":
        pattern = "|".join(map(re.escape, query.split()))
        out, cost = process(
            [
                "rg",
                "--sort",
                "path",
                "-in",
                "--no-heading",
                "--color=never",
                "-e",
                pattern,
                "--",
                *lines,
            ],
            root,
            (0, 1),
        )
        pairs = [s.split(":", 2) for s in out.splitlines()]
        return [(p, int(i) - 1) for p, i, _ in pairs], cost
    ast = [
        (s["id"].split("#")[0], s["range"]["start"]["line"])
        for s in project["symbols"]
        if s["name"] in query.split() and s["id"].split("#")[0] in lines
    ]
    if arm == "D":
        return ast, None
    lex = lexical(lines, query)
    if arm == "C":
        return lex, None
    scores = collections.Counter()
    for ranking in (ast, lex):
        for rank, pair in enumerate(ranking[:128], 1):
            scores[pair] += 1 / (60 + rank)
    seeds = {p for p, _ in ast[:8]}
    neighbors = {
        edge["from"]
        for edge in project["edges"]
        if edge["kind"] == "uses_symbol" and edge["to"].split("#")[0] in seeds
    }
    for pair in scores:
        if pair[0] in neighbors:
            scores[pair] += 1 / 120
    return sorted(scores, key=lambda pair: (-scores[pair], pair)), None


def metrics(ids, blocks, gold, used, source):
    grades = {p: g for p, _, _, g in gold}
    top = ids[: PLAN["k"]]
    common = set(top) & grades.keys()
    dcg = lambda gains: sum(
        (2**g - 1) / math.log2(rank + 2) for rank, g in enumerate(gains)
    )
    evidence = []
    for p, n, marker, _ in gold:
        assert marker in source[p][n - 1], (p, n)
        evidence.append(any(marker in s for s in blocks.get(p, [])))
    seen = set()
    duplicate = 0
    for p, block in blocks.items():
        for s in block:
            if s.strip() and (p, s) in seen:
                duplicate += tokens(s)
            seen.add((p, s))
    # Only marked literal substrings are credited as a lower bound on useful text.
    relevant = sum(tokens(row[2]) for row, found in zip(gold, evidence) if found)
    return {
        "recall_k": len(common) / len(grades),
        "precision_k": len(common) / PLAN["k"],
        "mrr": next((1 / i for i, p in enumerate(ids, 1) if p in grades), 0),
        "ndcg_k": dcg([grades.get(p, 0) for p in top])
        / dcg(sorted(grades.values(), reverse=True)[: PLAN["k"]]),
        "recall": len(set(ids) & grades.keys()) / len(grades),
        "precision": len(set(ids) & grades.keys()) / max(1, len(ids)),
        "fragment_recall": sum(evidence) / len(evidence),
        "definition_recall": sum(v for v, row in zip(evidence, gold) if row[3] == 2)
        / sum(row[3] == 2 for row in gold),
        "tokens": used,
        "marked_tokens": relevant,
        "repeated_line_tokens": duplicate,
        "missing_fragments": evidence.count(False),
        "followup_line_tokens": sum(
            tokens(source[p][n - 1])
            for (p, n, _, _), hit in zip(gold, evidence)
            if not hit
        ),
    }


def run(args):
    rows = []
    resources = {}
    with tempfile.TemporaryDirectory(prefix="fsde6-") as tmp:
        for name in NAMES:
            cases = [
                case
                for case in PLAN["cases"]
                if case[1] == name and case[0] in args.splits
            ]
            if not cases:
                continue
            root, project, lines, resources[name] = fixture(Path(tmp), name, args.cli)
            for split, _, q, gold in cases:
                for arm in args.arms:
                    for budget in PLAN["budgets"]:
                        row = {
                            "split": split,
                            "fixture": name,
                            "query": q,
                            "arm": arm,
                            "budget": budget,
                        }
                        wall = time.perf_counter()
                        cpu = time.process_time()
                        if arm in "BF":
                            raw, cost = process(
                                [
                                    "node",
                                    args.cli,
                                    "context",
                                    q,
                                    "--budget",
                                    str(budget),
                                    "--json",
                                ],
                                root,
                                (0, 2),
                            )
                            reply = json.loads(raw)
                            if not reply["ok"]:
                                assert (
                                    budget == 500
                                    and reply["errors"][0]["code"] == "FKR-INP-001"
                                )
                                rows.append(dict(row, rejected=True))
                                continue
                            pack = reply["data"]
                            ids, blocks = pack_blocks(pack)
                            used = pack["budget"]["used"]
                        else:
                            ranked, cost = alternatives(arm, root, project, lines, q)
                            blocks = collections.defaultdict(list)
                            used = 0
                            for p, i in ranked:
                                s = lines[p][i].strip()
                                size = tokens(f"{p}:{i + 1}: {s}\n")
                                if used + size <= budget:
                                    blocks[p].append(s)
                                    used += size
                                if used >= budget - 1:
                                    break
                            ids = list(blocks)
                        row["wall_ms"] = (time.perf_counter() - wall) * 1000
                        row["cpu_ms"] = (time.process_time() - cpu) * 1000 + (
                            cost[1] if cost else 0
                        )
                        row["rss_kib"] = (
                            cost[2]
                            if cost
                            else resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
                        )
                        refs = [
                            m
                            for p, block in blocks.items()
                            for line in block
                            if (
                                m := re.fullmatch(
                                    r"(.+?)#(.+) \[(\d+):(\d+),(\d+):(\d+)\) \(0-based, byte columns\) (blake3:[a-f0-9]+)",
                                    line,
                                )
                            )
                        ]
                        indexed = {f["id"]: f["hash"] for f in project["files"]}
                        row["references"] = len(refs)
                        row["verified_references"] = sum(
                            indexed.get(m[1]) == m[7]
                            and int(m[3]) < len(lines[m[1]])
                            and m[2].split(".")[-1] in lines[m[1]][int(m[3])]
                            and (int(m[3]), int(m[4])) <= (int(m[5]), int(m[6]))
                            for m in refs
                        )
                        assert used <= budget
                        rows.append(
                            dict(row, **metrics(ids, blocks, gold, used, lines))
                        )
    return {"fixture_index": resources, "rows": rows}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cli", type=Path, default=ROOT / "packages/cli/dist/bin.js")
    parser.add_argument("--arms", choices=["B", "ACDEF", "F", "ACDE"], required=True)
    parser.add_argument(
        "--splits", nargs="+", choices=["cal", "eval"], default=["cal", "eval"]
    )
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    args.cli = args.cli.resolve()
    args.out.write_text(json.dumps(run(args), indent=1) + "\n")
