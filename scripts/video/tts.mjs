// Narration: one OpenAI TTS clip per line of narration.txt → vo/n1.wav … vo/n8.wav.
// Needs OPENAI_API_KEY in the environment. Run from $DR_VIDEO_DIR.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const key = process.env.OPENAI_API_KEY;
if (!key) throw new Error('Set OPENAI_API_KEY');
const here = new URL('.', import.meta.url).pathname;
const lines = fs.readFileSync(here + 'narration.txt', 'utf8').trim().split('\n').filter(Boolean);
fs.mkdirSync('vo', { recursive: true });

await Promise.all(lines.map(async (input, i) => {
  const r = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: 'gpt-4o-mini-tts', voice: 'cedar', input, response_format: 'wav',
      instructions: 'Warm, natural documentary narrator telling a quietly intriguing story, with a faint late-night, candlelit hush. Relaxed natural pace, clear diction, real human intonation and pauses. Never robotic, never salesy.',
    }),
  });
  if (!r.ok) throw new Error(`line ${i + 1}: ${r.status} ${await r.text()}`);
  const raw = `vo/raw${i + 1}.wav`;
  fs.writeFileSync(raw, Buffer.from(await r.arrayBuffer()));
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', raw, '-ar', '48000', '-ac', '2', `vo/n${i + 1}.wav`]);
  console.log('ok', i + 1);
}));
