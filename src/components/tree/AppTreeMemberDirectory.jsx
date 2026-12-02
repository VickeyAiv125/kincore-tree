import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { getAvatar, getPersonName } from './AppTreeNodes';
import { treeText } from '../../utils/treeLocale';

const PAGE_SIZE = 25;

const AppTreeMemberDirectory = ({ familySpaceId, apiBase, authToken, linkedMembers = [], initialQuery = '', onClose, onSelect }) => {
    const [query, setQuery] = useState(initialQuery);
    const [search, setSearch] = useState(initialQuery.trim());
    const [page, setPage] = useState(1);
    const [members, setMembers] = useState([]);
    const [total, setTotal] = useState(0);
    const [totalPages, setTotalPages] = useState(0);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        const timer = setTimeout(() => setSearch(query.trim()), 250);
        return () => clearTimeout(timer);
    }, [query]);

    useEffect(() => {
        const controller = new AbortController();
        const params = new URLSearchParams({
            family_space_id: familySpaceId,
            query: search,
            page: String(page),
            page_size: String(PAGE_SIZE),
        });
        setLoading(true);
        setError('');
        fetch(`${apiBase}/clantree/directory?${params}`, {
            headers: { Authorization: `Bearer ${authToken}` },
            signal: controller.signal,
        })
            .then(async (response) => {
                const body = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(body.error || treeText('tree.directoryLoadError'));
                return body;
            })
            .then((body) => {
                setMembers(body.members || []);
                setTotal(body.total || 0);
                setTotalPages(body.total_pages || 0);
            })
            .catch((fetchError) => {
                if (fetchError.name !== 'AbortError') setError(fetchError.message);
            })
            .finally(() => {
                if (!controller.signal.aborted) setLoading(false);
            });
        return () => controller.abort();
    }, [apiBase, authToken, familySpaceId, page, search]);

    const firstResult = total ? (page - 1) * PAGE_SIZE + 1 : 0;
    const lastResult = Math.min(page * PAGE_SIZE, total);
    const matchingLinkedMembers = linkedMembers.filter((member) =>
        getPersonName(member).toLowerCase().includes(search.toLowerCase())
    );

    return (
        <div className="fixed inset-0 z-50 flex flex-col bg-[#F7F5F2] dark:bg-brand-darkBg text-[#1F1D2B] dark:text-brand-darkText" role="dialog" aria-modal="true" aria-label={treeText('tree.memberDirectory')}>
            <div className="flex items-center justify-between gap-3 border-b border-[#E6E1DB] dark:border-brand-darkBorder bg-white dark:bg-brand-darkCard px-4 py-3">
                <div>
                    <h2 className="text-lg font-extrabold">{treeText('tree.memberDirectory')}</h2>
                    <p className="text-xs text-[#6F6A78] dark:text-brand-darkMuted">{treeText('tree.directoryHint')}</p>
                </div>
                <button type="button" onClick={onClose} aria-label={treeText('tree.close')} className="rounded-full p-2 hover:bg-[#F7F5F2] dark:hover:bg-brand-darkBg">
                    <X size={20} />
                </button>
            </div>

            <div className="mx-auto flex w-full max-w-5xl flex-1 min-h-0 flex-col gap-3 p-3 sm:p-5">
                <label className="flex items-center gap-2 rounded-xl border border-[#E6E1DB] dark:border-brand-darkBorder bg-white dark:bg-brand-darkCard px-3 py-2.5">
                    <Search size={18} className="text-[#9A96A3]" />
                    <input
                        value={query}
                        onChange={(event) => { setQuery(event.target.value); setPage(1); }}
                        placeholder={treeText('tree.searchMembers')}
                        aria-label={treeText('tree.searchMembers')}
                        className="w-full min-w-0 bg-transparent text-sm outline-none"
                    />
                </label>

                <div className="flex-1 min-h-0 overflow-auto rounded-xl border border-[#E6E1DB] dark:border-brand-darkBorder bg-white dark:bg-brand-darkCard">
                    {error ? (
                        <p className="p-5 text-sm text-red-600">{error}</p>
                    ) : loading ? (
                        <p className="p-5 text-sm text-[#6F6A78]">{treeText('tree.loadingMembers')}</p>
                    ) : members.length === 0 && matchingLinkedMembers.length === 0 ? (
                        <p className="p-5 text-sm text-[#6F6A78]">{treeText('tree.noMembersFound')}</p>
                    ) : (
                        <>
                        {page === 1 && matchingLinkedMembers.length > 0 && (
                            <div className="border-b border-[#E6E1DB] dark:border-brand-darkBorder p-3">
                                <h3 className="mb-2 text-xs font-bold text-[#6F6A78] dark:text-brand-darkMuted">{treeText('tree.linkedMembers')}</h3>
                                {matchingLinkedMembers.map((member) => (
                                    <button key={member.id} type="button" onClick={() => onSelect(member)} className="flex w-full items-center gap-2 rounded-lg px-1 py-2 text-left hover:bg-[#FFF6F1] dark:hover:bg-brand-darkBg">
                                        <img src={getAvatar(member)} alt="" className="h-9 w-9 rounded-full object-cover" loading="lazy" />
                                        <span className="min-w-0 flex-1 truncate text-sm font-semibold">{getPersonName(member)}</span>
                                        <span className="text-sm font-bold text-[#FF6A2B]">{treeText('tree.viewMember')}</span>
                                    </button>
                                ))}
                            </div>
                        )}
                        {members.length > 0 && (
                        <table className="w-full table-auto text-left text-sm">
                            <thead className="sticky top-0 bg-[#F7F5F2] dark:bg-brand-darkBg text-xs text-[#6F6A78] dark:text-brand-darkMuted">
                                <tr>
                                    <th className="px-3 py-3 font-semibold">{treeText('tree.memberName')}</th>
                                    <th className="hidden sm:table-cell px-3 py-3 font-semibold">{treeText('tree.gender')}</th>
                                    <th className="hidden sm:table-cell px-3 py-3 font-semibold">{treeText('tree.status')}</th>
                                    <th className="px-3 py-3 font-semibold text-right">{treeText('tree.viewMember')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {members.map((member) => {
                                    const status = member.is_alive === false || member.status === 'deceased'
                                        ? treeText('tree.deceased')
                                        : member.is_alive === true ? treeText('tree.living') : treeText('tree.unknown');
                                    return (
                                        <tr key={member.id} className="border-t border-[#F0EBE5] dark:border-brand-darkBorder">
                                            <td className="px-3 py-2">
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <img src={getAvatar(member)} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" loading="lazy" />
                                                    <span className="truncate font-semibold">{getPersonName(member)}</span>
                                                </div>
                                            </td>
                                            <td className="hidden sm:table-cell px-3 py-2">{member.gender || '—'}</td>
                                            <td className="hidden sm:table-cell px-3 py-2">{status}</td>
                                            <td className="px-3 py-2 text-right">
                                                <button type="button" onClick={() => onSelect(member)} className="rounded-lg px-3 py-2 font-bold text-[#FF6A2B] hover:bg-[#FFF1EA]">
                                                    {treeText('tree.viewMember')}
                                                </button>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                        )}
                        </>
                    )}
                </div>

                <div className="flex items-center justify-between gap-3 text-xs text-[#6F6A78] dark:text-brand-darkMuted">
                    <span>{firstResult}–{lastResult} / {total}</span>
                    <div className="flex items-center gap-2">
                        <button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={loading || page <= 1} aria-label={treeText('tree.previousPage')} className="rounded-lg border border-[#E6E1DB] dark:border-brand-darkBorder p-2 disabled:opacity-40"><ChevronLeft size={16} /></button>
                        <span>{page} / {Math.max(totalPages, 1)}</span>
                        <button type="button" onClick={() => setPage((current) => current + 1)} disabled={loading || page >= totalPages} aria-label={treeText('tree.nextPage')} className="rounded-lg border border-[#E6E1DB] dark:border-brand-darkBorder p-2 disabled:opacity-40"><ChevronRight size={16} /></button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default AppTreeMemberDirectory;
