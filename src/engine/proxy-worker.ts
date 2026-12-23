// Cria uma cópia leve de um vídeo: menor e com muitos quadros-chave, para arrastar o cursor sem espera.
import { BufferTarget, Conversion, Mp4OutputFormat, Output, QUALITY_MEDIUM } from 'mediabunny';
import { openInput } from './input';

export type ProxyReply = { progress: number } | { file: Blob } | { skipped: string };

const KEYFRAME_SECONDS = 0.5;

self.onmessage = async ({ data }: MessageEvent<{ file: Blob; shortSide: number }>) => {
  const reply = (r: ProxyReply) => (self as unknown as { postMessage(m: ProxyReply): void }).postMessage(r);
  const input = openInput(data.file);
  try {
    const track = (await input.getPrimaryVideoTrack())!;
    if (await track.canBeTransparent()) { reply({ skipped: 'vídeo com transparência' }); return; }
    // A cópia precisa ter os mesmos tempos do original.
    if (Math.abs(await track.getFirstTimestamp()) > 0.05) { reply({ skipped: 'vídeo não começa no zero' }); return; }
    const [width, height] = [await track.getDisplayWidth(), await track.getDisplayHeight()];
    const k = data.shortSide / Math.min(width, height);
    const even = (v: number) => Math.max(2, Math.round(v * k / 2) * 2);
    const target = new BufferTarget();
    const conversion = await Conversion.init({
      input, output: new Output({ format: new Mp4OutputFormat(), target }), tracks: 'primary',
      video: { width: even(width), height: even(height), fit: 'fill', codec: 'avc', quality: QUALITY_MEDIUM, keyFrameInterval: KEYFRAME_SECONDS },
    });
    if (!conversion.isValid || conversion.discardedTracks.length) { reply({ skipped: 'formato sem conversão neste computador' }); return; }
    conversion.onProgress = progress => reply({ progress });
    await conversion.execute();
    reply({ file: new Blob([target.buffer!], { type: 'video/mp4' }) });
  } catch (e) { reply({ skipped: e instanceof Error ? e.message : String(e) }); } finally { input.dispose(); }
};
