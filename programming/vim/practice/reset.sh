#!/bin/bash
set -e
cd "$(dirname "$0")"
if [ -z "$1" ]; then
  echo "usage: ./reset.sh 01"
  exit 1
fi
for f in original/"$1"-*; do
  cp "$f" .
  echo "reset $(basename "$f")"
done
