import test from 'node:test';
import assert from 'node:assert/strict';
import { createTreeWebviewSession } from './treeWebviewSession.js';
import { TREE_WEBVIEW_TOKEN_KEY } from './treeWebviewNav.js';

function session(response) {
    const values = new Map([[TREE_WEBVIEW_TOKEN_KEY, 'old-token']]);
    let calls = 0;
    let clears = 0;
    const start = createTreeWebviewSession({
        code: 'one-time-code', apiBase: 'http://local/api',
        storage: {
            removeItem(key) { clears++; values.delete(key); },
            setItem(key, value) { values.set(key, value); },
        },
        fetchImpl: async (url, options) => {
            calls++;
            assert.equal(url, 'http://local/api/clantree/webview-auth/exchange');
            assert.deepEqual(JSON.parse(options.body), { code: 'one-time-code' });
            return response;
        },
    });
    return { start, values, calls: () => calls, clears: () => clears };
}

test('effect replay shares pending exchange and retains token after settled replay', async () => {
    const state = session({ ok: true, json: async () => ({ access_token: 'fresh-token' }) });
    const first = state.start();
    assert.equal(state.start(), first);
    await first;
    // Reconnecting effects after lazy children mount must not consume the code again.
    assert.equal(state.start(), first);
    await state.start();
    assert.equal(state.calls(), 1);
    assert.equal(state.clears(), 1);
    assert.equal(state.values.get(TREE_WEBVIEW_TOKEN_KEY), 'fresh-token');
});

test('failed handoff clears stale auth and is not retried with the consumed code', async () => {
    const state = session({ ok: false, json: async () => ({ error: 'Expired code' }) });
    await assert.rejects(state.start(), /Expired code/);
    await assert.rejects(state.start(), /Expired code/);
    assert.equal(state.calls(), 1);
    assert.equal(state.values.has(TREE_WEBVIEW_TOKEN_KEY), false);
});

test('a new tree opening exchanges a fresh code independently', async () => {
    const first = session({ ok: true, json: async () => ({ access_token: 'first-token' }) });
    const second = session({ ok: true, json: async () => ({ access_token: 'second-token' }) });
    await first.start();
    await second.start();
    assert.equal(first.calls(), 1);
    assert.equal(second.calls(), 1);
    assert.equal(second.values.get(TREE_WEBVIEW_TOKEN_KEY), 'second-token');
});
