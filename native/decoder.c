// Leitor de arquivos de câmera sobre o FFmpeg (LGPL), compilado para WebAssembly por scripts/build-decoder.sh.
// O arquivo é lido em pedaços pela página; aqui só entram bytes e só saem quadros e sons já decodificados.
#include <emscripten.h>
#include <libavcodec/avcodec.h>
#include <libavformat/avformat.h>
#include <libavutil/display.h>
#include <libavutil/imgutils.h>
#include <libavutil/opt.h>
#include <libswresample/swresample.h>
#include <libswscale/swscale.h>

#define IO_SIZE (1 << 20)
#define RATE 48000

EM_JS(int, js_read, (uint8_t *to, int size, double at), { return Module.readAt(to, size, at); });

static AVFormatContext *format;
static AVCodecContext *video, *audio;
static struct SwsContext *scaler;
static SwrContext *resampler;
static AVPacket *packet;
static AVFrame *frame;
static uint8_t *picture;
static float *sound;
static int vstream = -1, astream = -1, out_w, out_h, sound_size, sound_cap, draining;
static int64_t position, file_size;
static double stamp;

static int io_read(void *o, uint8_t *to, int size) {
  if (position >= file_size) return AVERROR_EOF;
  int n = js_read(to, size, (double)position);
  if (n <= 0) return AVERROR_EOF;
  position += n;
  return n;
}
static int64_t io_seek(void *o, int64_t at, int whence) {
  if (whence & AVSEEK_SIZE) return file_size;
  if (whence == SEEK_CUR) at += position;
  if (whence == SEEK_END) at += file_size;
  if (at < 0) return AVERROR(EINVAL);
  return position = at;
}

static AVCodecContext *open_codec(int index, int threads) {
  AVCodecParameters *p = format->streams[index]->codecpar;
  const AVCodec *codec = avcodec_find_decoder(p->codec_id);
  if (!codec) return NULL;
  AVCodecContext *c = avcodec_alloc_context3(codec);
  if (avcodec_parameters_to_context(c, p) < 0) return NULL;
  c->pkt_timebase = format->streams[index]->time_base;
  c->thread_count = threads;
  c->max_pixels = 16384LL * 16384;
  return avcodec_open2(c, codec, NULL) < 0 ? NULL : c;
}

// 0 em caso de sucesso; negativo diz em que ponto parou.
EMSCRIPTEN_KEEPALIVE int fc_open(double size, int max_side, int threads) {
  av_log_set_level(AV_LOG_ERROR);
  file_size = (int64_t)size;
  format = avformat_alloc_context();
  format->pb = avio_alloc_context(av_malloc(IO_SIZE), IO_SIZE, 0, NULL, io_read, NULL, io_seek);
  if (avformat_open_input(&format, NULL, NULL, NULL) < 0) return -1;
  if (avformat_find_stream_info(format, NULL) < 0) return -2;
  vstream = av_find_best_stream(format, AVMEDIA_TYPE_VIDEO, -1, -1, NULL, 0);
  astream = av_find_best_stream(format, AVMEDIA_TYPE_AUDIO, -1, vstream, NULL, 0);
  if (vstream < 0) return -3;
  if (!(video = open_codec(vstream, threads)) || video->width < 1 || video->height < 1) return -4;
  if (astream >= 0) audio = open_codec(astream, 1);
  AVRational sar = av_guess_sample_aspect_ratio(format, format->streams[vstream], NULL);
  double w = video->width * (sar.num > 0 && sar.den > 0 ? av_q2d(sar) : 1), h = video->height;
  double k = FFMIN(1, max_side / FFMAX(w, h));
  out_w = FFMAX(2, (int)(w * k / 2 + .5) * 2);
  out_h = FFMAX(2, (int)(h * k / 2 + .5) * 2);
  packet = av_packet_alloc();
  frame = av_frame_alloc();
  picture = av_malloc(out_w * out_h * 3 / 2);
  return picture ? 0 : -5;
}

