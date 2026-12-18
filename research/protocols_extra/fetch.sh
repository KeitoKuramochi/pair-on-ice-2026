#!/bin/bash
# sources.csv の URL を 3 秒おきに 1 件ずつ ../../data_private/protocols_extra/pdf/ へ保存（既にあればスキップ）
cd "$(dirname "$0")"
D=../../data_private/protocols_extra/pdf; mkdir -p "$D"
tail -n +2 sources.csv | while IFS=, read ev season seg url; do
  f=$D/${ev}_${seg}.pdf
  [ -s "$f" ] && continue
  curl -s -m 60 -A "Mozilla/5.0" -o "$f" "$url"; echo "$f $(stat -f%z "$f")"; sleep 3
done
