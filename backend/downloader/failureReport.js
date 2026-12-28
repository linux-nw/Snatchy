/**
 * Text of a failed download for copying: what was tried and every line of the log.
 * Tokens in links and the name of the user folder are removed, it is meant for sharing.
 */

const os = require('node:os');
const { redactUrl } = require('../core/logger');

const clean = (text, home = os.homedir()) =>
  String(text)
    .replace(/https?:\/\/[^\s"'<>]+/g, redactUrl)
    .split(home)
    .join('~');

/**
 * @param {Object} params
 * @param {string} params.message  Error message shown in the app
 * @param {string[]} params.lines  Log lines in their order
 * @param {Object} params.facts    Name -> value, empty values are left out
 * @param {string} [params.home]
 * @returns {string}
 */
const buildFailureReport = ({ message, lines, facts, home }) =>
  clean(
    [
      ...Object.entries(facts)
        .filter(([, value]) => value)
        .map(([name, value]) => `${name}: ${value}`),
      '',
      `Fehler: ${message}`,
      '',
      'Log:',
      ...lines,
    ].join('\n'),
    home,
  );

module.exports = { buildFailureReport };
