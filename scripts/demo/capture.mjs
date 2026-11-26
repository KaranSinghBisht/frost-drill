// Captures device-pixel frames through the Chrome DevTools Protocol and muxes
// them with the narration. Frames keep their own timestamps, so the result
// stays in sync even when the page is idle and no new frame is produced.
import { execFileSync } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

export async function startCapture(context, page, dir) {
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const session = await context.newCDPSession(page);
  const frames = [];
  const writes = [];
  session.on('Page.screencastFrame', frame => {
    const file = path.join(dir, `${String(frames.length).padStart(6, '0')}.jpg`);
    frames.push({ file, time: frame.metadata.timestamp });
    writes.push(writeFile(file, Buffer.from(frame.data, 'base64')));
    session.send('Page.screencastFrameAck', { sessionId: frame.sessionId }).catch(() => undefined);
  });
  await session.send('Page.startScreencast', { format: 'jpeg', quality: 95, everyNthFrame: 1 });
  return async function stop() {
    await session.send('Page.stopScreencast');
    await Promise.all(writes);
    return frames;
  };
}

function concatList(frames, origin, total) {
  const before = frames.filter(frame => frame.time <= origin).at(-1);
  const kept = [...(before ? [{ ...before, time: origin }] : []), ...frames.filter(frame => frame.time > origin && frame.time < origin + total)];
  if (!kept.length) throw new Error('No frames were captured.');
  const lines = ['ffconcat version 1.0'];
  kept.forEach((frame, index) => {
    const until = index + 1 < kept.length ? kept[index + 1].time : origin + total;
    lines.push(`file '${frame.file}'`, `duration ${Math.max(until - frame.time, 0.001).toFixed(4)}`);
  });
  // The concat demuxer only honours the final duration if the file is repeated.
  lines.push(`file '${kept.at(-1).file}'`);
  return lines.join('\n') + '\n';
}

export async function encode({ frames, origin, total, audio, output, dir }) {
  const list = path.join(dir, 'frames.ffconcat');
  await writeFile(list, concatList(frames, origin, total));
  const args = ['-hide_banner', '-loglevel', 'warning', '-y', '-f', 'concat', '-safe', '0', '-i', list];
  for (const clip of audio) args.push('-i', clip.file);
  const filters = audio.map((clip, index) => `[${index + 1}:a]adelay=${Math.round(clip.start * 1000)}:all=1[a${index}]`);
  filters.push(`${audio.map((_, index) => `[a${index}]`).join('')}amix=inputs=${audio.length}:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11,apad,atrim=duration=${total},aresample=48000[audio]`);
  filters.push('[0:v]fps=30,scale=1920:1080:flags=lanczos,format=yuv420p[video]');
  args.push('-filter_complex', filters.join(';'), '-map', '[video]', '-map', '[audio]', '-t', String(total),
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-profile:v', 'high', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', output);
  execFileSync('ffmpeg', args, { stdio: 'inherit' });
}
