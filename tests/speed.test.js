const test = require('node:test');
const assert = require('node:assert/strict');

const {
  parseBytes,
  formatBytes,
  parseEta,
  parseProgressLine,
  isFinishingLine,
  isRecordingLine,
} = require('../backend/downloader/progress');
const {
  SPEED_STALE_MS,
  createSpeedMeter,
  speedUtilization,
} = require('../frontend/core/speedMeter');

test('parseBytes understands yt-dlp and aria2c units', () => {
  assert.equal(parseBytes('1.5MiB/s'), 1.5 * 1024 * 1024);
  assert.equal(parseBytes('512KiB'), 512 * 1024);
  assert.equal(parseBytes('0B'), 0);
  assert.equal(parseBytes('Unknown B/s'), 0);
  assert.equal(parseBytes(undefined), 0);
});

test('sizes use decimal units, ETA works for both tools', () => {
  assert.equal(formatBytes(4.8 * 1024 ** 3), '5,2 GB');
  assert.equal(formatBytes(512 * 1024), '524,3 KB');
  assert.equal(formatBytes(0), '');
  assert.equal(parseEta('1m5s'), 65);
  assert.equal(parseEta('1h2m'), 3720);
  assert.equal(parseEta('01:02:03'), 3723);
  assert.equal(parseEta('Unknown'), null);
  assert.equal(parseEta(''), null);
});

test('aria2c progress lines deliver speed, size and ETA', () => {
  assert.deepEqual(parseProgressLine('[#627915 56MiB/129MiB(43%) CN:16 DL:22MiB ETA:3s]'), {
    percent: 43,
    downloaded: '58,7 MB',
    total: '135,3 MB',
    totalBytes: 129 * 1024 * 1024,
    speed: '23,1 MB/s',
    bytesPerSecond: 22 * 1024 * 1024,
    eta: '3s',
    etaSeconds: 3,
  });
  const last = parseProgressLine('[#627915 128MiB/129MiB(99%) CN:4 DL:28MiB]');
  assert.equal(last.speed, '29,4 MB/s');
  assert.equal(last.eta, '');
});

test('yt-dlp template lines keep working, other lines are no progress', () => {
  const p = parseProgressLine(' 25.7%| 33.00MiB| 129.61MiB| 3.50MiB/s|00:27');
  assert.equal(p.percent, 25.7);
  assert.equal(p.total, '135,9 MB');
  assert.equal(p.bytesPerSecond, 3.5 * 1024 * 1024);
  assert.equal(p.eta, '00:27');
  assert.equal(parseProgressLine('[youtube] Extracting URL'), null);
});

test('post-processing lines mark the finishing phase, download lines do not', () => {
  for (const line of [
    '[Merger] Merging formats into "a.mp4"',
    '[Metadata] Adding metadata to "a.mp4"',
    '[ExtractAudio] Destination: a.mp3',
    '[FixupM3u8] Fixing "a.mp4"',
  ]) {
    assert.ok(isFinishingLine(line), line);
  }
  for (const line of [
    '[download] Destination: a.mp4',
    '[youtube] abc: Downloading webpage',
    '[info] abc: Downloading 1 format(s): 399',
  ]) {
    assert.ok(!isFinishingLine(line), line);
  }
});

test('the meter adds up downloads, drops finished and silent ones, keeps the peak', () => {
  const meter = createSpeedMeter();
  meter.update(1, 10e6, 0);
  meter.update(2, 5e6, 0);
  assert.deepEqual(meter.sample(1000), { mbit: 120, peak: 120 });
  meter.remove(2);
  assert.deepEqual(meter.sample(1000), { mbit: 80, peak: 120 });
  assert.deepEqual(meter.sample(SPEED_STALE_MS + 1), { mbit: 0, peak: 120 });
});

test('utilization refers to the line speed, otherwise to the peak', () => {
  assert.equal(speedUtilization(125, 200, 250), 50);
  assert.equal(speedUtilization(100, 200, 0), 50);
  assert.equal(speedUtilization(300, 300, 250), 100);
  assert.equal(speedUtilization(0, 0, 0), 0);
});

test('ffmpeg status lines mark a recording', () => {
  assert.ok(
    isRecordingLine('frame=  224 fps=0.0 q=-1.0 size=     254KiB time=00:00:15.00 speed=29x'),
  );
  assert.ok(isRecordingLine('size=     512KiB time=00:00:30.00 bitrate= 139.8kbits/s'));
  assert.ok(!isRecordingLine('[download] Destination: size=1 time=2.mp4'));
});

test('Encoded links in log lines are no progress', () => {
  assert.equal(parseProgressLine('[generic] Extracting URL: https://a.b/c#x=%7B%22id%22%7D'), null);
});
