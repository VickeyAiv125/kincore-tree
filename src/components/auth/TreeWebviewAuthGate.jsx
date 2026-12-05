import React, { useEffect, useState } from 'react';
import { createTreeWebviewSession } from '../../utils/treeWebviewSession';

const API_BASE = String(
    import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api',
).replace(/\/$/, '');

const TreeWebviewAuthGate = ({ children }) => {
    const [handoffCode] = useState(
        () => new URLSearchParams(window.location.search).get('code'),
    );
    const [startSession] = useState(() => createTreeWebviewSession({
        code: handoffCode,
        apiBase: API_BASE,
        storage: window.sessionStorage,
    }));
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

        let active = true;
        startSession()
            .then(() => {
                if (!active) return;
                setStatus('ready');
            })
            .catch(() => {
                if (active) setStatus('error');
            });

        return () => {
            active = false;
        };
    }, [handoffCode, startSession]);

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
