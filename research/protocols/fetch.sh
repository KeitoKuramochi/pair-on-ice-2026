#!/bin/bash
# sources.csv の URL を 3 秒おきに 1 件ずつ pdf/ へ保存（既にあればスキップ）
cd "$(dirname "$0")"
tail -n +2 sources.csv | while IFS=, read ev season seg url fetched; do
  f=pdf/${ev}_${seg}.pdf
  [ -s "$f" ] && continue
  curl -s -m 60 -A "Mozilla/5.0" -o "$f" "$url"; echo "$f $(stat -f%z "$f")"; sleep 3
done
