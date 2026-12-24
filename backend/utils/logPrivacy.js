const util = require('util');

// Account IDs are phone numbers, so they can turn up in web addresses and in
// database error messages. Nothing that looks like one may reach the logs.
const PHONE = /(?<![\d.])(?:\+?1[\s.-]?)?\(?[2-9]\d{2}\)?[\s.-]{0,2}[2-9]\d{2}[\s.-]?\d{4}(?![\d])/g;

const hidePhones = (text) => String(text)
  .replace(/%2B/gi, '+').replace(/%28/g, '(').replace(/%29/g, ')').replace(/%20/g, ' ')
  .replace(PHONE, '[phone]');

function protectLogs(target = console) {
  for (const level of ['log', 'info', 'warn', 'error']) {
    const write = target[level].bind(target);
    target[level] = (...args) => write(hidePhones(util.format(...args)));
  }
}

module.exports = { hidePhones, protectLogs };
