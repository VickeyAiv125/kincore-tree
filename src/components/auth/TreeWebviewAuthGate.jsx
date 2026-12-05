import React, { useEffect, useState } from 'react';
import {
    TREE_WEBVIEW_TOKEN_KEY,
} from '../../utils/treeWebviewNav';

const API_BASE = String(
    import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api',
).replace(/\/$/, '');

const inFlightExchanges = new Map();

const exchangeCode = (code) => {
    if (inFlightExchanges.has(code)) return inFlightExchanges.get(code);

    const request = fetch(`${API_BASE}/clantree/webview-auth/exchange`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ code }),
    }).then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || !payload.access_token) {
            throw new Error(payload.error || 'Could not start the tree session.');
        }
        return payload;
    }).finally(() => inFlightExchanges.delete(code));

    inFlightExchanges.set(code, request);
    return request;
};

const TreeWebviewAuthGate = ({ children }) => {
    const [handoffCode] = useState(
        () => new URLSearchParams(window.location.search).get('code'),
    );
    const [status, setStatus] = useState(handoffCode ? 'loading' : 'ready');

    useEffect(() => {
        const cleanUrl = new URL(window.location.href);
        const hadSensitiveQuery = cleanUrl.searchParams.has('code')
            || cleanUrl.searchParams.has('token');
        cleanUrl.searchParams.delete('code');
        cleanUrl.searchParams.delete('token');
        if (hadSensitiveQuery) {
            window.history.replaceState(
                window.history.state,
                '',
                `${cleanUrl.pathname}${cleanUrl.search}${cleanUrl.hash}`,
            );
        }
        if (!handoffCode) return undefined;

        try {
            window.sessionStorage.removeItem(TREE_WEBVIEW_TOKEN_KEY);
        } catch {
            // The session write below will report unavailable storage as an error.
        }

        let active = true;
        exchangeCode(handoffCode)
            .then((payload) => {
                if (!active) return;
                window.sessionStorage.setItem(
                    TREE_WEBVIEW_TOKEN_KEY,
                    payload.access_token,
                );
                setStatus('ready');
            })
            .catch(() => {
                if (active) setStatus('error');
            });

        return () => {
            active = false;
        };
    }, [handoffCode]);

    if (status === 'ready') return children;

    return (
        <main className="min-h-screen bg-[#FFF9F1] dark:bg-brand-darkBg flex items-center justify-center p-6">
            <section className="max-w-md text-center">
                <h1 className="text-xl font-bold text-gray-900 dark:text-brand-darkText">
                    {status === 'loading' ? 'Opening your family tree…' : 'Tree session expired'}
                </h1>
                {status === 'error' && (
                    <p className="mt-3 text-sm text-gray-600 dark:text-gray-300">
                        Close the Tree screen and open it again to start a secure session.
                    </p>
                )}
            </section>
        </main>
    );
};

export default TreeWebviewAuthGate;
