# pipe.sh cut|up : bring everything newly drawn (jobs4, jobs5) through cutting or sharpening
for f in $(python3 -c "import json;print(*[j['out'] for j in json.load(open('jobs4.json'))])"); do b=$(basename $f); case $b in s_bear.png|s_mill.png) continue;; esac; cp --update=none $f new/out/; done
[ -e out/s_mill_1.png ] && cp out/s_mill_1.png new/out/s_mill.png; [ -n "$BEAR" ] && cp out/s_bear_$BEAR.png new/out/s_bear.png
cd new; if [ $1 = up ]; then ../../real/env/bin/python ../up.py out/s_*.png; else ../../real/env/bin/python ../cut.py out/[rpt]_*.png; fi; echo done $1
