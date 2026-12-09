"""Perfil FSDE de consumo real a partir de transcripciones locales (Claude Code y Codex).

Uso: python3 scripts/fsde-transcripts.py [--match Foker] [--json salida.json]

Solo lee archivos del usuario y emite agregados; nunca imprime contenido de mensajes.
- Claude Code: ~/.claude/projects/<proyecto>/*.jsonl. Tokens medidos = campo `usage` de cada
  respuesta del modelo (deduplicado por id de mensaje). Bytes de resultados de herramientas
  agrupados por herramienta; los tokens de esa agrupación son estimados (bytes-lf/3.2).
- Codex: ~/.codex/sessions/**/rollout-*.jsonl filtrados por `cwd`. Tokens medidos = último
  `token_count.total_token_usage` de la sesión.
Python >= 3.12, sin dependencias.
"""

import argparse
import json
import math
from collections import Counter, defaultdict
from pathlib import Path

HOME = Path.home()


def est(n_bytes):
    return math.ceil(n_bytes * 5 / 16)


def text_bytes(content):
    if isinstance(content, str):
        return len(content.encode())
    total = 0
    for c in content or []:
        if isinstance(c, dict):
            if c.get("type") == "text":
                total += len(c.get("text", "").encode())
            elif c.get("type") == "image":
                total += 0  # las imágenes se cuentan aparte, no por bytes de texto
    return total


def tool_family(name):
    if name.startswith("mcp__"):
        server = name.split("__")[1]
        return f"mcp:{server}"
    return name


def claude_session(path):
    usage_by_msg = {}
    tool_names = {}
    result_bytes = Counter()
    result_calls = Counter()
    user_text = 0
    compactions = 0
    for line in path.open(encoding="utf-8", errors="replace"):
        try:
            e = json.loads(line)
        except ValueError:
            continue
        if e.get("isCompactSummary") or e.get("subtype") == "compact_boundary":
            compactions += 1
        msg = e.get("message") or {}
        if e.get("type") == "assistant" and isinstance(msg, dict):
            if msg.get("usage") and msg.get("id"):
                usage_by_msg[msg["id"]] = msg["usage"]
            for c in msg.get("content") or []:
                if isinstance(c, dict) and c.get("type") == "tool_use":
                    tool_names[c["id"]] = tool_family(c.get("name", "?"))
        elif e.get("type") == "user" and isinstance(msg, dict):
            content = msg.get("content")
            if isinstance(content, str):
                user_text += len(content.encode())
            for c in content if isinstance(content, list) else []:
                if not isinstance(c, dict):
                    continue
                if c.get("type") == "tool_result":
                    fam = tool_names.get(c.get("tool_use_id"), "?")
                    result_bytes[fam] += text_bytes(c.get("content"))
                    result_calls[fam] += 1
                elif c.get("type") == "text":
                    user_text += len(c.get("text", "").encode())
    keys = ["input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens", "output_tokens"]
    totals = {k: sum(u.get(k, 0) or 0 for u in usage_by_msg.values()) for k in keys}
    ordered = list(usage_by_msg.values())
    windows = [
        (u.get("input_tokens", 0) or 0)
        + (u.get("cache_creation_input_tokens", 0) or 0)
        + (u.get("cache_read_input_tokens", 0) or 0)
        for u in ordered
    ]
    return {
        "client": "claude-code",
        "session": path.stem[:8],
        "project": path.parent.name[-40:],
        "requests": len(ordered),
        "measured": totals,
        "first_request_context": windows[0] if windows else None,
        "max_request_context": max(windows) if windows else None,
        "compactions": compactions,
        "tool_result_bytes": dict(result_bytes.most_common()),
        "tool_calls": dict(result_calls.most_common()),
        "user_text_bytes": user_text,
    }


def codex_sessions(match):
    out = []
    for path in sorted((HOME / ".codex/sessions").glob("**/rollout-*.jsonl")):
        cwd, last, calls = None, None, Counter()
        out_bytes = Counter()
        for line in path.open(encoding="utf-8", errors="replace"):
            try:
                e = json.loads(line)
            except ValueError:
                continue
            p = e.get("payload") or {}
            if e.get("type") == "session_meta":
                cwd = p.get("cwd")
            if p.get("type") == "token_count" and (p.get("info") or {}).get("total_token_usage"):
                last = p["info"]["total_token_usage"]
            if p.get("type") in {"function_call", "custom_tool_call"}:
                calls[p.get("name", "?")] += 1
            if p.get("type") in {"function_call_output", "custom_tool_call_output"}:
                o = p.get("output")
                out_bytes["tool_output"] += len((o if isinstance(o, str) else json.dumps(o)).encode())
        if cwd and match in cwd and last:
            out.append(
                {
                    "client": "codex",
                    "session": path.stem[-8:],
                    "measured": last,
                    "tool_calls": dict(calls),
                    "tool_result_bytes": dict(out_bytes),
                }
            )
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--match", default="Foker")
    ap.add_argument("--json", type=Path)
    a = ap.parse_args()
    sessions = [
        claude_session(p)
        for d in sorted((HOME / ".claude/projects").glob(f"*{a.match}*"))
        for p in sorted(d.glob("*.jsonl"))
    ]
    sessions += codex_sessions(a.match)
    agg = defaultdict(int)
    by_tool = Counter()
    for s in sessions:
        if s["client"] != "claude-code":
            continue
        for k, v in s["measured"].items():
            agg[k] += v
        by_tool.update(s["tool_result_bytes"])
    summary = {
        "claude_sessions": sum(s["client"] == "claude-code" for s in sessions),
        "codex_sessions": sum(s["client"] == "codex" for s in sessions),
        "claude_measured_tokens": dict(agg),
        "claude_tool_result_bytes": dict(by_tool.most_common()),
        "claude_tool_result_tokens_est": {k: est(v) for k, v in by_tool.most_common()},
    }
    report = {"schema": "foker.fsde.transcripts/v1", "summary": summary, "sessions": sessions}
    if a.json:
        a.json.write_text(json.dumps(report, ensure_ascii=False, indent=1) + "\n")
    print(json.dumps(summary, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
