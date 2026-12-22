const clone = require('clone-deep');

// Blocks only `__proto__`, so `constructor.prototype` reaches Object.prototype.
function partialGuard(target, source) {
  for (const key in source) {
    if (key === '__proto__') continue;
    if (isObject(target[key]) && isObject(source[key])) {
      partialGuard(target[key], source[key]);
    } else {
      target[key] = clone(source[key]);
    }
  }
}

// Blocks both keys, so it is safe.
function fullGuard(target, source) {
  for (const key in source) {
    if (key === '__proto__' || key === 'constructor') continue;
    if (isObject(target[key]) && isObject(source[key])) {
      fullGuard(target[key], source[key]);
    } else {
      target[key] = clone(source[key]);
    }
  }
}

// Writes a fixed value rather than one copied from the source.
function unrelatedCall(target, source) {
  for (const key in source) {
    if (isObject(target[key]) && isObject(source[key])) {
      unrelatedCall(target[key], source[key]);
    } else {
      target[key] = clone({});
    }
  }
}

function isObject(value) {
  return typeof value === 'object' || typeof value === 'function';
}

module.exports = { partialGuard, fullGuard, unrelatedCall };