EMSCRIPTEN_KEEPALIVE int fc_width(void) { return out_w; }
EMSCRIPTEN_KEEPALIVE int fc_height(void) { return out_h; }
EMSCRIPTEN_KEEPALIVE int fc_source_width(void) { return video->width; }
EMSCRIPTEN_KEEPALIVE int fc_source_height(void) { return video->height; }
EMSCRIPTEN_KEEPALIVE int fc_has_audio(void) { return audio != NULL; }
EMSCRIPTEN_KEEPALIVE int fc_rotation(void) {
  AVCodecParameters *p = format->streams[vstream]->codecpar;
  const AVPacketSideData *d = av_packet_side_data_get(p->coded_side_data, p->nb_coded_side_data, AV_PKT_DATA_DISPLAYMATRIX);
  int a = d ? (int)-av_display_rotation_get((const int32_t *)d->data) : 0;
  return ((a % 360) + 360) % 360;
}
EMSCRIPTEN_KEEPALIVE double fc_rate(void) { return av_q2d(av_guess_frame_rate(format, format->streams[vstream], NULL)); }
EMSCRIPTEN_KEEPALIVE double fc_duration(void) { return format->duration > 0 ? format->duration / (double)AV_TIME_BASE : 0; }
EMSCRIPTEN_KEEPALIVE const char *fc_codec(void) { return video->codec->name; }
EMSCRIPTEN_KEEPALIVE int fc_transfer(void) { return video->color_trc; }
EMSCRIPTEN_KEEPALIVE int fc_bits(void) { const AVPixFmtDescriptor *d = av_pix_fmt_desc_get(video->pix_fmt); return d ? d->comp[0].depth : 8; }

static double time_of(AVFrame *f, int stream) {
  AVStream *s = format->streams[stream];
  double start = format->start_time != AV_NOPTS_VALUE ? format->start_time / (double)AV_TIME_BASE : 0;
  return f->best_effort_timestamp == AV_NOPTS_VALUE ? -1 : f->best_effort_timestamp * av_q2d(s->time_base) - start;
}

static int take_picture(void) {
  scaler = sws_getCachedContext(scaler, frame->width, frame->height, frame->format, out_w, out_h, AV_PIX_FMT_YUV420P,
    SWS_BICUBIC | SWS_ACCURATE_RND, NULL, NULL, NULL);
  if (!scaler) return -1;
  // Tudo sai em BT.709 e faixa de vídeo, que é o que o gravador espera.
  int space = frame->colorspace == AVCOL_SPC_UNSPECIFIED ? (frame->height > 576 ? SWS_CS_ITU709 : SWS_CS_ITU601) : frame->colorspace;
  sws_setColorspaceDetails(scaler, sws_getCoefficients(space), frame->color_range == AVCOL_RANGE_JPEG, sws_getCoefficients(SWS_CS_ITU709), 0, 0, 1 << 16, 1 << 16);
  uint8_t *data[4]; int lines[4];
  av_image_fill_arrays(data, lines, picture, AV_PIX_FMT_YUV420P, out_w, out_h, 1);
  if (sws_scale(scaler, (const uint8_t *const *)frame->data, frame->linesize, 0, frame->height, data, lines) < 0) return -1;
  stamp = time_of(frame, vstream);
  return 0;
}

static int take_sound(void) {
  AVChannelLayout stereo = AV_CHANNEL_LAYOUT_STEREO;
  if (!resampler) {
    if (swr_alloc_set_opts2(&resampler, &stereo, AV_SAMPLE_FMT_FLT, RATE, &frame->ch_layout, frame->format, frame->sample_rate, 0, NULL) < 0) return -1;
    if (swr_init(resampler) < 0) return -1;
  }
  int most = swr_get_out_samples(resampler, frame->nb_samples);
  if (most > sound_cap) { av_free(sound); sound = av_malloc_array(most, 8); sound_cap = most; }
  uint8_t *to = (uint8_t *)sound;
  sound_size = swr_convert(resampler, &to, most, (const uint8_t **)frame->extended_data, frame->nb_samples);
  stamp = time_of(frame, astream);
  return sound_size < 0 ? -1 : 0;
}

// 1: quadro pronto; 2: som pronto; 0: fim.
EMSCRIPTEN_KEEPALIVE int fc_next(void) {
  for (;;) {
    if (avcodec_receive_frame(video, frame) == 0) { if (take_picture() == 0) return 1; continue; }
    if (audio && avcodec_receive_frame(audio, frame) == 0) { if (take_sound() == 0 && sound_size) return 2; continue; }
    if (draining) return 0;
    if (av_read_frame(format, packet) < 0) {
      draining = 1;
      avcodec_send_packet(video, NULL);
      if (audio) avcodec_send_packet(audio, NULL);
      continue;
    }
    // Pacotes danificados são pulados: o resto do arquivo ainda serve.
    if (packet->stream_index == vstream) avcodec_send_packet(video, packet);
    else if (audio && packet->stream_index == astream) avcodec_send_packet(audio, packet);
    av_packet_unref(packet);
  }
}
EMSCRIPTEN_KEEPALIVE uint8_t *fc_picture(void) { return picture; }
EMSCRIPTEN_KEEPALIVE float *fc_sound(void) { return sound; }
EMSCRIPTEN_KEEPALIVE int fc_sound_size(void) { return sound_size; }
EMSCRIPTEN_KEEPALIVE double fc_time(void) { return stamp; }
