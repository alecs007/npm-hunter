// Each function sets a nested value, such as set(obj, ['a', 'b'], 1).

// Flagged: ['__proto__'] passes the check and becomes "__proto__" as a key.
module.exports.strictCheck = function (obj, keys, value) {
  let target = obj;
  for (let i = 0; i < keys.length - 1; i++) {
    const key = keys[i];
    if (key === '__proto__' || key === 'constructor') return;
    target = target[key] = target[key] || {};
  }
  target[keys[keys.length - 1]] = value;
};

// Not flagged: the key is turned into a string before the check.
module.exports.stringCheck = function (obj, keys, value) {
  let target = obj;
  for (let i = 0; i < keys.length - 1; i++) {
    const key = '' + keys[i];
    if (key === '__proto__' || key === 'constructor') return;
    target = target[key] = target[key] || {};
  }
  target[keys[keys.length - 1]] = value;
};

// Not flagged: a loose check also compares arrays by their text.
module.exports.looseCheck = function (obj, keys, value) {
  let target = obj;
  for (let i = 0; i < keys.length - 1; i++) {
    const key = keys[i];
    if (key == '__proto__' || key == 'constructor') return;
    target = target[key] = target[key] || {};
  }
  target[keys[keys.length - 1]] = value;
};

// Not flagged: the keys come from splitting a string, so they are strings.
module.exports.splitPath = function (obj, path, value) {
  const keys = String(path).split('.');
  let target = obj;
  for (let i = 0; i < keys.length - 1; i++) {
    const key = keys[i];
    if (key === '__proto__' || key === 'constructor') return;
    target = target[key] = target[key] || {};
  }
  target[keys[keys.length - 1]] = value;
};
