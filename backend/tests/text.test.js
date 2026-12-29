const test = require('node:test');
const assert = require('node:assert/strict');
const { normalize, tokenize, stem } = require('../services/text.service');

test('normalize lowercases, strips punctuation and collapses whitespace', () => {
  assert.equal(normalize('  Hello,   WORLD!!  Node.js  '), 'hello world node js');
});

test('normalize handles null, undefined and numbers safely', () => {
  assert.equal(normalize(null), '');
  assert.equal(normalize(undefined), '');
  assert.equal(normalize(504), '504');
});

test('tokenize removes stop words and single characters', () => {
  assert.deepEqual(tokenize('The server is a failing'), ['server', 'fail']);
});

test('tokenize keeps error codes and port numbers', () => {
  assert.ok(tokenize('ECONNREFUSED on port 27017').includes('27017'));
});

test('stemming groups word variants', () => {
  assert.equal(stem('connection'), stem('connecting'));
  assert.equal(stem('deployed'), stem('deployment'));
  assert.equal(stem('databases'), 'database');
  assert.equal(stem('status'), 'status');
});

test('tokenize returns an empty list for empty input', () => {
  assert.deepEqual(tokenize(''), []);
  assert.deepEqual(tokenize(undefined), []);
});
