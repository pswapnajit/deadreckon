#!/bin/bash
set -e
cd "${DR_VIDEO_DIR:-/tmp/deadreckon-video}"
read -a S <<< "$(node -e "const s=require('./starts.json');console.log(s.starts.map(x=>Math.round((x+0.35)*1000)).join(' '), s.total.toFixed(2))")"
TOTAL=${S[8]}
inputs=""; filt=""
for i in 1 2 3 4 5 6 7 8; do inputs="$inputs -i vo/n$i.wav"; d=${S[$((i-1))]}; filt="$filt[$i:a]adelay=${d}|${d}[a$i];"; done
FADE=$(echo "$TOTAL-2.5" | bc)
ffmpeg -loglevel error -y -f concat -safe 0 -i frames.txt $inputs \
 -f lavfi -t $TOTAL -i "aevalsrc=0.5*sin(2*PI*55*t)*(0.6+0.4*sin(2*PI*0.07*t))+0.3*sin(2*PI*82.41*t)*(0.6+0.4*sin(2*PI*0.05*t+1))+0.15*sin(2*PI*110.3*t):s=48000:c=stereo" \
 -filter_complex "${filt}[9:a]volume=0.04,lowpass=f=300,afade=t=in:d=2,afade=t=out:st=${FADE}:d=2.5[bg];[a1][a2][a3][a4][a5][a6][a7][a8][bg]amix=inputs=9:normalize=0,alimiter=limit=0.95[aout];[0:v]fps=30,scale=1920:1080:flags=lanczos,format=yuv420p[vout]" \
 -map "[vout]" -map "[aout]" -c:v libx264 -preset veryslow -crf 21 -tune stillimage -c:a aac -b:a 128k -movflags +faststart -t $TOTAL deadreckon-demo.mp4
ffprobe -v error -show_entries format=duration,size -of csv=p=0 deadreckon-demo.mp4
