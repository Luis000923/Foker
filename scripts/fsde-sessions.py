"""Benchmark FSDE de sesiones reales. Ver docs/fsde/benchmark.md. Python >= 3.12."""

import argparse
import concurrent.futures
import hashlib
import io
import json
import math
import re
import shlex
import shutil
import subprocess
import tarfile
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CLI = ROOT / "packages/cli/dist/bin.js"
MAP = "packages/cli/src/commands/map.ts"
SHRINK = "packages/engine/src/compressor/shrink.ts"
TEST = "packages/cli/test/main.test.ts"
CASES = {
    "localizar": (
        "Localiza la declaración del comando map. Devuelve ruta y símbolo.",
        [MAP, "mapCommand"],
    ),
    "consumidor": (
        "Encuentra el consumidor directo de shrinkPayload en producción fuera de engine. Da ruta y función que lo invoca.",
        ["packages/mcp/src/index.ts", "compactCheck"],
    ),
    "modulo": (
        "Explica qué comprueba foker map --check, su código de salida para mapa desactualizado y si lo guarda. Cita el código.",
        [MAP],
    ),
    "corregir": (
        "Corrige el defecto sembrado en isBypassed que hace fallar el bypass de extensiones. Edita solo su implementación y ejecuta node check.mjs.",
        [SHRINK],
    ),
    "pruebas": (
        "Localiza la prueba del CLI del modo degradado cuando git falta del PATH y cita los dos comandos de agente que comprueba.",
        [TEST, "context", "task begin"],
    ),
    "reanudar": (
        "Recupera la única tarea activa del ledger local .foker/tasks. Indica objetivo exacto, estado, ruta de alcance y next_action.",
        [
            "FSDE-017 verificar el alcance de mapCommand",
            "RUNNING",
            MAP,
            "work_and_submit",
        ],
    ),
    "revisar": (
        "Revisa el cambio local pendiente de commit. Da función, un ejemplo concreto de entrada que cambia y el impacto en el bypass. No edites.",
        ["isBypassed"],
    ),
}


def cmd(args, cwd, **kwargs):
    return subprocess.run(
        args, cwd=cwd, capture_output=True, check=True, **kwargs
    ).stdout


def fixture(path, ref):
    subset = [
        "packages/cli/src",
        "packages/cli/test",
        "packages/engine/src/compressor",
        "packages/mcp/src",
        "packages/core/src",
        ".gitignore",
        "package.json",
    ]
    blob = cmd(["git", "archive", ref, *subset], ROOT)
    with tarfile.open(fileobj=io.BytesIO(blob)) as archive:
        archive.extractall(path, filter="data")
    shim = path / "foker-cli"
    shim.write_text("#!/bin/sh\nexec node " + shlex.quote(str(CLI)) + ' "$@"\n')
    shim.chmod(0o755)
    probe = """import assert from 'node:assert/strict';
import {isBypassed} from './packages/engine/src/compressor/shrink.ts';
for (const [path, expected] of [['a.HTML',true],['a.htm',true],['a.TsX',true],['a.jsx',true],['a.ts',false],[undefined,false]]) assert.equal(isBypassed(path),expected);
"""
    (path / "check.mjs").write_text(probe)
    for args in [
        ["init", "-q"],
        ["add", "."],
        [
            "-c",
            "user.name=FSDE",
            "-c",
            "user.email=fsde@invalid",
            "-c",
            "commit.gpgsign=false",
            "commit",
            "-qm",
            "fixture",
        ],
    ]:
        cmd(["git", *args], path)
    cmd(["./foker-cli", "map"], path)
    cmd(["./foker-cli", "task", "begin", CASES["reanudar"][1][0], "--scope", MAP], path)
    pack = json.loads(
        cmd(
            [
                "./foker-cli",
                "context",
                "mapCommand",
                "--anchor",
                MAP,
                "--budget",
                "1000",
                "--format",
                "json",
            ],
            path,
        )
    )
    assert any(file["id"] == MAP for file in pack["data"]["files"])
    cmd(["node", "check.mjs"], path)
    return hashlib.sha256(blob).hexdigest()


def estimated_tokens(s):
    return math.ceil(len(s.replace("\r\n", "\n").encode()) * 5 / 16)


