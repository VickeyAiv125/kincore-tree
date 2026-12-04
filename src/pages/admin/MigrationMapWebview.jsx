import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTheme } from '../../context/ThemeContext';
import MigrationGeographicMap from './MigrationGeographicMap';
import CreateMigrationPoint from './CreateMigrationPoint';
import { migrationCoordinates } from './migrationCoordinates';

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';

const yearOf = (point) => {
    if (point.date_type === 'Exact Date' && point.date_value) {
        return new Date(point.date_value).getUTCFullYear();
    }
    if (point.date_type === 'Date Range' && point.date_range_start) {
        return new Date(point.date_range_start).getUTCFullYear();
    }
    if (point.date_type === 'Approximate' && point.approximate_period) {
        const year = Number(String(point.approximate_period).slice(0, 4));
        return Number.isNaN(year) ? '' : year;
    }
    return '';
};

const initials = (label) => {
    const parts = String(label || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '•';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
};

const MigrationMapWebview = () => {
    const { familySpaceId } = useParams();
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const { theme } = useTheme();
    const dark = theme === 'dark';
    const color = dark
        ? {
            page: '#12141C',
            text: '#F4F1EC',
            muted: '#A8A3B0',
            faint: '#7E7886',
            card: '#1C1E28',
            chip: '#2A2D38',
            line: '#343846',
            soft: '#3A241C',
            photo: '#2A2430',
            story: '#D5D0D8'
        }
        : {
            page: '#F4F1EC',
            text: '#1C1C1E',
            muted: '#6F6A78',
            faint: '#B0A8A0',
            card: '#FFFFFF',
            chip: '#FFFFFF',
            line: '#F1EBE6',
            soft: '#FFF1EA',
            photo: '#F3E6DE',
            story: '#4E4854'
        };
    const [migrationPoints, setMigrationPoints] = useState([]);
    const [stories, setStories] = useState([]);
    const [selectedId, setSelectedId] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [query, setQuery] = useState('');
    const [branch, setBranch] = useState('all');
    const [canManage, setCanManage] = useState(false);
    const [editor, setEditor] = useState(null);
    const [revision, setRevision] = useState(0);
    const token = searchParams.get('token') || localStorage.getItem('token');
    const trackRef = useRef(null);

    useEffect(() => {
        if (!familySpaceId) return;
        const abort = new AbortController();
        const family = encodeURIComponent(familySpaceId);
        const options = { headers: { Authorization: `Bearer ${token || ''}` }, signal: abort.signal };

        const fetchWebviewData = async () => {
            try {
                setLoading(true);
                setError(null);
                const response = await fetch(`${API_BASE}/families/${family}/migration-map`, options);
                if (!response.ok) {
                    const errData = await response.json().catch(() => ({}));
                    throw new Error(errData.error || 'Failed to fetch migration map');
                }
                const data = await response.json();
                if (abort.signal.aborted) return;
                const nextStories = Array.isArray(data.stories) ? data.stories : [];
                setMigrationPoints(data.migration_data || []);
                setStories(nextStories);
                setSelectedId(id => nextStories.some(story => story.id === id) ? id : nextStories[0]?.id || null);
            } catch (err) {
                if (!abort.signal.aborted) setError(err.message);
            } finally {
                if (!abort.signal.aborted) setLoading(false);
            }
        };
        fetchWebviewData();
        return () => abort.abort();
    }, [familySpaceId, token, revision]);

    useEffect(() => {
        if (!familySpaceId || !token) return;
        const abort = new AbortController();
        setCanManage(false);
        fetch(`${API_BASE}/family-admin/${encodeURIComponent(familySpaceId)}/migration-map?capability=manage`, {
            headers: { Authorization: `Bearer ${token}` },
            signal: abort.signal
        }).then(response => response.ok ? response.json() : null)
            .then(data => {
                if (!abort.signal.aborted) {
                    setCanManage(data?.can_manage === true && data.family_space_id === familySpaceId);
                }
            })
            .catch(() => {});
        return () => abort.abort();
    }, [familySpaceId, token]);

    useEffect(() => {
        const root = document.documentElement;
        root.style.colorScheme = dark ? 'dark' : 'light';
        root.style.backgroundColor = color.page;
        document.body.style.backgroundColor = color.page;
        return () => {
            root.style.colorScheme = '';
            root.style.backgroundColor = '';
            document.body.style.backgroundColor = '';
        };
    }, [dark, color.page]);

    const visiblePoints = useMemo(() => {
        const needle = query.trim().toLowerCase();
        return migrationPoints.filter(point => {
            const branches = Array.isArray(point.branches) ? point.branches : [];
            if (branch === 'paternal' && branches.length &&
                !branches.some(item => /paternal|father/i.test(String(item)))) return false;
            return !needle || `${point.from_location || ''} ${point.to_location || ''} ${yearOf(point)} ${point.title || ''}`
                .toLowerCase().includes(needle);
        });
    }, [migrationPoints, branch, query]);

    const selected = stories.find((story) => story.id === selectedId) || stories[0] || null;
    const years = stories.map((story) => Number(story.year)).filter((year) => !Number.isNaN(year) && year > 0);
    const dataMin = years.length ? Math.min(...years) : 1850;
    const dataMax = years.length ? Math.max(...years) : new Date().getUTCFullYear();
    const trackMin = Math.min(1850, dataMin);
    const trackMax = Math.max(new Date().getUTCFullYear(), dataMax);
    const selectedYear = Number(selected?.year) || dataMin;
    const thumb = trackMax === trackMin ? 50 : ((selectedYear - trackMin) / (trackMax - trackMin)) * 100;

    const chooseYear = (year) => {
        const target = Number(year);
        const nearest = stories.reduce((best, story) => {
            const storyYear = Number(story.year);
            if (!storyYear) return best;
            if (!best) return story;
            return Math.abs(storyYear - target) < Math.abs(Number(best.year) - target) ? story : best;
        }, null);
        if (nearest) {
            setSelectedId(nearest.id);
        }
    };

    if (editor && canManage) {
        return (
            <div className="min-h-screen px-4 py-3" style={{ background: color.page }}>
                <CreateMigrationPoint point={editor.point} familySpaceId={familySpaceId} authToken={token}
                    onCancel={() => setEditor(null)}
                    onSaved={() => {
                        setEditor(null);
                        setRevision(value => value + 1);
                    }} />
            </div>
        );
    }

    if (error) {
        return (
            <div className="flex h-screen items-center justify-center p-4 text-center" style={{ background: color.page }}>
                <p className="text-xs font-semibold text-red-500">{error}</p>
            </div>
        );
    }

    const yearSpan = Math.max(trackMax - trackMin, 1);
    const clampedThumb = Math.min(100, Math.max(0, thumb));
    const ticks = [
        { label: String(trackMin), at: 0 },
        ...[1900, 1950, 2000]
            .filter((year) => year > trackMin && year < trackMax)
            .map((year) => ({ label: String(year), at: ((year - trackMin) / yearSpan) * 100 })),
        { label: 'Now', at: 100 }
    ];
    const alongTrack = (percent) => `calc(11px + (100% - 22px) * ${percent / 100})`;
    const yearFromClientX = (clientX) => {
        const rect = trackRef.current?.getBoundingClientRect();
        if (!rect) return selectedYear;
        const pad = 11;
        const usable = Math.max(rect.width - pad * 2, 1);
        const ratio = Math.min(1, Math.max(0, (clientX - rect.left - pad) / usable));
        return Math.round(trackMin + ratio * yearSpan);
    };
    const scrubTimeline = (event) => {
        if (event.buttons === 0 && event.type === 'pointermove') return;
        chooseYear(yearFromClientX(event.clientX));
    };

    return (
        <div className="min-h-screen" style={{ background: color.page, color: color.text }}>
        <div className="mx-auto min-h-screen w-full max-w-[800px] px-4 pb-6 pt-3">
            <label className="flex items-center gap-2 rounded-full px-4 py-2.5 shadow-sm" style={{ background: color.card }}>
                <svg viewBox="0 0 24 24" className="h-4 w-4 text-[#B0A8A0]" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="11" cy="11" r="7" />
                    <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
                </svg>
                <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search places or people..."
                    className="w-full bg-transparent text-[13px] outline-none"
                    style={{ color: color.text }}
                />
            </label>

            <div className="relative mt-3">
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={() => setBranch('all')}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold ${
                            branch === 'all' ? 'bg-[#FF6A2B] text-white' : 'shadow-sm'
                        }`}
                        style={branch === 'all' ? undefined : { background: color.chip, color: color.muted }}
                    >
                        <span className="text-[13px]">☺</span> All Branches
                    </button>
                    <button
                        type="button"
                        onClick={() => setBranch('paternal')}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold ${
                            branch === 'paternal' ? 'bg-[#FF6A2B] text-white' : 'shadow-sm'
                        }`}
                        style={branch === 'paternal' ? undefined : { background: color.chip, color: color.muted }}
                    >
                        <span className="text-[13px]">☺</span> Paternal
                    </button>
                    <button type="button" className="grid h-8 w-8 place-items-center rounded-full shadow-sm" style={{ background: color.chip, color: color.muted }} aria-label="People">
                        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8">
                            <circle cx="12" cy="8" r="3" />
                            <path d="M5 19c1.4-3 3.8-4.5 7-4.5S17.6 16 19 19" strokeLinecap="round" />
                        </svg>
                    </button>
                </div>

                <div className="relative mt-3 h-[320px] overflow-hidden rounded-2xl sm:h-[400px]">
                    <MigrationGeographicMap points={visiblePoints} onSelect={point => setSelectedId(point.id)} />
                </div>
                {loading && <p role="status" className="py-2 text-sm">Loading migration points…</p>}
                {!loading && visiblePoints.length === 0 && (
                    <p className="py-2 text-sm" style={{ color: color.muted }}>
                        {migrationPoints.length ? 'No migration points match this filter.' : 'No migration points yet.'}
                    </p>
                )}
                {canManage && !loading && (
                    <button type="button" onClick={() => setEditor({})}
                        className="my-3 rounded-lg bg-[#FF6A2B] px-3 py-2 text-sm font-semibold text-white">
                        Add Migration Point
                    </button>
                )}
                {!loading && visiblePoints.length > 0 && (
                    <details className="my-3 rounded-xl p-3" style={{ background: color.card }}>
                        <summary className="cursor-pointer text-sm font-semibold">Migration Points ({visiblePoints.length})</summary>
                        <ul className="mt-2 divide-y" style={{ borderColor: color.line }}>
                            {visiblePoints.map(point => {
                                const hasFrom = migrationCoordinates(point.from_lat, point.from_lng);
                                const hasTo = migrationCoordinates(point.to_lat, point.to_lng);
                                return (
                                    <li key={point.id} className="flex items-center justify-between gap-2 py-2">
                                        <button type="button" onClick={() => setSelectedId(point.id)} className="text-left text-sm">
                                            <span className="block font-semibold">{point.title || 'Migration'}</span>
                                            <span className="block text-xs" style={{ color: color.muted }}>
                                                {point.from_location || 'Unknown origin'} → {point.to_location || 'Unknown destination'}
                                            </span>
                                            {(!hasFrom || !hasTo) && (
                                                <span className="block text-xs" style={{ color: color.muted }}>Missing map coordinates</span>
                                            )}
                                        </button>
                                        {canManage && (
                                            <button type="button" onClick={() => setEditor({ point })}
                                                aria-label={`Edit ${point.title || 'Migration Point'}`}
                                                className="rounded px-3 py-2 text-sm font-semibold text-[#C34515]">
                                                Edit
                                            </button>
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                    </details>
                )}
            </div>

            {!loading && selected && (
                <div className="mt-1">
                    <div className="flex items-center justify-between">
                        <p className="text-[13px] font-semibold leading-none text-[#FF6A2B]">{selectedYear}</p>
                        <p className="text-[13px] font-semibold leading-none tracking-[0.12em]" style={{ color: color.faint }}>TIMELINE</p>
                    </div>
                    <div className="relative pt-7">
                        <span
                            className="absolute top-0 z-20 -translate-x-1/2 rounded-full px-2 py-px text-[12px] font-bold leading-none shadow-[0_2px_8px_rgba(28,28,30,0.12)]"
                            style={{ left: alongTrack(clampedThumb), background: color.card, color: color.text }}
                        >
                            {selectedYear}
                        </span>
                        <div
                            ref={trackRef}
                            role="slider"
                            tabIndex={0}
                            aria-label="Migration timeline"
                            aria-valuemin={trackMin}
                            aria-valuemax={trackMax}
                            aria-valuenow={Math.min(Math.max(selectedYear, trackMin), trackMax)}
                            className="relative z-10 h-5 cursor-pointer touch-none outline-none"
                            onPointerDown={(event) => {
                                event.currentTarget.setPointerCapture(event.pointerId);
                                scrubTimeline(event);
                            }}
                            onPointerMove={scrubTimeline}
                            onKeyDown={(event) => {
                                if (event.key === 'ArrowRight' || event.key === 'ArrowUp') chooseYear(selectedYear + 1);
                                if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') chooseYear(selectedYear - 1);
                            }}
                        >
                            <div
                                className="absolute top-1 h-[7px] -translate-y-1/2 rounded-full"
                                style={{ left: 11, right: 11, background: dark ? '#3A3D4A' : '#E4E2EC' }}
                            >
                                <div
                                    className="h-full rounded-full"
                                    style={{ width: `${clampedThumb}%`, background: dark ? '#C4846A' : '#F0B0A0' }}
                                />
                            </div>
                            <span
                                className="absolute top-1 z-10 h-[22px] w-[22px] -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] shadow-[0_1px_4px_rgba(28,28,30,0.18)]"
                                style={{ left: alongTrack(clampedThumb), background: '#FF6A2B', borderColor: dark ? '#1C1E28' : '#FFFFFF' }}
                            />
                        </div>
                        <div className="relative -mt-2.5 h-4 text-[11px] font-medium" style={{ color: color.faint }}>
                            {ticks.map((tick) => (
                                <span
                                    key={`${tick.label}-${tick.at}`}
                                    className="absolute top-0"
                                    style={
                                        tick.at === 0
                                            ? { left: 0 }
                                            : tick.at === 100
                                                ? { right: 0 }
                                                : { left: alongTrack(tick.at), transform: 'translateX(-50%)' }
                                    }
                                >
                                    {tick.label}
                                </span>
                            ))}
                        </div>
                    </div>

                    <article className="mt-3 flex gap-3 rounded-[22px] p-3 shadow-[0_8px_24px_rgba(0,0,0,0.12)]" style={{ background: color.card }}>
                        <div className="h-[84px] w-[84px] shrink-0 overflow-hidden rounded-2xl" style={{ background: color.photo }}>
                            {selected.image ? (
                                <img src={selected.image} alt="" className="h-full w-full object-cover" />
                            ) : (
                                <div className="grid h-full w-full place-items-center text-sm font-bold text-[#FF6A2B]">
                                    {initials(selected.person_name || selected.location || selected.title)}
                                </div>
                            )}
                        </div>
                        <div className="min-w-0 flex-1">
                            {selected.location ? (
                                <p className="flex items-center gap-1 text-[11px] font-bold tracking-wide text-[#FF6A2B]">
                                    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="currentColor" aria-hidden="true">
                                        <path d="M12 2.5a7 7 0 0 0-7 7c0 5.1 6.1 11.3 6.4 11.6a.9.9 0 0 0 1.2 0C12.9 20.8 19 14.6 19 9.5a7 7 0 0 0-7-7Zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5Z" />
                                    </svg>
                                    {selected.location.toUpperCase()}
                                </p>
                            ) : null}
                            <h2 className="mt-0.5 text-[16px] font-bold leading-tight">{selected.title}</h2>
                            <p className="mt-1 text-[12px]" style={{ color: color.muted }}>
                                {selected.year || 'Profile'}{selected.person_name ? ` • ${selected.person_name}` : ''}
                            </p>
                            {selected ? (
                                <div className="mt-2 flex justify-end">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const token = searchParams.get('token') || '';
                                            const q = token ? `?token=${encodeURIComponent(token)}` : '';
                                            navigate(`/migration-map/webview/${familySpaceId}/story/${encodeURIComponent(selected.id)}${q}`);
                                        }}
                                        className="rounded-full px-3 py-1 text-[12px] font-semibold text-[#FF6A2B]"
                                        style={{ background: color.soft }}
                                    >
                                        Read Story →
                                    </button>
                                </div>
                            ) : null}
                        </div>
                    </article>
                </div>
            )}
        </div>
        </div>
    );
};

export default MigrationMapWebview;
