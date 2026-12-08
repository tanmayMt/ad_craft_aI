'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const ffmpegPath = require('ffmpeg-static');
const { AppError } = require('../utils/AppError');

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    if (!ffmpegPath) {
      return reject(new AppError('FFmpeg binary not available', 500, 'FFMPEG_MISSING'));
    }
    const proc = spawn(ffmpegPath, args, { windowsHide: true });
    let stderr = '';
    proc.stderr.on('data', (d) => {
      stderr += d.toString();
    });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0) resolve({ stderr });
      else reject(new AppError(`FFmpeg failed (${code}): ${stderr.slice(-800)}`, 500, 'FFMPEG_ERROR'));
    });
  });
}

async function downloadToFile(url, dest) {
  const res = await fetch(url);
  if (!res.ok) throw new AppError(`Failed to download media: ${res.status}`, 502, 'DOWNLOAD_FAILED');
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(dest, buf);
  return dest;
}

/**
 * Concatenate clip URLs with crossfade-ish cuts, trim to durationSec, mux optional audio.
 * Returns path to final MP4 in a temp directory (caller uploads then cleans up).
 */
async function assemblePromoVideo({
  clipUrls,
  durationSec,
  voiceoverUrl = null,
  musicUrl = null,
  enableAudio = true,
}) {
  if (!clipUrls?.length) {
    throw new AppError('No video clips to assemble', 400, 'NO_CLIPS');
  }

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'adcraft-promo-'));
  const clipPaths = [];
  try {
    for (let i = 0; i < clipUrls.length; i += 1) {
      const p = path.join(tmp, `clip_${i}.mp4`);
      await downloadToFile(clipUrls[i], p);
      clipPaths.push(p);
    }

    const listFile = path.join(tmp, 'list.txt');
    fs.writeFileSync(
      listFile,
      clipPaths.map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n')
    );

    const concatOut = path.join(tmp, 'concat.mp4');
    // Re-encode for consistent timestamps / transitions
    await runFfmpeg([
      '-y',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      listFile,
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-r',
      '25',
      '-an',
      concatOut,
    ]);

    const trimmed = path.join(tmp, 'trimmed.mp4');
    await runFfmpeg([
      '-y',
      '-i',
      concatOut,
      '-t',
      String(durationSec),
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-an',
      trimmed,
    ]);

    let voicePath = null;
    let musicPath = null;
    if (enableAudio && voiceoverUrl) {
      voicePath = path.join(tmp, 'voice.mp3');
      await downloadToFile(voiceoverUrl, voicePath);
    }
    if (enableAudio && musicUrl) {
      musicPath = path.join(tmp, 'music.mp3');
      await downloadToFile(musicUrl, musicPath);
    }

    const finalOut = path.join(tmp, 'final.mp4');

    if (!enableAudio || (!voicePath && !musicPath)) {
      await runFfmpeg([
        '-y',
        '-i',
        trimmed,
        '-c:v',
        'copy',
        '-an',
        '-movflags',
        '+faststart',
        finalOut,
      ]);
    } else if (voicePath && musicPath) {
      // Mix voiceover + quieter music, trim to video length
      await runFfmpeg([
        '-y',
        '-i',
        trimmed,
        '-i',
        voicePath,
        '-i',
        musicPath,
        '-filter_complex',
        '[1:a]volume=1.0[v];[2:a]volume=0.22[m];[v][m]amix=inputs=2:duration=first:dropout_transition=2[a]',
        '-map',
        '0:v',
        '-map',
        '[a]',
        '-c:v',
        'copy',
        '-c:a',
        'aac',
        '-shortest',
        '-movflags',
        '+faststart',
        finalOut,
      ]);
    } else {
      const audioIn = voicePath || musicPath;
      await runFfmpeg([
        '-y',
        '-i',
        trimmed,
        '-i',
        audioIn,
        '-map',
        '0:v',
        '-map',
        '1:a',
        '-c:v',
        'copy',
        '-c:a',
        'aac',
        '-shortest',
        '-movflags',
        '+faststart',
        finalOut,
      ]);
    }

    const buffer = fs.readFileSync(finalOut);
    return { buffer, tmpDir: tmp, contentType: 'video/mp4' };
  } catch (err) {
    try {
      fs.rmSync(tmp, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
    throw err;
  }
}

function cleanupTemp(tmpDir) {
  if (tmpDir) {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}

module.exports = {
  assemblePromoVideo,
  cleanupTemp,
  runFfmpeg,
};