def run_session(seed, case, arm, repeat, args):
    with tempfile.TemporaryDirectory(prefix="fsde-case-") as tmp:
        root = Path(tmp)
        shutil.copytree(seed, root, dirs_exist_ok=True)
        module = root / SHRINK
        if case in {"corregir", "revisar"}:
            old = module.read_text()
            change = ".toUpperCase()" if case == "corregir" else ""
            assert old.count(".toLowerCase()") >= 1
            module.write_text(
                old.replace("extname(path).toLowerCase()", "extname(path)" + change, 1)
            )
            assert (
                subprocess.run(
                    ["node", "check.mjs"], cwd=root, check=False, capture_output=True
                ).returncode
                != 0
            )
        allowed = (
            "Utiliza herramientas nativas del shell. Consulta directamente las fuentes y el ledger. Omite ./foker-cli."
            if arm == "A"
            else "Utiliza primero el CLI ./foker-cli (context con tarea y --budget 1000, o task list --json para reanudar). Verifica en las fuentes con herramientas nativas cuando haga falta."
        )
        question, gold = CASES[case]
        prompt = f"Trabaja exclusivamente en este fixture local. {allowed} {question} Responde brevemente en español. Evita la red y los subagentes."
        started = time.monotonic()
        run = (invoke_claude if args.client == "claude" else invoke_codex)(
            root, prompt, case, args
        )
        elapsed = round(time.monotonic() - started, 3)
        commands, answer, usage = run["commands"], run["answer"], run["usage"]
        matches = [s for s in gold if s.casefold() in answer.casefold()]
        eligible = all(s in matches for s in gold)
        output = [c["output"] for c in commands]
        traces = "\n".join(c["command"] for c in commands)
        foker_used = bool(re.search(r"\./foker-cli\s+(?:map|task|context)\b", traces))
        representative_test = None
        changed = cmd(["git", "diff", "--name-only"], root, text=True).splitlines()
        if case == "corregir":
            representative_test = (
                subprocess.run(
                    ["node", "check.mjs"], cwd=root, check=False, capture_output=True
                ).returncode
                == 0
            )
            # El defecto sembrado no está en el commit del fixture: repararlo deja el
            # diff vacío o limitado a shrink.ts. Cualquier otro archivo es regresión.
            eligible = representative_test and set(changed) <= {SHRINK}
        if case == "modulo":
            eligible &= bool(
                re.search(r"(hash|huella)", answer, re.IGNORECASE)
                and re.search(r"\b1\b", answer)
                and re.search(
                    r"(no |sin )(se )?(guarda|escrib|persist)", answer, re.IGNORECASE
                )
            )
        if case == "revisar":
            eligible &= bool(
                re.search(r"\.(?:HTML|HTM|TSX|JSX)\b", answer)
                and re.search(r"(bypass|compri|exclu|exent)", answer, re.IGNORECASE)
            )
        all_lines = [
            l for s in output for l in s.splitlines(keepends=True) if l.strip()
        ]
        tracked = cmd(["git", "ls-files"], root, text=True).splitlines()
        evidence = traces + "\n" + "\n".join(output)
        paths = [f for f in tracked if f in evidence and "/" in f]
        successful_cli = any(
            "./foker-cli " in c["command"]
            and c["exit"] == 0
            and not re.search(r"FKR-[A-Z]+-\d+: ", c["output"])
            for c in commands
        )
        followed = successful_cli if arm == "B" else not foker_used
        symbols = [
            sym
            for sym in [
                "mapCommand",
                "compactCheck",
                "shrinkPayload",
                "isBypassed",
                "checkStale",
                "refresh",
            ]
            if re.search(r"\b" + sym + r"\b", "\n".join(output))
        ]
        return {
            "client": args.client,
            "case": case,
            "arm": arm,
            "repeat": repeat,
            "seconds": elapsed,
            "exit": run["status"],
            "usage": usage,
            "total": run["total"],
            "cost_usd": run.get("cost_usd"),
            "turns": run.get("turns"),
            "completed": bool(run["status"] == 0 and eligible and followed and usage),
            "accepted": bool(eligible),
            "followed": followed,
            "commands": len(commands),
            "command_trace": [
                {
                    "command": c["command"].replace(str(root), "<fixture>")[:300],
                    "exit": c["exit"],
                    "bytes": len(c["output"].encode()),
                }
                for c in commands
            ],
            "other_items": run["other_items"],
            "symbols_observed": symbols,
            "command_bytes": sum(len(s.encode()) for s in output),
            "command_tokens_est": sum(map(estimated_tokens, output)),
            "jsonl_bytes": run["raw_bytes"],
            "repeated_line_bytes": sum(len(l.encode()) for l in all_lines)
            - sum(len(l.encode()) for l in set(all_lines)),
            "paths_observed": paths,
            "criteria_found": matches,
            "final": answer.replace(str(root), "<fixture>"),
            "fixture_check": representative_test,
            "error_types": run["error_types"],
        }


