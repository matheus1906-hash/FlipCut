#!/usr/bin/env bash
# Gera public/decoder a partir do código-fonte oficial do FFmpeg, só com partes LGPL e sem acesso à rede.
# Uso: scripts/build-decoder.sh <pasta do emscripten> <pasta do ffmpeg>
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd); export PATH="$1/emscripten:$1/bin:$PATH"; src=$2; build=$src/wasm; mkdir -p "$build" "$here/public/decoder"
flags="-O3 -msimd128 -pthread"
cd "$build"
[ -f config.h ] || "$src/configure" --cc=emcc --cxx=em++ --ar=emar --ranlib=emranlib --nm=emnm --enable-cross-compile --target-os=none --arch=wasm32 \
  --disable-all --disable-autodetect --disable-network --disable-asm --disable-runtime-cpudetect --enable-pthreads --disable-debug --disable-doc \
  --enable-avcodec --enable-avformat --enable-avutil --enable-swscale --enable-swresample \
  --enable-demuxer=mxf,mov,avi,mpegts,mpegps,dv,matroska,gxf \
  --enable-decoder=prores,dnxhd,cfhd,mpeg2video,mpeg1video,mpeg4,dvvideo,h264,hevc,jpeg2000,mjpeg,rawvideo,v210,v210x,r210,r10k,v410,qtrle,png,hq_hqa,utvideo,ffv1 \
  --enable-decoder=pcm_s16le,pcm_s16be,pcm_s24le,pcm_s24be,pcm_s32le,pcm_s32be,pcm_f32le,pcm_f32be,pcm_s24daud,pcm_s302m,pcm_u8,aac,ac3,eac3,mp2,mp3,alac,flac \
  --enable-parser=h264,hevc,mpegvideo,mpeg4video,dnxhd,jpeg2000,mjpeg,aac,ac3,mpegaudio,ffv1 \
  --extra-cflags="$flags" --extra-ldflags="$flags"
make -j"$(nproc)"
emcc $flags -I"$src" -I"$build" "$here/native/decoder.c" libavformat/libavformat.a libavcodec/libavcodec.a libswscale/libswscale.a libswresample/libswresample.a libavutil/libavutil.a \
  -o "$here/public/decoder/decoder.mjs" -sMODULARIZE -sEXPORT_ES6 -sENVIRONMENT=worker -sPTHREAD_POOL_SIZE=8 -sPTHREAD_POOL_SIZE_STRICT=0 \
  -sINITIAL_MEMORY=256MB -sALLOW_MEMORY_GROWTH -sMAXIMUM_MEMORY=4GB -sSTACK_SIZE=2MB -sDEFAULT_PTHREAD_STACK_SIZE=2MB -sFILESYSTEM=0 -sDYNAMIC_EXECUTION=0 \
  -sINCOMING_MODULE_JS_API=readAt,wasmMemory,locateFile,mainScriptUrlOrBlob,print,printErr -sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAPF32,UTF8ToString
ls -la "$here/public/decoder"
