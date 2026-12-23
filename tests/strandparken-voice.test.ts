import assert from 'node:assert/strict';
import test from 'node:test';
import { canRetry, clock, joinWords, mediaTypeOf, pickFormat, voiceErrorMessage } from '../src/components/strandparken/lib/voice/model.ts';

test('WebM is preferred, an iPhone without it records MP4, and a browser with neither gets no mic', () => {
  assert.equal(pickFormat(() => true), 'audio/webm;codecs=opus');
  assert.equal(pickFormat((t) => t === 'audio/mp4'), 'audio/mp4');
  assert.equal(pickFormat(() => false), null);
});

test('the codec is dropped from the type, and foreign types are refused', () => {
  assert.equal(mediaTypeOf('audio/webm;codecs=opus'), 'audio/webm');
  assert.equal(mediaTypeOf('audio/mp4; codecs=mp4a.40.2'), 'audio/mp4');
  assert.equal(mediaTypeOf('video/webm'), null);
  assert.equal(mediaTypeOf(''), null);
});

test('spoken words follow what was typed', () => {
  assert.equal(joinWords('', ' Hej '), 'Hej');
  assert.equal(joinWords('Jeg vil gerne ', 'kunne sortere listen'), 'Jeg vil gerne kunne sortere listen');
});

test('the clock counts minutes and seconds', () => {
  assert.deepEqual([0, 9.8, 60, 119].map(clock), ['0:00', '0:09', '1:00', '1:59']);
});

test('only a failed call is worth sending again', () => {
  assert.equal(canRetry(undefined), true);
  assert.equal(canRetry('upstream'), true);
  for (const code of ['no_speech', 'rate_limited', 'budget_exceeded', 'not_configured', 'denied']) assert.equal(canRetry(code), false, code);
});

test('every failure has a message', () => {
  assert.match(voiceErrorMessage('denied'), /adgang til mikrofonen/);
  assert.match(voiceErrorMessage(undefined), /Prøv igen/);
  assert.equal(voiceErrorMessage('noget-nyt'), voiceErrorMessage(undefined));
});
