// Exporta em cada formato, tamanho e taxa de quadros, e confere os arquivos com o ffprobe.
// SHARD=0/2 e SHARD=1/2 dividem o trabalho entre dois processos.
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { editor, inspect, launchApp, step } from './harness.mjs';

const EXPORTS = [
  ['mp4-h264', 144, 24, 'mp4', 'h264 256x144', 'aac'], ['mp4-h264', 240, 30, 'mp4', 'h264 426x240', 'aac'],
  ['mp4-h264', 360, 60, 'mp4', 'h264 640x360', 'aac'], ['mp4-h264', 480, 120, 'mp4', 'h264 854x480', 'aac'],
  ['mp4-h264', 720, 240, 'mp4', 'h264 1280x720', 'aac'], ['mp4-h264', 1080, 60, 'mp4', 'h264 1920x1080', 'aac'],
  ['mp4-h264', 1440, 60, 'mp4', 'h264 2560x1440', 'aac'], ['mp4-h264', 2160, 60, 'mp4', 'h264 3840x2160', 'aac'],
  ['mp4-h264', 2160, 120, 'mp4', 'h264 3840x2160', 'aac'], ['mp4-av1', 360, 30, 'mp4', 'av1 640x360', 'aac'],
  ['mov-h264', 360, 30, 'mov', 'h264 640x360', 'aac'], ['mkv-h264', 360, 30, 'mkv', 'h264 640x360', 'aac'],
  ['webm-vp9', 360, 30, 'webm', 'vp9 640x360', 'opus'], ['webm-vp8', 360, 30, 'webm', 'vp8 640x360', 'opus'],
  ['mp3', null, null, 'mp3', undefined, 'mp3'], ['m4a', null, null, 'm4a', undefined, 'aac'], ['wav', null, null, 'wav', undefined, 'pcm_s16le'],
];
const [shard, shards] = (process.env.SHARD ?? '0/1').split('/').map(Number);

const app = await launchApp();
try {
  const page = await app.firstWindow();
  const ed = editor(page);
  await page.waitForSelector('#cmd-play');
  await step('prepara um vídeo curto', async () => {
    await ed.import('fala.webm');
    await ed.card('fala.webm').click();
    await page.locator('.row', { hasText: 'Duração' }).locator('input').fill('0.5');
    await page.keyboard.press('Enter');
    await ed.stubSavePicker();
  });
  const folder = await mkdtemp(join(tmpdir(), 'flipcut-'));
  for (const [format, size, rate, extension, video, audio] of EXPORTS.filter((_, i) => i % shards === shard)) {
    await step(`exporta ${format}${size ? ` ${size}p a ${rate} fps` : ''}`, async () => {
      const path = join(folder, `${format}-${size}-${rate}.${extension}`);
      await writeFile(path, await ed.export({ format, size, rate }, extension));
      const got = inspect(path);
      assert.equal(got.video, video);
      assert.equal(got.audio, audio);
      if (video) assert.equal(got.packets, rate / 2);
      assert.ok(Math.abs(got.duration - 0.5) < 0.1, `duração ${got.duration}`);
    });
  }
  assert.deepEqual(ed.problems, []);
  console.log('Tudo certo.');
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally { await app.close(); }
