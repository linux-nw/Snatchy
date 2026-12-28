/**
 * Downloader layer.
 *
 * Works only with normalized ResolvedMedia objects and the
 * user options. Which site or provider resolver delivered the medium
 * no longer matters here.
 */

const {
  runDownloadCascade,
  buildFailureMessage,
  isCookieReadError,
  nextCookieBrowser,
  withCookieFallback,
  withAria2Fallback,
} = require('./YtDlpDownloader');
const { parseProgressLine, isFinishingLine, isRecordingLine } = require('./progress');
const { safeName, episodeFileNames } = require('./fileNames');
const { buildFailureReport } = require('./failureReport');
const ytDlpArgs = require('./ytDlpArgs');

module.exports = {
  runDownloadCascade,
  buildFailureMessage,
  isCookieReadError,
  nextCookieBrowser,
  withCookieFallback,
  withAria2Fallback,
  parseProgressLine,
  isFinishingLine,
  isRecordingLine,
  safeName,
  episodeFileNames,
  buildFailureReport,
  ...ytDlpArgs,
};
