// Node.js 18+. Usage: node add-mehd.mjs ./dash/media_7.m3u8
// For one completed, local FFmpeg fMP4 video playlist with a separate init.m4s.
// Both output files are new. No chunk data or original files are changed.
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { strict as assert } from 'node:assert';

// Standard 32-bit box sizes, as used in small FFmpeg initialization segments.
function boxes(buf, start, end) {
  const list = [];
  for (let p = start; p < end;) {
    assert(p + 8 <= end, 'Truncated MP4 header');
    const size = buf.readUInt32BE(p);
    const type = buf.toString('latin1', p + 4, p + 8);
    assert(
      size >= 8 && p + size <= end,
      'Unsupported or invalid box size for ' + type,
    );
    list.push({ type, p, size, data: p + 8, end: p + size });
    p += size;
  }
  return list;
}
function one(list, type) {
  const matches = list.filter((b) => b.type === type);
  assert(matches.length === 1, 'Expected one ' + type + ' box');
  return matches[0];
}
function addMehd(input, seconds) {
  const moov = one(boxes(input, 0, input.length), 'moov');
  const children = boxes(input, moov.data, moov.end);
  const mvhd = one(children, 'mvhd');
  const mvex = one(children, 'mvex');
  const ext = boxes(input, mvex.data, mvex.end);
  assert(!ext.some((b) => b.type === 'mehd'), 'mehd already exists');
  one(ext, 'trex');
  const version = input[mvhd.data];
  assert(version === 0 || version === 1, 'Unsupported mvhd version');
  const offset = mvhd.data + (version === 0 ? 12 : 20);
  assert(offset + (version === 0 ? 8 : 12) <= mvhd.end, 'Truncated mvhd');
  const scale = input.readUInt32BE(offset);
  const duration = Math.round(seconds * scale);
  assert(
    Number.isSafeInteger(duration) && duration > 0,
    'Invalid duration or movie timescale',
  );
  const wide = duration > 0xffffffff;
  const mehd = Buffer.alloc(wide ? 20 : 16);
  mehd.writeUInt32BE(mehd.length, 0);
  mehd.write('mehd', 4, 'ascii');
  if (wide) {
    mehd[8] = 1;
    mehd.writeBigUInt64BE(BigInt(duration), 12);
  } else {
    mehd.writeUInt32BE(duration, 12);
  }
  const out = Buffer.concat([
    input.subarray(0, mvex.data),
    mehd,
    input.subarray(mvex.data),
  ]);
  for (const b of [moov, mvex]) out.writeUInt32BE(b.size + mehd.length, b.p);
  console.log(
    'mehd duration = ' +
      duration +
      ' ticks at ' +
      scale +
      ' ticks/s (' +
      duration / scale +
      ' s)',
  );
  return out;
}
function main(file) {
  assert(
    file && /\.m3u8$/i.test(file),
    'Usage: node add-mehd.mjs ./dash/media_7.m3u8',
  );
  const playlist = resolve(file);
  const text = readFileSync(playlist, 'utf8');
  assert(
    /^#EXT-X-ENDLIST[ \t]*$/m.test(text),
    'Expected a completed VOD media playlist',
  );
  assert(
    !/^#EXT-X-(?:BYTERANGE|DISCONTINUITY|KEY|GAP)\b/m.test(text),
    'Expected continuous unencrypted, separate fMP4 files',
  );
  const maps = text.match(/^#EXT-X-MAP:.*$/gm) ?? [];
  assert(maps.length === 1, 'Expected a single EXT-X-MAP');
  const match = /^#EXT-X-MAP:URI="((?:[.\w-]+\/)*init\.m4s)"[ \t]*$/.exec(
    maps[0],
  );
  assert(match, 'Expected a local relative path ending in init.m4s');
  const durations = [...text.matchAll(/^#EXTINF:([0-9]+(?:\.[0-9]+)?),/gm)];
  assert(
    durations.length &&
      durations.length === (text.match(/^#EXTINF:/gm) ?? []).length,
    'Missing or invalid EXTINF',
  );
  const seconds = durations.reduce((sum, m) => sum + Number(m[1]), 0);
  const uri = match[1];
  const init = resolve(dirname(playlist), uri);
  const newUri = uri.replace(/init\.m4s$/, 'init-mehd.m4s');
  const newInit = resolve(dirname(playlist), newUri);
  const newPlaylist = playlist.replace(/\.m3u8$/i, '-mehd.m3u8');
  const out = addMehd(readFileSync(init), seconds);
  writeFileSync(newInit, out, { flag: 'wx' });
  try {
    writeFileSync(
      newPlaylist,
      text.replace(maps[0], maps[0].replace(uri, newUri)),
      { flag: 'wx' },
    );
  } catch (error) {
    unlinkSync(newInit);
    throw error;
  }
  console.log('Created ' + newInit + '\nCreated ' + newPlaylist);
}
try {
  main(process.argv[2]);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