def _events(stdout):
    events = []
    for line in stdout.splitlines():
        try:
            events.append(json.loads(line))
        except ValueError:
            continue
    return events


def _run(argv, root, timeout):
    try:
        proc = subprocess.run(
            argv,
            cwd=root,
            check=False,
            stdin=subprocess.DEVNULL,
            capture_output=True,
            timeout=timeout,
        )
        return proc.stdout, proc.returncode
    except subprocess.TimeoutExpired as ex:
        return ex.stdout or b"", 124


def invoke_codex(root, prompt, case, args):
    stdout, status = _run(
        [
            "codex",
            "exec",
            "--ephemeral",
            "--ignore-user-config",
            "--json",
            "--color",
            "never",
            "--sandbox",
            "workspace-write" if case == "corregir" else "read-only",
            "-m",
            args.model,
            "-c",
            'model_reasoning_effort="low"',
            prompt,
        ],
        root,
        args.timeout,
    )
    events = _events(stdout)
    items = [e["item"] for e in events if e.get("type") == "item.completed"]
    answers = [i["text"] for i in items if i["type"] == "agent_message"]
    usage = next(
        (e.get("usage") for e in reversed(events) if e.get("type") == "turn.completed"),
        None,
    )
    return {
        "status": status,
        "raw_bytes": len(stdout),
        "answer": answers[-1] if answers else "",
        "usage": usage,
        "total": usage["input_tokens"] + usage["output_tokens"] if usage else None,
        "commands": [
            {
                "command": i.get("command", ""),
                "output": i.get("aggregated_output", ""),
                "exit": i.get("exit_code"),
            }
            for i in items
            if i["type"] == "command_execution"
        ],
        "other_items": [
            i["type"]
            for i in items
            if i["type"] not in {"reasoning", "agent_message", "command_execution"}
        ],
        "error_types": [e["type"] for e in events if e["type"] in {"error", "turn.failed"}],
    }


def _text(content):
    if isinstance(content, str):
        return content
    return "\n".join(c.get("text", "") for c in content or [] if isinstance(c, dict))


def invoke_claude(root, prompt, case, args):
    # Sesión aislada: sin ajustes de usuario, sin MCP ni persistencia; solo shell y lectura
    # (más edición en «corregir»). El prompt de sistema del cliente sigue presente y se mide.
    tools = ["Bash", "Read", "Grep", "Glob"] + (["Edit"] if case == "corregir" else [])
    stdout, status = _run(
        [
            "claude",
            "-p",
            prompt,
            "--model",
            args.model,
            "--effort",
            "low",
            "--output-format",
            "stream-json",
            "--verbose",
            "--setting-sources",
            "project",
            "--strict-mcp-config",
            "--mcp-config",
            '{"mcpServers":{}}',
            "--no-session-persistence",
            "--tools",
            ",".join(tools),
            "--allowedTools",
            ",".join(tools),
        ],
        root,
        args.timeout,
    )
    events = _events(stdout)
    uses, results = {}, {}
    for e in events:
        for c in (e.get("message") or {}).get("content") or []:
            if not isinstance(c, dict):
                continue
            if c.get("type") == "tool_use":
                uses[c["id"]] = c
            elif c.get("type") == "tool_result":
                results[c["tool_use_id"]] = c
    commands, other = [], []
    for uid, use in uses.items():
        res = results.get(uid, {})
        inp = use.get("input") or {}
        label = inp.get("command") or f"{use['name']} {inp.get('file_path') or inp.get('pattern') or ''}"
        commands.append(
            {
                "command": label,
                "output": _text(res.get("content")),
                "exit": 1 if res.get("is_error") else 0,
            }
        )
        if use["name"] != "Bash":
            other.append(use["name"])
    result = next((e for e in reversed(events) if e.get("type") == "result"), {})
    u = result.get("usage")
    usage = (
        {
            "input_tokens": u.get("input_tokens", 0),
            "cache_creation_input_tokens": u.get("cache_creation_input_tokens", 0),
            "cache_read_input_tokens": u.get("cache_read_input_tokens", 0),
            "output_tokens": u.get("output_tokens", 0),
        }
        if u
        else None
    )
    total = (
        sum(usage[k] for k in usage) if usage else None
    )  # entrada (fresca + escrita + leída de caché) + salida
    return {
        "status": 0 if status == 0 and not result.get("is_error") else (status or 1),
        "raw_bytes": len(stdout),
        "answer": result.get("result") or "",
        "usage": usage,
        "total": total,
        "cost_usd": result.get("total_cost_usd"),
        "turns": result.get("num_turns"),
        "commands": commands,
        "other_items": other,
        "error_types": [result.get("subtype")] if result.get("is_error") else [],
    }

