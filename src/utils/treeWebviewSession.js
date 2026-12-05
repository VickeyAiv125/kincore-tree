import { TREE_WEBVIEW_TOKEN_KEY } from './treeWebviewNav.js';

// A gate can reconnect its effects after StrictMode or lazy content suspends.
// Keep the settled promise too: the backend consumes each code exactly once.
export const createTreeWebviewSession = ({ code, apiBase, storage, fetchImpl = fetch }) => {
    let request;
    return () => {
        if (!request) {
            request = Promise.resolve().then(async () => {
                storage.removeItem(TREE_WEBVIEW_TOKEN_KEY);
                const response = await fetchImpl(apiBase + '/clantree/webview-auth/exchange', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    cache: 'no-store',
                    body: JSON.stringify({ code }),
                });
                const payload = await response.json().catch(() => ({}));
                if (!response.ok || !payload.access_token) {
                    throw new Error(payload.error || 'Could not start the tree session.');
                }
                storage.setItem(TREE_WEBVIEW_TOKEN_KEY, payload.access_token);
            });
        }
        return request;
    };
};
