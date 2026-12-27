// Desenha quadros da visualização antes da hora e devolve os pixels, que ficam na memória do computador.
import { Painter, type Picture } from './painter';

export type ToAhead = { picture: Picture; width: number; height: number } | { frames: number[]; turn: number } | { stop: true };
export type FromAhead = { index: number; turn: number; data: ArrayBuffer } | { idle: number } | { error: string };

const send = (m: FromAhead, transfer: Transferable[] = []) => (self as unknown as { postMessage(m: FromAhead, t: Transferable[]): void }).postMessage(m, transfer);
let painter: Painter | null = null, stopped = false;
let queue = Promise.resolve();

async function draw(frames: number[], turn: number) {
  // Quadros seguidos são lidos de uma vez só, sem voltar no vídeo.
  for (let at = 0; at < frames.length && !stopped;) {
    let end = at + 1;
    while (end < frames.length && frames[end] === frames[end - 1] + 1) end++;
    await painter!.paint(frames[at], frames[end - 1] + 1, async index => {
      if (stopped) return false;
      const frame = new VideoFrame(painter!.canvas, { timestamp: 0 });
      try {
        const layout = { format: 'RGBA' as const, layout: [{ offset: 0, stride: frame.codedWidth * 4 }] }, data = new ArrayBuffer(frame.codedWidth * frame.codedHeight * 4);
        await frame.copyTo(data, layout);
        send({ index, turn, data }, [data]);
      } finally { frame.close(); }
      return !stopped;
    });
    at = end;
  }
  send({ idle: turn });
}

self.onmessage = ({ data }: MessageEvent<ToAhead>) => {
  if ('stop' in data) { stopped = true; return; }
  queue = queue.then(async () => {
    if ('picture' in data) {
      if (painter?.canvas.width !== data.width || painter.canvas.height !== data.height) painter = new Painter(data.width, data.height);
      await painter.load(data.picture);
    } else { stopped = false; await draw(data.frames, data.turn); }
  }).catch((e: unknown) => send({ error: e instanceof Error ? e.message : String(e) }));
};