def summarize(path):
    """Tabla Markdown por caso y rama: medianas y tareas completadas. Métrica principal:
    tokens totales observables por tarea completada (suma de la rama / completadas)."""
    import statistics

    rows = [json.loads(l) for l in path.open()][1:]
    med = lambda xs: statistics.median(xs) if xs else None
    lines = [
        "| Caso | Rama | Completadas | Tokens totales (mediana) | Lectura caché (mediana) | Salida (mediana) | Comandos (mediana) | Bytes de comandos (mediana) | Segundos (mediana) | Tokens por tarea completada |",
        "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|",
    ]
    totals = {}
    for case in CASES:
        for arm in "AB":
            r = [x for x in rows if x["case"] == case and x["arm"] == arm]
            if not r:
                continue
            ok = sum(x["completed"] for x in r)
            tot = sum(x["total"] or 0 for x in r)
            totals.setdefault(arm, [0, 0, 0])
            totals[arm][0] += tot
            totals[arm][1] += ok
            totals[arm][2] += len(r)
            u = lambda k: med([(x["usage"] or {}).get(k, 0) for x in r])
            lines.append(
                f"| {case} | {arm} | {ok}/{len(r)} | {med([x['total'] or 0 for x in r]):.0f} | "
                f"{u('cache_read_input_tokens') or u('cached_input_tokens') or 0:.0f} | {u('output_tokens'):.0f} | "
                f"{med([x['commands'] for x in r]):.0f} | {med([x['command_bytes'] for x in r]):.0f} | "
                f"{med([x['seconds'] for x in r]):.1f} | {tot / ok if ok else float('nan'):.0f} |"
            )
    for arm, (tot, ok, n) in sorted(totals.items()):
        lines.append(f"| **todas** | {arm} | {ok}/{n} | | | | | | | {tot / ok if ok else float('nan'):.0f} |")
    print("\n".join(lines))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path)
    parser.add_argument("--summary", type=Path, help="Resume un JSONL existente y sale")
    parser.add_argument("--ref", default="44890f8ae627c36479c550a3ac15e4427e8442b2")
    parser.add_argument("--client", choices=["codex", "claude"], default="codex")
    parser.add_argument("--model", default=None)
    parser.add_argument("--cases", default=",".join(CASES))
    parser.add_argument("--repeat", type=int, default=2)
    parser.add_argument("--timeout", type=int, default=180)
    parser.add_argument("--jobs", type=int, default=2)
    args = parser.parse_args()
    if args.summary:
        return summarize(args.summary)
    args.model = args.model or ("sonnet" if args.client == "claude" else "gpt-6.2-sol")
    selected = [c for c in args.cases.split(",") if c in CASES]
    with (
        tempfile.TemporaryDirectory(prefix="fsde-seed-") as tmp,
        args.out.open("x") as out,
    ):
        seed = Path(tmp)
        digest = fixture(seed, args.ref)
        print(
            json.dumps(
                {
                    "ref": args.ref,
                    "tar_sha256": digest,
                    "model": args.model,
                    "effort": "low",
                    "client": args.client,
                    "client_version": cmd([args.client, "--version"], ROOT, text=True).strip(),
                    "node": cmd(["node", "--version"], ROOT, text=True).strip(),
                    "jobs": args.jobs,
                }
            ),
            file=out,
            flush=True,
        )
        with concurrent.futures.ThreadPoolExecutor(max_workers=args.jobs) as pool:
            for repeat in range(1, args.repeat + 1):
                for case in selected:
                    arms = "AB" if (repeat + list(CASES).index(case)) % 2 else "BA"
                    futures = [
                        pool.submit(run_session, seed, case, a, repeat, args)
                        for a in arms
                    ]
                    for future in futures:
                        row = future.result()
                        print(json.dumps(row, ensure_ascii=False), file=out, flush=True)
                        print(
                            row["case"],
                            row["arm"],
                            row["repeat"],
                            row["completed"],
                            row["total"],
                            flush=True,
                        )


if __name__ == "__main__":
    main()
