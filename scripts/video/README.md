# Demo video pipeline

The submission video is generated, not screen-recorded, so it can be rebuilt after any UI change.

1. `tts.mjs` turns each line of `narration.txt` into `vo/n1.wav` … `vo/n8.wav` with OpenAI text-to-speech (`gpt-4o-mini-tts`, voice `cedar`; needs `OPENAI_API_KEY`). The first cut used macOS `say`, which sounded robotic.
2. `capture.mjs` drives the live site with Playwright and saves one JPEG per frame with its own duration (drags are stepped frame by frame, so motion is smooth whatever the capture speed).
3. `assemble.mjs` stretches each scene to its narration and writes the ffmpeg concat list and `deadreckon.srt` captions.
4. `mux.sh` adds the voiceover and a quiet synthesized drone (sine waves, no third-party music) and encodes 1080p H.264.

```bash
export DR_VIDEO_DIR=/tmp/deadreckon-video
node scripts/video/tts.mjs && node scripts/video/capture.mjs && node scripts/video/assemble.mjs && bash scripts/video/mux.sh
```
