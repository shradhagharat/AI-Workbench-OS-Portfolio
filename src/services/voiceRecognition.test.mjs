import assert from 'node:assert/strict';
import test from 'node:test';
import { attachRecognition } from './voiceRecognition.ts';

function fixture() {
  const phases = [];
  const errors = [];
  let transcript = '';
  let aborts = 0;
  const listener = {
    start() { this.onstart(); },
    stop() {},
    abort() { aborts += 1; },
  };
  const session = attachRecognition(listener, {
    onPhase: (phase) => phases.push(phase),
    onTranscript: (text) => { transcript = text; },
    onError: (error) => errors.push(error),
  });
  return {
    listener, session, phases, errors,
    get transcript() { return transcript; },
    get aborts() { return aborts; },
    edit(text) { session.markEdited(); transcript = text; },
  };
}

function result(text, isFinal = false) {
  return { results: [{ isFinal, 0: { transcript: text } }] };
}

test('stop permits review and late results never replace manual edits', () => {
  const speech = fixture();
  speech.listener.start();
  speech.listener.onresult(result('Original'));
  speech.session.stop();
  assert.deepEqual(speech.phases, ['listening', 'stopping']);
  speech.listener.onresult(result('Refined', true));
  assert.equal(speech.transcript, 'Refined');
  speech.edit('Edited');
  const lateResult = speech.listener.onresult;
  lateResult(result('Late update', true));
  assert.equal(speech.transcript, 'Edited');
  speech.session.close();
  lateResult(result('Result after submission', true));
  assert.deepEqual(speech.phases, ['listening', 'stopping', 'idle']);
  assert.equal(speech.transcript, 'Edited');
  assert.equal(speech.aborts, 1);
});

test('audio end enables review even if recognition end never arrives', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const speech = fixture();
  speech.listener.start();
  speech.listener.onresult(result('Captured text'));
  speech.listener.onaudioend();
  assert.deepEqual(speech.phases, ['listening', 'stopping']);
  context.mock.timers.tick(2000);
  assert.deepEqual(speech.phases, ['listening', 'stopping', 'idle']);
  assert.equal(speech.transcript, 'Captured text');
  assert.equal(speech.aborts, 1);
});

test('a normal end or permission denial releases the recognizer immediately', () => {
  const normal = fixture();
  normal.listener.start();
  normal.listener.onresult(result('Final transcript', true));
  normal.listener.onend();
  assert.deepEqual(normal.phases, ['listening', 'stopping', 'idle']);
  assert.equal(normal.aborts, 0);

  const denied = fixture();
  denied.listener.onerror({ error: 'not-allowed' });
  assert.deepEqual(denied.errors, ['not-allowed']);
  assert.deepEqual(denied.phases, ['idle']);
  assert.equal(denied.aborts, 1);
});
