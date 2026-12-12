#!/usr/bin/env python3
import difflib
import glob
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
MARKER = re.compile(r"^(?:async )?(?:function |def )?(task\d\d)\b")


def blocks(path):
    result, current = {}, None
    for line in open(path, encoding="utf-8").read().splitlines():
        match = MARKER.match(line)
        if match:
            current = match.group(1)
            result[current] = []
        if current:
            result[current].append(line)
    for key in result:
        while result[key] and result[key][-1] == "":
            result[key].pop()
    return result


def check(name):
    expected = blocks(os.path.join(HERE, "expected", name))
    actual = blocks(os.path.join(HERE, name))
    done = 0
    print(f"\n{name}")
    for task, lines in expected.items():
        got = actual.get(task)
        if got == lines:
            done += 1
            print(f"  ✓ {task}")
            continue
        print(f"  ✗ {task}")
        for row in difflib.unified_diff(lines, got or [], "expected", "yours", n=0, lineterm=""):
            if not row.startswith(("---", "+++", "@@")):
                print("      " + row)
    print(f"  {done}/{len(expected)}")
    return done, len(expected)


def main():
    if len(sys.argv) != 2:
        print("usage: ./check.py 01")
        sys.exit(1)
    names = sorted(os.path.basename(p) for p in glob.glob(os.path.join(HERE, "expected", sys.argv[1] + "-*")))
    if not names:
        print("no such module: " + sys.argv[1])
        sys.exit(1)
    total = [check(n) for n in names]
    print(f"\nразом: {sum(d for d, _ in total)}/{sum(t for _, t in total)}")


main()
