import test from 'node:test';
import assert from 'node:assert/strict';
import {
    getTreeWebviewContext,
    getTreeWebviewToken,
    treeWebviewHomePath,
    treeWebviewFormPath,
} from './treeWebviewNav.js';

const setWindow = ({ pathname, search, sessionToken = null, storedToken = null }) => {
    globalThis.window = {
        location: { pathname, search },
        sessionStorage: {
            getItem: (key) => key === 'kincore_tree_webview_token' ? sessionToken : null,
        },
        localStorage: {
            getItem: (key) => key === 'token'
                ? storedToken
                : key === 'currentFamilySpaceId' ? 'family-from-storage' : null,
        },
    };
};

test('tree WebView auth comes from session storage, not the URL', () => {
    setWindow({
        pathname: '/family-tree/webview/family-1',
        search: '?view=app&code=one-time-code&token=old-jwt',
        sessionToken: 'session-access-token',
        storedToken: 'admin-token',
    });

    assert.equal(getTreeWebviewToken(), 'session-access-token');
    assert.equal(getTreeWebviewContext().token, 'session-access-token');
    assert.equal(getTreeWebviewContext().spaceId, 'family-1');

    setWindow({
        pathname: '/family-tree/webview/family-1',
        search: '?view=app&token=old-jwt',
        storedToken: 'admin-token',
    });
    assert.equal(getTreeWebviewToken(), null);
});

test('tree WebView internal navigation never appends an authentication token', () => {
    assert.equal(
        treeWebviewHomePath('family-1', 'sensitive-token'),
        '/family-tree/webview/family-1?view=app',
    );
    assert.equal(
        treeWebviewFormPath('family-1', 'add-child', 'sensitive-token'),
        '/family-tree/webview/family-1/add-child?view=app',
    );
});

test('regular admin tree routes retain their existing localStorage session', () => {
    setWindow({
        pathname: '/owner/family-tree',
        search: '',
        storedToken: 'admin-token',
    });

    assert.equal(getTreeWebviewToken(), 'admin-token');
});
