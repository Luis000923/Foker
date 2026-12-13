#!/usr/bin/env bash
# FPC-002 · Lost update de `git notes add` concurrente, sin Foker (git puro).
# Controles: seq (negativo), conc-same (mismo worktree), conc-wt (worktrees distintos).
# Uso: race.sh MODE N   (MODE: seq | conc-wt | conc-same)
set -u
MODE=$1; N=$2
T=$(mktemp -d); cd "$T"
git init -q -b main r && cd r
git -c user.name=t -c user.email=t@t commit -q --allow-empty -m base
git worktree add -q -b b ../wt
lost=0; lockfail=0
for i in $(seq 1 "$N"); do
  a=$(git -c user.name=t -c user.email=t@t commit-tree -m "a$i" HEAD^{tree})
  b=$(git -c user.name=t -c user.email=t@t commit-tree -m "b$i" HEAD^{tree})
  other=../wt; [ "$MODE" = conc-same ] && other=.
  if [ "$MODE" = seq ]; then
    git notes --ref=refs/notes/x add -f -m A "$a" 2>/dev/null || lockfail=$((lockfail+1))
    (cd $other && git notes --ref=refs/notes/x add -f -m B "$b" 2>/dev/null) || lockfail=$((lockfail+1))
  else
    git notes --ref=refs/notes/x add -f -m A "$a" 2>/dev/null & p1=$!
    (cd $other && git notes --ref=refs/notes/x add -f -m B "$b" 2>/dev/null) & p2=$!
    wait $p1 || lockfail=$((lockfail+1)); wait $p2 || lockfail=$((lockfail+1))
  fi
  # Nota perdida: ambos comandos terminaron con 0 pero falta alguna nota.
  okA=$(git notes --ref=refs/notes/x show "$a" >/dev/null 2>&1 && echo 1 || echo 0)
  okB=$(git notes --ref=refs/notes/x show "$b" >/dev/null 2>&1 && echo 1 || echo 0)
  [ "$okA$okB" != 11 ] && lost=$((lost+1))
done
echo "mode=$MODE n=$N exit_nonzero=$lockfail rounds_with_missing_note=$lost"
rm -rf "$T"
