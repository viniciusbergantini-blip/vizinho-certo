const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const { join } = require('node:path');

const app = readFileSync(join(__dirname, '../app.html'), 'utf8');
const flow = app.slice(app.indexOf('function cadastroNovoConfirmado('), app.indexOf('function irTela('));
const signupAt = '2026-12-10T12:00:00Z';
const user = { id: 'test-account', identities: [{}], created_at: signupAt };

function checkout({ databaseError = null, consent = 'granted', session = user } = {}) {
  const pending = new Map();
  const visits = [];
  const ctx = {
    E: { userId: user.id }, cadastroTemp: {},
    sb: {
      auth: { getSession: async () => ({ data: { session: session ? { user: session } : null } }) },
      from: () => ({ upsert: async () => ({ error: databaseError }) })
    },
    sessionStorage: { setItem: (k, v) => pending.set(k, v), removeItem: k => pending.delete(k) },
    localStorage: { getItem: () => consent, removeItem() {} },
    document: {
      body: { append() {} },
      createElement: () => ({ click() { visits.push([this.href, this.rel]); }, remove() {} })
    },
    carregarPerfil() {}, carregarPosts() {}, irTela() {}, toast() {},
    trackCadastro() {}, sincronizarNotificacoesConcedidas() {}, agendarOnboarding() {}
  };
  runInNewContext(flow, ctx);
  return { ...ctx, pending, visits };
}

test('confirmation requires a fresh authenticated signup with a real identity', () => {
  const { cadastroNovoConfirmado } = checkout();
  assert.equal(cadastroNovoConfirmado({ user, session: { user } }, signupAt), true);
  assert.equal(cadastroNovoConfirmado({ user, session: null }, signupAt), false);
  assert.equal(cadastroNovoConfirmado({ user: { ...user, identities: [] }, session: { user } }, signupAt), false);
  assert.equal(cadastroNovoConfirmado({ user: { ...user, created_at: '2020-01-01' }, session: { user } }, signupAt), false);
  assert.equal(cadastroNovoConfirmado({ user, session: { user: { id: 'different' } } }, signupAt), false);
});

test('successful profile save opens a sanitized confirmation with a short-lived signal', async () => {
  const { irFeed, pending, visits } = checkout();
  assert.equal(await irFeed({ novoCadastroConfirmado: true }), true);
  assert.deepEqual(visits, [['/cadastro-concluido', 'noreferrer']]);
  assert.ok(Number(pending.get('vc_meta_registration_ready_v1')) > Date.now());
});

test('failed writes, regular entry, absent session and marketing refusal skip conversion', async () => {
  for (const [options, input] of [
    [{ databaseError: {} }, { novoCadastroConfirmado: true }],
    [{}, undefined],
    [{ session: null }, { novoCadastroConfirmado: true }],
    [{ consent: 'denied' }, { novoCadastroConfirmado: true }]
  ]) {
    const { irFeed, pending, visits } = checkout(options);
    await irFeed(input);
    assert.equal(visits.length, 0);
    assert.equal(pending.size, 0);
  }
});
