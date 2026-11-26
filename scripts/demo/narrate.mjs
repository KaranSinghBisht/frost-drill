// ElevenLabs narration with character timestamps. Responses are cached under
// docs/demo/raw/ (gitignored) so re-recording does not spend credits again.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const VOICE = { id: 'nPczCjzI2devNBz1zQrb', name: 'Brian' };
const MODEL = 'eleven_multilingual_v2';
const SETTINGS = { stability: 0.55, similarity_boost: 0.75, style: 0.1, use_speaker_boost: true };
export const narrationCredit = `ElevenLabs synthetic voice (${VOICE.name}, ${MODEL})`;

async function synthesize(text, context, cacheDir) {
  // Keyed on the spoken text only: rewording one scene must not re-bill its neighbours.
  const key = createHash('sha256').update(JSON.stringify([VOICE.id, MODEL, SETTINGS, text])).digest('hex').slice(0, 16);
  const cache = path.join(cacheDir, `voice-${key}.json`);
  try {
    return JSON.parse(await readFile(cache, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) throw new Error('Set ELEVENLABS_API_KEY (see .env.example) to generate narration.');
  const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE.id}/with-timestamps?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, model_id: MODEL, voice_settings: SETTINGS, ...context }),
  });
  if (!response.ok) throw new Error(`ElevenLabs request failed with HTTP ${response.status}.`);
  const result = await response.json();
  await writeFile(cache, JSON.stringify(result));
  return result;
}

/** Returns the audio file plus the start and end time of every narrated line. */
export async function narrateScene(scene, index, scenes, cacheDir) {
  const spoken = scene.lines.map(line => line.say);
  const text = spoken.join(' ');
  const joined = other => other?.lines.map(line => line.say).join(' ');
  const context = { previous_text: joined(scenes[index - 1]), next_text: joined(scenes[index + 1]) };
  const { audio_base64: audio, alignment } = await synthesize(text, context, cacheDir);
  const file = path.join(cacheDir, `scene-${index}.mp3`);
  await writeFile(file, Buffer.from(audio, 'base64'));
  const starts = alignment.character_start_times_seconds;
  const ends = alignment.character_end_times_seconds;
  if (starts.length !== text.length) throw new Error(`Alignment for scene ${index + 1} does not match its text.`);
  let offset = 0;
  const lines = spoken.map(line => {
    const timing = { start: starts[offset], end: ends[offset + line.length - 1] };
    offset += line.length + 1;
    return timing;
  });
  return { file, duration: ends.at(-1), lines };
}
