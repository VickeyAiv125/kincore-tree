import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { getTreeWebviewContext } from '../../utils/treeWebviewNav';
import { formatParentRelationship, getTreeLanguage, treeText } from '../../utils/treeLocale';
import { getUpcomingBirthdays } from '../../utils/upcomingBirthdays';
import { useTheme } from '../../context/ThemeContext';
import TreeNodeAddModal from '../../components/tree/TreeNodeAddModal';
import AppTreeMemberDirectory from '../../components/tree/AppTreeMemberDirectory';
import {
    AppAddChildNode,
    AppAvatarNode,
    AppCoupleUnit,
    AppMemberProfileSheet,
    AppTreeHeader,
    AppTreeMemberSearch,
    AppTreeTabs,
    getLoggedInUserId,
    groupGenerationUnits,
    isYou,
} from '../../components/tree/AppTreeNodes';
import {
    Plus, Minus, Baby, Shield, Lock, UserCheck, MapPin, FileText,
    Palette, Skull, Calendar, RefreshCw, Undo2, Save, Info, UserPlus, Search, GitMerge, Heart, ChevronUp,
    CheckCircle2, AlertTriangle, UserRoundPlus, X
} from 'lucide-react';

/* ─────────────────────────────────────────────
   HELPERS
───────────────────────────────────────────── */
const API = import.meta.env.VITE_API_BASE_URL || `${import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api'}`;
const token = () => new URLSearchParams(window.location.search).get('token') || localStorage.getItem('token');
const getTreeViewStorageKey = () => {
    const webviewSpaceId = window.location.pathname.match(/\/family-tree\/webview\/([^/]+)/)?.[1];
    const familySpaceId = webviewSpaceId || localStorage.getItem('currentFamilySpaceId') || 'default';
    return `kincore_tree_view_mode_v2_${familySpaceId}`;
};

const getPersonName = (p) =>
    p?.full_name || `${p?.first_name || ''} ${p?.last_name || ''}`.trim() || 'Unknown';

const getAvatar = (p) => {
    const n = getPersonName(p);
    const avatarName = n.replace(/\[[^\]]*\]/g, ' ').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim() || 'Family Member';
    return p?.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(avatarName)}&background=random&color=fff&bold=true`;
};

const getStatus = (p) => ({
    isPrivate: p?.profile_visibility === 'private' || !!p?.hide_sensitive_details,
    isClaimed: !!p?.claimed_by,
    isMinor: !!p?.is_minor,
    // familyController stores status='deceased'; treeController uses is_alive=false
    isDeceased: p?.is_alive === false || p?.status === 'deceased',
});

const mapToMember = (p) => ({
    ...p,
    name: getPersonName(p),
    role: p?.occupation || 'Family Member',
    avatar: getAvatar(p),
    // familyController uses birth_date; treeController uses date_of_birth
    dob: p?.birth_date || p?.date_of_birth || 'Unknown',
    pob: p?.place_of_birth || 'Unknown',
    dna: p?.dna_ref || 'Locked',
    branch: p?.family_branches?.name || 'Primary',
    // familyController uses bio; treeController uses bio_notes
    notes: p?.bio || p?.bio_notes || '',
});

/* Build generational hierarchy from flat persons + relationships arrays */
const buildTree = (persons, relationships) => {
    const personMap = new Map(persons.map(p => [p.id, p]));
    const childrenOf = {};   // parentId → [childId]
    const parentsOf = {};    // childId  → [parentId]
    const lineageChildrenOf = {}; // Guardian/godparent links do not define ancestry.
    const spouseOf = {};     // personId → [spouseId]

    const parentLinkLabels = {};
    const parentLinkKinds = {};
    const linkLabel = formatParentRelationship;

    (relationships || []).forEach(rel => {
        const type = String(rel.relationship_type || rel.relation_type || '').toLowerCase();
        if (type === 'parent' || type.startsWith('parent:')) {
            if (!childrenOf[rel.person_id]) childrenOf[rel.person_id] = [];
            childrenOf[rel.person_id].push(rel.related_person_id);
            const kind = rel.relationship_kind || type.split(':')[1] || 'biological';
            if (!['guardian', 'godparent'].includes(kind)) {
                if (!parentsOf[rel.related_person_id]) parentsOf[rel.related_person_id] = [];
                parentsOf[rel.related_person_id].push(rel.person_id);
                if (!lineageChildrenOf[rel.person_id]) lineageChildrenOf[rel.person_id] = [];
                lineageChildrenOf[rel.person_id].push(rel.related_person_id);
            }
            const label = linkLabel(type);
            const key = `${rel.person_id}:${rel.related_person_id}`;
            parentLinkKinds[key] = kind;
            const customLabel = rel.relationship_label;
            if (label || customLabel) parentLinkLabels[key] = customLabel || label;
        } else if (type === 'spouse') {
            if (!spouseOf[rel.person_id]) spouseOf[rel.person_id] = [];
            spouseOf[rel.person_id].push(rel.related_person_id);
            if (!spouseOf[rel.related_person_id]) spouseOf[rel.related_person_id] = [];
            spouseOf[rel.related_person_id].push(rel.person_id);
        }
    });

    // Calculate depths
    const depths = new Map();

    // Initialize roots at depth 0
    persons.forEach(p => {
        if (!(parentsOf[p.id] || []).length) {
            depths.set(p.id, 0);
        }
    });

    // Iteratively resolve depths until no changes (handles multi-generation paths)
    // We run until both Parent and Spouse constraints are fully satisfied
    let changed = true;
    let iterations = 0;
    while (changed && iterations < 50) {
        changed = false;
        iterations++;

        persons.forEach(p => {
            // 1. Parent Constraint: Child must be below all parents
            const parents = parentsOf[p.id] || [];
            if (parents.length > 0) {
                const parentDepths = parents.map(pid => depths.get(pid)).filter(d => d !== undefined);
                if (parentDepths.length > 0) {
                    const minPossibleDepth = Math.max(...parentDepths) + 1;
                    const currentDepth = depths.get(p.id);
                    if (currentDepth === undefined || currentDepth < minPossibleDepth) {
                        depths.set(p.id, minPossibleDepth);
                        changed = true;
                    }
                }
            } else if (depths.get(p.id) === undefined) {
                // Initial root state (only for nodes with no parents)
                depths.set(p.id, 0);
                changed = true;
            }

            // 2. Spouse Constraint: Spouses should ideally be in the same row
            // We only force alignment if it doesn't create a circular logic issue
            const spouses = spouseOf[p.id] || [];
            spouses.forEach(sid => {
                const d1 = depths.get(p.id);
                const d2 = depths.get(sid);

                if (d1 !== undefined && d2 !== undefined && d1 !== d2) {
                    const maxD = Math.max(d1, d2);
                    if (d1 < maxD) { depths.set(p.id, maxD); changed = true; }
                    if (d2 < maxD) { depths.set(sid, maxD); changed = true; }
                } else if (d1 !== undefined && d2 === undefined) {
                    depths.set(sid, d1);
                    changed = true;
                } else if (d2 !== undefined && d1 === undefined) {
                    depths.set(p.id, d2);
                    changed = true;
                }
            });
        });
    }

    // Final safety: Ensure everyone has a depth
    persons.forEach(p => {
        if (depths.get(p.id) === undefined) depths.set(p.id, 0);
    });

    // Group into generations
    const maxDepth = Math.max(-1, ...Array.from(depths.values()));
    const generations = [];
    for (let i = 0; i <= maxDepth; i++) {
        const gen = persons.filter(p => depths.get(p.id) === i);
        if (gen.length > 0) generations.push(gen);
    }

    // Add any lingering orphans who somehow got no depth
    const orphans = persons.filter(p => depths.get(p.id) === undefined);
    if (orphans.length > 0) {
        if (generations.length === 0) generations.push(orphans);
        else generations[0] = [...generations[0], ...orphans];
    }

    return { generations, childrenOf, lineageChildrenOf, parentsOf, spouseOf, personMap, parentLinkLabels, parentLinkKinds };
};

/* Ordinal helper: 1 → "1ST", 2 → "2ND" etc. */
const TREE_BACKGROUNDS = [
    { id: 'cream', label: 'Cream', color: '#F7F5F2' },
    { id: 'white', label: 'White', color: '#FFFFFF' },
    { id: 'sand', label: 'Sand', color: '#E8D5C4' },
    { id: 'sage', label: 'Sage', color: '#D5E2D6' },
    { id: 'night', label: 'Night', color: '#12141C' },
    { id: 'ink', label: 'Ink', color: '#1B2430' },
];

const getTreeContrastColors = (hexColor) => {
    const channels = String(hexColor || '').replace('#', '').match(/.{2}/g)?.map((channel) => parseInt(channel, 16) / 255) || [1, 1, 1];
    const luminance = channels.slice(0, 3).reduce((sum, channel, index) => {
        const linear = channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
        return sum + linear * [0.2126, 0.7152, 0.0722][index];
    }, 0);
    return luminance < 0.42
        ? { line: 'rgba(255,255,255,0.72)', label: '#F3F4F6' }
        : { line: 'rgba(74,64,56,0.78)', label: '#4A4038' };
};

const ordinal = (n) => {
    const s = ['TH', 'ST', 'ND', 'RD'];
    const v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]) + ' GENERATION';
};

const UpcomingBirthdaysPanel = ({ birthdays, onSelect }) => {
    const locale = getTreeLanguage() === 'zh' ? 'zh-CN' : 'en';

    return (
        <section className="w-full max-w-2xl px-4 py-6 sm:px-6">
            <div className="mb-5 flex items-end justify-between gap-3">
                <div>
                    <h2 className="text-xl font-extrabold text-[#1F1D2B] dark:text-brand-darkText">{treeText('tree.upcomingBirthdays')}</h2>
                    <p className="mt-1 text-sm text-[#6F6A78] dark:text-brand-darkMuted">{treeText('tree.birthdayHorizon')}</p>
                </div>
                <span className="rounded-full bg-[#FFF1EA] px-3 py-1 text-xs font-bold text-[#FF6A2B] dark:bg-brand-orange/10">
                    {birthdays.length}
                </span>
            </div>

            {birthdays.length ? (
                <div className="space-y-3">
                    {birthdays.map(({ person, date, daysUntil }) => {
                        const when = daysUntil === 0
                            ? treeText('tree.birthdayToday')
                            : daysUntil === 1
                                ? treeText('tree.birthdayTomorrow')
                                : treeText('tree.birthdayInDays', { days: daysUntil });
                        const dateLabel = new Intl.DateTimeFormat(locale, {
                            weekday: 'short',
                            month: 'long',
                            day: 'numeric',
                        }).format(date);

                        return (
                            <button
                                key={person.id}
                                type="button"
                                onClick={() => onSelect?.(person)}
                                className="flex w-full items-center gap-3 rounded-2xl border border-[#E6E1DB] bg-white p-3 text-left shadow-sm transition-colors hover:border-[#FFB08E] dark:border-brand-darkBorder dark:bg-brand-darkCard"
                            >
                                <img src={getAvatar(person)} alt="" className="h-12 w-12 shrink-0 rounded-full object-cover" />
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm font-bold text-[#1F1D2B] dark:text-brand-darkText">{getPersonName(person)}</span>
                                    <span className="mt-0.5 block text-xs text-[#6F6A78] dark:text-brand-darkMuted">{dateLabel}</span>
                                </span>
                                <span className="shrink-0 rounded-full bg-[#FFF1EA] px-2.5 py-1 text-xs font-bold text-[#FF6A2B] dark:bg-brand-orange/10">
                                    {when}
                                </span>
                            </button>
                        );
                    })}
                </div>
            ) : (
                <div className="rounded-2xl border border-dashed border-[#E6E1DB] px-5 py-12 text-center text-sm text-[#6F6A78] dark:border-brand-darkBorder dark:text-brand-darkMuted">
                    {treeText('tree.noUpcomingBirthdays')}
                </div>
            )}
        </section>
    );
};

/* ─────────────────────────────────────────────
   SUB-COMPONENTS
───────────────────────────────────────────── */
const LegendItem = ({ icon: Icon, label, color }) => (
    <div className="flex items-center space-x-2 bg-white/50 dark:bg-brand-darkCard/50 px-3 py-1.5 rounded-full border border-gray-100 dark:border-brand-darkBorder transition-colors">
        <div className={`w-5 h-5 ${color} rounded-full flex items-center justify-center text-white shadow-sm`}>
            <Icon size={10} strokeWidth={3} />
        </div>
        <span className="text-[10px] font-black text-gray-500 dark:text-gray-400 uppercase tracking-tight">{label}</span>
    </div>
);

const TreeNode = React.forwardRef(({ person, isActive, isChild, onAddClick, onClick, alwaysShowAdd }, ref) => {
    const [isHovered, setIsHovered] = useState(false);
    const name = getPersonName(person);
    const status = getStatus(person);
    const roleBadge = person.role || person.occupation || (person.is_synthesized ? 'Member' : null);

    return (
        <div
            ref={ref}
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => setIsHovered(false)}
            onClick={onClick}
            className={`flex items-center p-4 rounded-2xl border transition-all duration-300 cursor-pointer w-64 relative group ${isActive
                ? 'border-brand-orange bg-white dark:bg-brand-orange/5 ring-4 ring-brand-orange/10 shadow-lg scale-105 z-10'
                : 'border-gray-100 dark:border-brand-darkBorder bg-white dark:bg-brand-darkCard shadow-sm hover:shadow-md hover:scale-105'}`}
        >
            {/* Child indicator — triangle at top-center for nodes that have parents */}
            {isChild && (
                <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 z-20">
                    <div className="w-5 h-5 bg-brand-darkBg dark:bg-brand-darkCard border border-gray-200 dark:border-brand-darkBorder rounded-full flex items-center justify-center shadow-sm">
                        <ChevronUp size={10} className="text-gray-400 dark:text-gray-500" strokeWidth={3} />
                    </div>
                </div>
            )}

            {/* Status Badges */}
            <div className="absolute -top-2 -right-2 flex space-x-1 z-10 scale-90">
                {status.isPrivate && <div className="w-5 h-5 bg-gray-900 text-white rounded-full flex items-center justify-center shadow-lg"><Lock size={10} /></div>}
                {status.isClaimed && <div className="w-5 h-5 bg-blue-500 text-white rounded-full flex items-center justify-center shadow-lg"><UserCheck size={10} /></div>}
                {status.isMinor && <div className="w-5 h-5 bg-brand-orange text-white rounded-full flex items-center justify-center shadow-lg"><Baby size={10} /></div>}
                {status.isDeceased && <div className="w-5 h-5 bg-gray-400 text-white rounded-full flex items-center justify-center shadow-lg"><Skull size={10} /></div>}
            </div>

            {/* Add (+) — opens spouse / parent / member menu */}
            <div className={`absolute -bottom-3.5 left-1/2 -translate-x-1/2 transition-all duration-200 z-20 ${alwaysShowAdd || isHovered ? 'opacity-100 scale-100' : 'opacity-25 scale-90'}`}>
                <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); onAddClick?.(person); }}
                    className={`${alwaysShowAdd ? 'w-9 h-9' : 'w-7 h-7'} bg-brand-orange text-white rounded-full flex items-center justify-center shadow-md hover:scale-110 active:scale-95 transition-transform`}
                    title="Add spouse, parent, child, or member"
                    aria-label="Add spouse, parent, child, or member"
                >
                    <Plus size={alwaysShowAdd ? 16 : 13} strokeWidth={3} />
                </button>
            </div>

            <div className="w-12 h-12 rounded-2xl overflow-hidden shrink-0 border-2 border-orange-100 dark:border-brand-orange/30 shadow-inner">
                <img src={getAvatar(person)} alt={name} className="w-full h-full object-cover" />
            </div>
            <div className="ml-4 text-left overflow-hidden">
                <h4 className="text-[10px] font-extrabold text-gray-900 dark:text-brand-darkText leading-tight truncate">{name}</h4>
                <div className="flex items-center space-x-1 mt-0.5 flex-wrap gap-y-0.5">
                    {roleBadge && (
                        <span className="text-[7px] font-black bg-orange-50 dark:bg-brand-orange/10 text-brand-orange px-1.5 py-0.5 rounded-md uppercase tracking-tighter">
                            {roleBadge}
                        </span>
                    )}
                    {person.family_branches?.name && (
                        <span className="text-[7px] font-black bg-gray-50 dark:bg-brand-darkBg text-gray-400 px-1.5 py-0.5 rounded-md uppercase tracking-tighter">
                            {person.family_branches.name}
                        </span>
                    )}
                </div>
                <div className="flex items-center space-x-1 mt-0.5">
                    <MapPin size={8} className="text-brand-orange/40" />
                    <p className="text-[8px] font-medium text-gray-400 dark:text-gray-500 truncate">{person.place_of_birth || person.current_location || 'Unknown'}</p>
                </div>
            </div>
        </div>
    );
});
TreeNode.displayName = 'TreeNode';

/* ─────────────────────────────────────────────
   MAIN COMPONENT
───────────────────────────────────────────── */
const FamilyTree = () => {
    const navigate = useNavigate();

    // Custom Modal state & helper functions
    const [modal, setModal] = useState({
        isOpen: false,
        title: '',
        message: '',
        type: 'info', // 'info' | 'confirm' | 'success' | 'error'
        onConfirm: null,
        confirmText: 'Continue',
        cancelText: 'Cancel'
    });

    const showAlert = (message, type = 'info', title = 'System Message') => {
        setModal({
            isOpen: true,
            title,
            message,
            type,
            confirmText: 'OK',
            onConfirm: () => setModal(prev => ({ ...prev, isOpen: false }))
        });
    };

    const showConfirm = (message, onConfirm, title = 'Are you sure?') => {
        setModal({
            isOpen: true,
            title,
            message,
            type: 'confirm',
            confirmText: 'Confirm',
            cancelText: 'Cancel',
            onConfirm: () => {
                setModal(prev => ({ ...prev, isOpen: false }));
                onConfirm();
            }
        });
    };

    // Data
    const [persons, setPersons] = useState([]);
    const [relationships, setRelationships] = useState([]);
    const [canManageClaimedPeople, setCanManageClaimedPeople] = useState(false);
    const [familyName, setFamilyName] = useState('');
    const [activeFamilySpaceId, setActiveFamilySpaceId] = useState('');
    const [addModal, setAddModal] = useState(null);
    const [treeStructure, setTreeStructure] = useState({ generations: [], childrenOf: {}, lineageChildrenOf: {}, parentsOf: {}, spouseOf: {}, personMap: new Map() });
    const [selectedMember, setSelectedMember] = useState(null);
    const [loading, setLoading] = useState(true);
    const [treeBgId, setTreeBgId] = useState(() => localStorage.getItem('kincore_tree_bg') || '');
    const [bgPickerOpen, setBgPickerOpen] = useState(false);
    const [memberSearchOpen, setMemberSearchOpen] = useState(false);
    const [memberSearchQuery, setMemberSearchQuery] = useState('');
    const [memberDirectoryQuery, setMemberDirectoryQuery] = useState(null);
    const [pendingFocusMemberId, setPendingFocusMemberId] = useState(null);
    const [appProfileMember, setAppProfileMember] = useState(null);
    const [focusMemberId, setFocusMemberId] = useState(null);
    const [focusParentLevels, setFocusParentLevels] = useState(0);
    const [focusDescendantLevels, setFocusDescendantLevels] = useState(0);
    const [selectedBranchId, setSelectedBranchId] = useState('all');
    const [branchPage, setBranchPage] = useState(0);
    const [branchCatalog, setBranchCatalog] = useState([]);

    // UI
    const [zoom, setZoom] = useState(1);
    const [position, setPosition] = useState({ x: 0, y: 0 });
    const [isDragging, setIsDragging] = useState(false);
    const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
    const [isDirty, setIsDirty] = useState(false);
    const [isSaved, setIsSaved] = useState(false);
    const [mergeSearch, setMergeSearch] = useState('');
    const [searchResults, setSearchResults] = useState([]);
    const [searching, setSearching] = useState(false);
    const [selectedMergeTarget, setSelectedMergeTarget] = useState(null);
    const [mergePreview, setMergePreview] = useState(null);
    const [loadingPreview, setLoadingPreview] = useState(false);
    const [submittingMerge, setSubmittingMerge] = useState(false);

    useEffect(() => {
        const delayDebounceFn = setTimeout(async () => {
            if (mergeSearch.trim().length >= 2) {
                setSearching(true);
                try {
                    const currentFamilySpaceId = localStorage.getItem('currentFamilySpaceId') || '';
                    const res = await fetch(`${API}/merge/search-families?query=${encodeURIComponent(mergeSearch)}&excludeId=${currentFamilySpaceId}`, {
                        headers: { Authorization: `Bearer ${token()}` }
                    });
                    if (res.ok) {
                        const data = await res.json();
                        setSearchResults(data || []);
                    }
                } catch (err) {
                    console.error('Error searching families:', err);
                } finally {
                    setSearching(false);
                }
            } else {
                setSearchResults([]);
            }
        }, 300);

        return () => clearTimeout(delayDebounceFn);
    }, [mergeSearch]);

    const handleSelectTarget = async (target) => {
        setSelectedMergeTarget(target);
        setLoadingPreview(true);
        setMergePreview(null);
        try {
            const currentFamilySpaceId = localStorage.getItem('currentFamilySpaceId') || '';
            const res = await fetch(`${API}/merge/preview?sourceId=${currentFamilySpaceId}&targetId=${target.id}`, {
                headers: { Authorization: `Bearer ${token()}` }
            });
            if (res.ok) {
                const data = await res.json();
                setMergePreview(data);
            }
        } catch (err) {
            console.error('Error fetching merge preview:', err);
        } finally {
            setLoadingPreview(false);
        }
    };

    const handleInitiateMerge = async () => {
        if (!selectedMergeTarget) return;
        setSubmittingMerge(true);
        try {
            const currentFamilySpaceId = localStorage.getItem('currentFamilySpaceId') || '';
            const res = await fetch(`${API}/merge/request`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token()}`
                },
                body: JSON.stringify({
                    sourceId: currentFamilySpaceId,
                    targetId: selectedMergeTarget.id
                })
            });

            if (res.ok) {
                showAlert('Merge request initiated successfully! The request has been sent to the target family owner for review.', 'success', 'Success');
                setSelectedMergeTarget(null);
                setMergePreview(null);
                setMergeSearch('');
            } else {
                const errData = await res.json();
                showAlert(errData.error || 'Failed to initiate merge request', 'error', 'Error');
            }
        } catch (err) {
            console.error('Error initiating merge:', err);
            showAlert('Error initiating merge request', 'error', 'Error');
        } finally {
            setSubmittingMerge(false);
        }
    };

    const [svgLines, setSvgLines] = useState([]);
    const visibleGenerationsRef = useRef([]);
    const treeViewStorageKey = getTreeViewStorageKey();
    const [treeViewMode, setTreeViewMode] = useState(() => {
        const savedMode = sessionStorage.getItem(treeViewStorageKey);
        return ['focus', 'branch', 'overview', 'full', 'lineage', 'birthdays'].includes(savedMode) ? savedMode : 'focus';
    }); // focus | branch | overview | full | lineage | birthdays
    const [treeToolbarPanel, setTreeToolbarPanel] = useState(null); // menu | filter
    const [treeMemberFilter, setTreeMemberFilter] = useState('all'); // all | living | deceased
    const [relationshipFilter, setRelationshipFilter] = useState('all');
    const currentUserId = useMemo(() => getLoggedInUserId(), []);

    useEffect(() => {
        sessionStorage.setItem(treeViewStorageKey, treeViewMode);
    }, [treeViewMode, treeViewStorageKey]);

    // Refs
    const nodeRefs = useRef({});
    const wrapperRef = useRef(null);
    const zoomRef = useRef(zoom);
    useEffect(() => { zoomRef.current = zoom; }, [zoom]);

    const fetchTreeData = useCallback(async ({ showLoading = true } = {}) => {
        if (showLoading) setLoading(true);
        try {
            const storedUser = JSON.parse(localStorage.getItem('user') || '{}');
            const urlParams = new URLSearchParams(window.location.search);
            const queryToken = urlParams.get('token');
            if (queryToken) localStorage.setItem('token', queryToken);

            const pathParts = window.location.pathname.split('/').filter(Boolean);
            const webviewIdx = pathParts.indexOf('webview');
            const webviewParamId = webviewIdx >= 0 ? pathParts[webviewIdx + 1] : null;
            const rawFamilyId = webviewParamId
                || urlParams.get('family_space_id')
                || urlParams.get('familyId')
                || localStorage.getItem('currentFamilySpaceId')
                || localStorage.getItem('selected_family_id')
                || storedUser?.family_id
                || storedUser?.family_space_id
                || '';
            const familyId = (!rawFamilyId || rawFamilyId === 'auto') ? '' : rawFamilyId;

            if (familyId) {
                setActiveFamilySpaceId(familyId);
                localStorage.setItem('currentFamilySpaceId', familyId);
                localStorage.setItem('selected_family_id', familyId);
            }

            const url = familyId
                ? `${API}/clantree/data?family_space_id=${familyId}`
                : `${API}/clantree/data`;

            const res = await fetch(url, {
                headers: { Authorization: `Bearer ${token()}` }
            });

            const ct = res.headers.get('content-type') || '';
            if (!res.ok || !ct.includes('application/json')) {
                console.warn('[FamilyTree] Non-JSON or error response.');
                return;
            }

            const data = await res.json();
            const p = data.persons || [];
            const r = data.relationships || [];
            setPersons(p);
            setRelationships(r);
            setCanManageClaimedPeople(data.can_manage_claimed_people === true);
            if (data.family_name) setFamilyName(String(data.family_name));
            if (p.length > 0) {
                setSelectedMember((prev) => prev || mapToMember(p[0]));
            }
        } catch (err) {
            console.error('Failed to fetch tree:', err);
        } finally {
            if (showLoading) setLoading(false);
        }
    }, []);

    const changeParentRelationship = async (relation, changes) => {
        const familySpaceId = activeFamilySpaceId || getTreeWebviewContext().spaceId || '';
        const res = await fetch(`${API}/clantree/relationship/${encodeURIComponent(relation.id)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` },
            body: JSON.stringify({ family_space_id: familySpaceId, relationship_source: relation.relationship_source || 'person_relations', ...changes }),
        });
        const result = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(result.error || 'Could not update relationship.');
        if (result.request_pending) {
            showAlert(result.message || 'Relationship update sent for approval.', 'success', 'Request sent');
            return;
        }
        await fetchTreeData();
    };

    const removeParentRelationship = async (relation) => {
        if (!window.confirm('Remove this relationship link? Both people and their profile data will remain in the family.')) return;
        const familySpaceId = activeFamilySpaceId || getTreeWebviewContext().spaceId || '';
        const res = await fetch(`${API}/clantree/relationship/${encodeURIComponent(relation.id)}`, {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` },
            body: JSON.stringify({ family_space_id: familySpaceId, relationship_source: relation.relationship_source || 'person_relations' }),
        });
        const result = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(result.error || 'Could not remove relationship.');
        if (result.request_pending) {
            showAlert(result.message || 'Relationship removal sent for approval.', 'success', 'Request sent');
            return;
        }
        await fetchTreeData();
    };

    useEffect(() => {
        fetchTreeData();

        const handleStorageChange = () => fetchTreeData();
        window.addEventListener('familySpaceChanged', handleStorageChange);
        return () => window.removeEventListener('familySpaceChanged', handleStorageChange);
    }, []);

    useEffect(() => {
        const loadBranches = async () => {
            const storedUser = JSON.parse(localStorage.getItem('user') || '{}');
            const familyId = activeFamilySpaceId || storedUser?.family_id || storedUser?.family_space_id || '';
            if (!familyId) return;
            try {
                const response = await fetch(`${API}/branches/${encodeURIComponent(familyId)}`, {
                    headers: { Authorization: `Bearer ${token()}` },
                });
                if (!response.ok) return;
                const data = await response.json();
                setBranchCatalog(Array.isArray(data) ? data : Array.isArray(data.branches) ? data.branches : []);
            } catch (error) {
                console.warn('[FamilyTree] Could not load branch catalog:', error);
            }
        };
        loadBranches();
    }, [activeFamilySpaceId]);

    /* ── Build hierarchy when data changes ── */
    useEffect(() => {
        if (persons.length > 0) {
            setTreeStructure(buildTree(persons, relationships));
        }
    }, [persons, relationships]);

    /* ── Compute SVG connector lines after render ── */
    const computeLines = useCallback(() => {
        if (treeViewMode === 'birthdays' || treeViewMode === 'overview') {
            setSvgLines([]);
            return;
        }
        if (!wrapperRef.current || treeStructure.generations.length === 0) return;
        const wrapper = wrapperRef.current;
        const wRect = wrapper.getBoundingClientRect();
        const z = zoomRef.current; // zoom scaling factor
        const lines = [];
        const processedParents = new Set();
        const renderedGenerations = visibleGenerationsRef.current;
        const visibleIds = new Set(renderedGenerations.flatMap((row) => row.map((node) => node.id)));

        // Draw connectors only for nodes rendered in the active view. In Direct
        // Lineage, nodeRefs can still contain elements from the previous full
        // tree render; using the full generations here creates lines to hidden
        // ancestors (for example a step-parent outside the selected lineage).
        renderedGenerations.forEach(gen => {
            gen.forEach(person => {
                if (processedParents.has(person.id)) return;

                const spouseIds = treeStructure.spouseOf[person.id] || [];
                const spouseId = spouseIds.find((sid) => gen.some((p) => p.id === sid));
                if (spouseId) processedParents.add(spouseId);
                processedParents.add(person.id);

                const childIdSet = new Set(
                    (treeStructure.childrenOf[person.id] || []).filter((id) => visibleIds.has(id))
                );
                if (spouseId) {
                    (treeStructure.childrenOf[spouseId] || []).forEach((id) => {
                        if (visibleIds.has(id)) childIdSet.add(id);
                    });
                }
                const childIds = [...childIdSet];
                if (!childIds.length) return;

                const parentEl = nodeRefs.current[person.id];
                if (!parentEl) return;

                const pRect = parentEl.getBoundingClientRect();
                let parentCX;
                let parentAttachY;

                if (spouseId && nodeRefs.current[spouseId]) {
                    // Drop from couple heart (center gap — labels sit under each avatar)
                    const sRect = nodeRefs.current[spouseId].getBoundingClientRect();
                    const aCX = (pRect.left + pRect.right) / 2;
                    const bCX = (sRect.left + sRect.right) / 2;
                    parentCX = ((aCX + bCX) / 2 - wRect.left) / z;
                    parentAttachY = (Math.min(pRect.top, sRect.top) + 34 - wRect.top) / z;
                } else {
                    parentCX = ((pRect.left + pRect.right) / 2 - wRect.left) / z;
                    // Start below name + age so the stem never crosses labels
                    parentAttachY = (pRect.bottom - wRect.top) / z;
                }

                const parentIds = [person.id, spouseId].filter(Boolean);
                const childCenters = childIds.map(cid => {
                    const el = nodeRefs.current[cid];
                    if (!el) return null;
                    const r = el.getBoundingClientRect();
                    const allowedLinks = parentIds.filter((pid) => {
                        const kind = treeStructure.parentLinkKinds?.[`${pid}:${cid}`] || 'biological';
                        if (relationshipFilter === 'step-foster') return ['step-parent', 'foster'].includes(kind);
                        if (relationshipFilter === 'guardian') return ['guardian', 'godparent'].includes(kind);
                        return relationshipFilter === 'all' || kind === relationshipFilter;
                    });
                    if (!allowedLinks.length) return null;
                    const labels = allowedLinks.map((pid) => treeStructure.parentLinkLabels?.[`${pid}:${cid}`]).filter(Boolean);
                    return {
                        cx: ((r.left + r.right) / 2 - wRect.left) / z,
                        top: (r.top - wRect.top) / z,
                        label: labels.join(' · '),
                        kind: allowedLinks.map((pid) => treeStructure.parentLinkKinds?.[`${pid}:${cid}`]).find(Boolean) || 'biological',
                    };
                }).filter(Boolean);

                if (!childCenters.length) return;

                // A parent can have children in different generation rows (for
                // example, step-parent links). Give each rendered row its own
                // bridge so a connector never crosses past a child to another row.
                const childRows = new Map();
                childCenters.forEach((child) => {
                    const rowKey = Math.round(child.top);
                    if (!childRows.has(rowKey)) childRows.set(rowKey, []);
                    childRows.get(rowKey).push(child);
                });

                childRows.forEach((rowChildren) => {
                    const rowTop = Math.min(...rowChildren.map((child) => child.top));
                    const midY = parentAttachY + (rowTop - parentAttachY) / 2;
                    lines.push({ x1: parentCX, y1: parentAttachY, x2: parentCX, y2: midY });

                    const allX = [parentCX, ...rowChildren.map((child) => child.cx)];
                    const minX = Math.min(...allX);
                    const maxX = Math.max(...allX);
                    if (minX !== maxX) lines.push({ x1: minX, y1: midY, x2: maxX, y2: midY });

                    rowChildren.forEach((child) => {
                        const dash = child.kind === 'adoptive' ? '8 5' : ['step-parent', 'foster'].includes(child.kind) ? '5 4' : ['guardian', 'godparent'].includes(child.kind) ? '2 5' : null;
                        lines.push({ x1: child.cx, y1: midY, x2: child.cx, y2: child.top, label: child.label, dash });
                    });
                });
            });
        });
        setSvgLines(lines);
    }, [treeStructure, relationshipFilter, treeViewMode]);

    /* ── App view flag ── */
    const isAppView = new URLSearchParams(window.location.search).get('view') === 'app' || window.location.pathname.includes('/webview/');
    const { theme } = useTheme();
    const selectedTreeBg = TREE_BACKGROUNDS.find((bg) => bg.id === treeBgId);
    const canvasColor = selectedTreeBg?.color || (theme === 'dark' ? '#12141C' : (isAppView ? '#F7F5F2' : '#F9FAFB'));
    const connectorColors = getTreeContrastColors(canvasColor);

    const chooseTreeBackground = (id) => {
        setTreeBgId(id);
        localStorage.setItem('kincore_tree_bg', id);
        setBgPickerOpen(false);
    };

    const totalMembers = new Set(persons.map((person) => String(person.id))).size;
    const totalGenerations = treeStructure.generations.length;
    const branchGroups = useMemo(() => {
        const groups = new Map();
        persons.forEach((person) => {
            const rawId = person.branch_id?.id || person.branch_id || person.branchId?.id || person.branchId || person.family_branches?.id || person.branch?.id;
            const id = rawId ? String(rawId) : 'unassigned';
            const name = person.family_branches?.name || person.branch?.name || person.branch_name || (id === 'unassigned' ? treeText('tree.unassignedBranch') : `Branch ${id.slice(0, 8)}`);
            if (!groups.has(id)) groups.set(id, { id, name, members: [] });
            groups.get(id).members.push(person);
        });
        branchCatalog.forEach((branch) => {
            const id = String(branch.id ?? branch.branch_id ?? '');
            if (!id) return;
            if (!groups.has(id)) groups.set(id, { id, name: branch.name || branch.branch_name || `Branch ${id.slice(0, 8)}`, members: [] });
            else groups.get(id).name = branch.name || branch.branch_name || groups.get(id).name;
        });
        return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
    }, [persons, branchCatalog]);
    const activeBranch = branchGroups.find((branch) => branch.id === selectedBranchId);

    useEffect(() => {
        if (!persons.length) return;
        const current = persons.find((person) => isYou(person, currentUserId)) || persons.find((person) => String(person.id) === String(currentUserId)) || persons[0];
        setFocusMemberId((existing) => persons.some((person) => String(person.id) === String(existing)) ? existing : current?.id || null);
        setSelectedBranchId((existing) => existing === 'all' || branchGroups.some((branch) => branch.id === existing) ? existing : 'all');
    }, [persons, currentUserId, branchGroups]);

    useEffect(() => setBranchPage(0), [selectedBranchId, treeMemberFilter, persons]);

    const upcomingBirthdays = useMemo(
        () => treeMemberFilter === 'deceased' ? [] : getUpcomingBirthdays(persons),
        [persons, treeMemberFilter]
    );

    const visibleGenerations = useMemo(() => {
        const gens = treeStructure.generations || [];
        let viewGenerations = gens;
        if (treeViewMode === 'focus') {
            const anchorId = focusMemberId || persons.find((person) => isYou(person, currentUserId))?.id || persons[0]?.id;
            const keep = new Set(anchorId ? [anchorId] : []);
            const expand = (levels, relationMap) => {
                let frontier = new Set(anchorId ? [anchorId] : []);
                for (let level = 0; level < levels; level += 1) {
                    const next = new Set();
                    frontier.forEach((id) => (relationMap[id] || []).forEach((relatedId) => {
                        if (!keep.has(relatedId)) next.add(relatedId);
                    }));
                    next.forEach((id) => keep.add(id));
                    frontier = next;
                    if (!frontier.size) break;
                }
            };
            if (anchorId) {
                expand(focusParentLevels, treeStructure.parentsOf);
                expand(focusDescendantLevels, treeStructure.lineageChildrenOf);
                [...keep].forEach((id) => (treeStructure.spouseOf[id] || []).forEach((spouseId) => keep.add(spouseId)));
            }
            viewGenerations = gens.map((gen) => gen.filter((person) => keep.has(person.id))).filter((gen) => gen.length > 0);
        }
        if (treeViewMode === 'lineage' && currentUserId) {
            const youPerson = persons.find((p) => isYou(p, currentUserId)) || selectedMember;
            if (youPerson?.id) {
                const keep = new Set([youPerson.id]);
                const walkUp = (id) => {
                    (treeStructure.parentsOf[id] || []).forEach((pid) => {
                        if (!keep.has(pid)) {
                            keep.add(pid);
                            walkUp(pid);
                        }
                    });
                };
                const walkDown = (id) => {
                    (treeStructure.lineageChildrenOf[id] || []).forEach((cid) => {
                        if (!keep.has(cid)) {
                            keep.add(cid);
                            walkDown(cid);
                        }
                    });
                };
                walkUp(youPerson.id);
                walkDown(youPerson.id);
                keep.forEach((id) => {
                    (treeStructure.spouseOf[id] || []).forEach((sid) => keep.add(sid));
                });
                viewGenerations = gens
                    .map((gen) => gen.filter((p) => keep.has(p.id)))
                    .filter((gen) => gen.length > 0);
            }
        }
        if (treeViewMode === 'branch' && selectedBranchId !== 'all') {
            const branchIds = new Set((activeBranch?.members || []).map((person) => person.id));
            viewGenerations = viewGenerations.map((gen) => gen.filter((person) => branchIds.has(person.id))).filter((gen) => gen.length > 0);
        }
        if (isAppView && treeMemberFilter !== 'all') {
            viewGenerations = viewGenerations
            .map((gen) => gen.filter((p) => {
                const deceased = getStatus(p).isDeceased;
                return treeMemberFilter === 'deceased' ? deceased : !deceased;
            }))
            .filter((gen) => gen.length > 0);
        }
        if (treeViewMode === 'branch') {
            const pageSize = 4;
            return viewGenerations.slice(branchPage * pageSize, (branchPage + 1) * pageSize);
        }
        return viewGenerations;
    }, [treeStructure, treeViewMode, currentUserId, persons, selectedMember, isAppView, treeMemberFilter, focusMemberId, focusParentLevels, focusDescendantLevels, selectedBranchId, activeBranch, branchPage]);
    visibleGenerationsRef.current = visibleGenerations;

    useEffect(() => {
        const id = setTimeout(computeLines, 200);
        return () => clearTimeout(id);
    }, [computeLines, zoom, position, treeViewMode, visibleGenerations, relationshipFilter]);

    useEffect(() => {
        if (!pendingFocusMemberId) return;
        const frame = requestAnimationFrame(() => {
            const node = nodeRefs.current[pendingFocusMemberId];
            const canvas = wrapperRef.current?.parentElement;
            if (node?.isConnected && canvas) {
                const nodeRect = node.getBoundingClientRect();
                const canvasRect = canvas.getBoundingClientRect();
                const scale = zoomRef.current;
                setPosition((current) => ({
                    x: current.x + (canvasRect.left + canvasRect.width / 2 - nodeRect.left - nodeRect.width / 2) / scale,
                    y: current.y + (canvasRect.top + canvasRect.height / 2 - nodeRect.top - nodeRect.height / 2) / scale,
                }));
            }
            setPendingFocusMemberId(null);
        });
        return () => cancelAnimationFrame(frame);
    }, [pendingFocusMemberId, visibleGenerations]);


    /* ── Pan / Zoom ── */
    const handleZoom = (delta) => setZoom(prev => Math.min(Math.max(prev + delta, 0.3), 2.5));
    const resetView = () => { setZoom(1); setPosition({ x: 0, y: 0 }); };
    const handleMouseDown = (e) => { setIsDragging(true); setDragStart({ x: e.clientX - position.x, y: e.clientY - position.y }); };
    const handleMouseMove = (e) => { if (!isDragging) return; setPosition({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y }); };
    const handleMouseUp = () => setIsDragging(false);
    // e.preventDefault() stops browser-level Ctrl+scroll zoom from scaling the whole page
    const handleWheel = (e) => { e.preventDefault(); handleZoom(e.deltaY > 0 ? -0.1 : 0.1); };

    /* ── Add spouse / parent / member (popup) ── */
    const openAddModal = (person, addType = null) => {
        if (!person?.id) return;
        setSelectedMember(mapToMember(person));
        setAddModal({
            person,
            secondParent: null,
            step: addType ? 'form' : 'menu',
            addType: addType || null,
        });
    };

    const openAddChildModal = (person, secondParent = null) => {
        if (!person?.id) return;
        setSelectedMember(mapToMember(person));
        setAddModal({ person, secondParent, step: 'form', addType: 'child' });
    };

    const handleAddClick = (person) => openAddModal(person);

    const handleAddSuccess = (message, savedPerson = null, addedRelationships = []) => {
        if (savedPerson?.id) {
            const personRecord = { ...savedPerson };
            delete personRecord.parent_ids;
            delete personRecord.relationship_kind;
            delete personRecord.relationship_added;
            delete personRecord.invite_email_sent;
            setPersons((previous) => {
                const existing = previous.find((person) => person.id === personRecord.id);
                return existing
                    ? previous.map((person) => person.id === personRecord.id ? { ...person, ...personRecord } : person)
                    : [...previous, personRecord];
            });
            setRelationships((previous) => addedRelationships.reduce((next, incoming) => {
                const incomingType = String(incoming.relationship_type || incoming.relation_type || '').toLowerCase();
                const incomingKind = incoming.relationship_kind || (incomingType.startsWith('parent:') ? incomingType.split(':')[1] : 'biological');
                const alreadyLinked = next.some((candidate) => {
                    const candidateType = String(candidate.relationship_type || candidate.relation_type || '').toLowerCase();
                    const candidateKind = candidate.relationship_kind || (candidateType.startsWith('parent:') ? candidateType.split(':')[1] : 'biological');
                    const sameEndpoints = String(candidate.person_id || candidate.person_id_1) === String(incoming.person_id || incoming.person_id_1)
                        && String(candidate.related_person_id || candidate.person_id_2) === String(incoming.related_person_id || incoming.person_id_2);
                    return sameEndpoints && candidateKind === incomingKind && candidateType === incomingType;
                });
                if (!alreadyLinked) next.push(incoming);
                return next;
            }, [...previous]));
        }
        setAddModal(null);
        showAlert(message || 'Saved successfully.', 'success', 'Success');
        // Keep the just-saved node visible while refreshing server truth quietly.
        if (savedPerson?.id) fetchTreeData({ showLoading: false });
    };

    /* ── Actions (sidebar / legacy) ── */
    const handleAction = (action, personOverride = null) => {
        const target = personOverride || selectedMember;
        if (!target?.id) return;

        const typeMap = {
            'Add Spouse': 'spouse',
            'Add Parent': 'parent',
            'Add Child': 'child',
            'Add Member': 'member',
        };
        if (typeMap[action]) {
            openAddModal(target, typeMap[action]);
        }
    };

    const handleNodeClick = (person) => {
        const mapped = mapToMember(person);
        setSelectedMember(mapped);
        if (treeViewMode === 'focus') {
            setFocusMemberId(person.id);
            setFocusParentLevels(0);
            setFocusDescendantLevels(0);
        }
        if (isAppView) {
            setAppProfileMember(mapped);
        }
    };

    const openMemberFromSearch = (person) => {
        const existingPerson = persons.find((entry) => entry.id === person.id);
        const mapped = mapToMember(existingPerson || { ...person, directory_summary: true });
        setSelectedMember(mapped);
        setAppProfileMember(mapped);
        setMemberSearchOpen(false);
        setTreeViewMode('focus');
        setFocusMemberId(person.id);
        setFocusParentLevels(0);
        setFocusDescendantLevels(0);
        setTreeMemberFilter('all');
        setPendingFocusMemberId(person.id);
    };

    const memberSearchResults = useMemo(() => {
        const q = memberSearchQuery.trim().toLowerCase();
        // The member menu stays empty until the user types. Opening search
        // must not drop the whole family list over the tree.
        if (!q) return [];
        return persons.filter((p) => {
            const name = getPersonName(p).toLowerCase();
            const first = String(p.first_name || '').toLowerCase();
            const last = String(p.last_name || '').toLowerCase();
            return name.includes(q) || first.includes(q) || last.includes(q);
        }).slice(0, 20);
    }, [persons, memberSearchQuery]);

    const previewAppMemberRemoval = async (member) => {
        const personId = member?.id;
        const familySpaceId = activeFamilySpaceId || getTreeWebviewContext().spaceId || '';
        if (!personId || !familySpaceId) throw new Error('Could not preview this removal');
        if (member?.is_virtual || (member?.is_synthesized && !canManageClaimedPeople)) {
            throw new Error('You do not have permission to remove this profile from the tree.');
        }
        const res = await fetch(`${API}/clantree/person/${encodeURIComponent(personId)}/removal-preview?family_space_id=${encodeURIComponent(familySpaceId)}`, {
            headers: { Authorization: `Bearer ${token()}` },
            cache: 'no-store',
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Could not preview this removal');
        return data;
    };

    const removeAppMember = async (member, preview) => {
        const personId = member?.id;
        const familySpaceId = activeFamilySpaceId || getTreeWebviewContext().spaceId || '';
        if (!personId || !familySpaceId) throw new Error('Could not remove this person');
        if (!preview?.confirmed_person_ids?.length) throw new Error('Review the removal list before continuing.');
        if (member?.is_virtual || (member?.is_synthesized && !canManageClaimedPeople)) {
            throw new Error('You do not have permission to remove this profile from the tree.');
        }
        const res = await fetch(`${API}/clantree/person/${encodeURIComponent(personId)}?family_space_id=${encodeURIComponent(familySpaceId)}`, {
            method: 'DELETE',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token()}`,
            },
            body: JSON.stringify({ family_space_id: familySpaceId, confirmed_person_ids: preview.confirmed_person_ids }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 202) {
            setAppProfileMember(null);
            showAlert(data.message || 'Removal sent for approval.', 'success', 'Submitted');
            return;
        }
        if (!res.ok) {
            const error = new Error(data.error || data.message || 'Could not remove this person');
            if (data.removal_preview) error.removalPreview = data.removal_preview;
            throw error;
        }
        const extraIds = Array.isArray(data.removed_disconnected_ids) ? data.removed_disconnected_ids : [];
        const gone = new Set([personId, ...extraIds].map(String));
        setPersons((prev) => prev.filter((p) => !gone.has(String(p.id))));
        setAppProfileMember(null);
        setSelectedMember(null);
        const extra = extraIds.length;
        showAlert(
            extra
                ? `Person removed. ${extra} disconnected relative${extra === 1 ? '' : 's'} also removed.`
                : (data.message || 'Person removed from the tree.'),
            'success',
            'Removed'
        );
        fetchTreeData();
    };

    const saveAppProfile = async (fields) => {
        const personId = appProfileMember?.id;
        if (!personId) throw new Error('This person could not be saved');
        const parts = String(fields.name || '').trim().split(/\s+/).filter(Boolean);
        const res = await fetch(`${API}/clantree/person/${personId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` },
            body: JSON.stringify({
                full_name: fields.name.trim(),
                first_name: parts[0] || '',
                last_name: parts.slice(1).join(' '),
                gender: fields.gender || null,
                date_of_birth: fields.dob || null,
                place_of_birth: fields.pob || null,
                occupation: fields.occupation || null,
                bio_notes: fields.notes || null,
            }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || data.message || 'Could not save this profile');
        const next = { ...(persons.find((p) => p.id === personId) || {}), ...data };
        setPersons((prev) => prev.map((p) => (p.id === personId ? next : p)));
        setAppProfileMember(mapToMember(next));
        setSelectedMember(mapToMember(next));
    };

    const handleSave = async () => {
        if (!selectedMember?.id) return;
        try {
            const res = await fetch(`${API}/clantree/person/${selectedMember.id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` },
                body: JSON.stringify({ full_name: selectedMember.name, place_of_birth: selectedMember.pob, bio_notes: selectedMember.notes })
            });
            if (res.ok) { setIsSaved(true); setIsDirty(false); setTimeout(() => setIsSaved(false), 2000); }
        } catch (err) { console.error('Save failed:', err); }
    };

    /* ── Find relations for sidebar ── */
    const getRelations = (personId) => {
        const parents = (treeStructure.parentsOf?.[personId] || [])
            .map(id => treeStructure.personMap?.get(id)).filter(Boolean);
        const children = (treeStructure.childrenOf?.[personId] || [])
            .map(id => treeStructure.personMap?.get(id)).filter(Boolean);
        const spouses = (treeStructure.spouseOf?.[personId] || [])
            .map(id => treeStructure.personMap?.get(id)).filter(Boolean);
        return { parents, children, spouses };
    };

    const genIndex = selectedMember?.id
        ? treeStructure.generations.findIndex(gen => gen.some(p => p.id === selectedMember.id))
        : -1;
    const branchMemberIds = new Set((selectedBranchId === 'all' ? persons : activeBranch?.members || []).map((person) => person.id));
    const branchGenerationCount = treeStructure.generations.filter((generation) => generation.some((person) => {
        if (!branchMemberIds.has(person.id)) return false;
        if (!isAppView || treeMemberFilter === 'all') return true;
        const deceased = getStatus(person).isDeceased;
        return treeMemberFilter === 'deceased' ? deceased : !deceased;
    })).length;
    const branchPageCount = Math.max(1, Math.ceil(branchGenerationCount / 4));

    /* ── Loading ── */
    if (loading) {
        if (isAppView && treeViewMode === 'overview') {
            return (
                <div className="h-screen w-screen bg-[#F7F5F2] dark:bg-brand-darkBg p-5 pt-12 space-y-4" aria-label={treeText('tree.globalOverview')}>
                    <div className="h-8 w-2/3 rounded-xl bg-gray-200 dark:bg-brand-darkBorder animate-pulse" />
                    <div className="grid grid-cols-2 gap-3"><div className="h-24 rounded-2xl bg-gray-200 dark:bg-brand-darkBorder animate-pulse" /><div className="h-24 rounded-2xl bg-gray-200 dark:bg-brand-darkBorder animate-pulse" /></div>
                    {[0, 1, 2].map((item) => <div key={item} className="h-20 rounded-2xl bg-gray-200 dark:bg-brand-darkBorder animate-pulse" />)}
                </div>
            );
        }
        return (
            <div className={`flex items-center justify-center ${isAppView ? 'h-screen w-screen m-0' : 'h-full'} bg-white dark:bg-brand-darkBg`}>
                <div className="flex flex-col items-center space-y-4">
                    <div className="w-12 h-12 border-4 border-brand-orange border-t-transparent rounded-full animate-spin" />
                    <span className="text-sm font-black text-gray-500 uppercase tracking-widest">Constructing Lineage...</span>
                </div>
            </div>
        );
    }

    /* ── Render ── */
    return (
        <div
            className={`flex ${isAppView ? 'h-screen w-screen m-0' : 'h-full -m-8'} relative overflow-hidden transition-colors`}
            style={{ backgroundColor: canvasColor }}
        >

            {/* ── TREE AREA ── */}
            {/* Padding-right reserves space for the fixed right sidebar */}
            <div className={`flex-1 overflow-hidden relative bg-none shadow-none border-none ${!isAppView && selectedMember ? 'pr-[360px]' : ''} ${isAppView ? 'p-0 h-full w-full' : 'p-8'}`}>

                {/* Title — fixed so it never moves with zoom/pan */}
                {!isAppView && (
                    <div className="fixed top-4 left-44 z-30 text-left">
                        <h1 className="text-3xl font-black text-gray-900 dark:text-brand-darkText leading-none">Family Tree</h1>
                    </div>
                )}

                {/* App chrome: header + tabs (mockup) */}
                {isAppView && (
                    <div
                        className="fixed top-0 left-0 right-0 z-30 px-3 pt-3 pb-2 pointer-events-none"
                        style={{ background: `linear-gradient(to bottom, ${canvasColor}, ${canvasColor}f5, transparent)` }}
                    >
                        <div className="pointer-events-auto w-full max-w-lg min-w-0 mx-auto space-y-3">
                            <AppTreeHeader
                                familyName={familyName || 'Family Tree'}
                                generations={totalGenerations}
                                members={totalMembers}
                                searchActive={memberSearchOpen}
                                onMenuClick={() => setTreeToolbarPanel((panel) => panel === 'menu' ? null : 'menu')}
                                onSearchClick={() => {
                                    setTreeToolbarPanel(null);
                                    setMemberSearchOpen((open) => {
                                        if (open) setMemberSearchQuery('');
                                        return !open;
                                    });
                                }}
                            />
                            <AppTreeMemberSearch
                                open={memberSearchOpen}
                                query={memberSearchQuery}
                                onQueryChange={setMemberSearchQuery}
                                results={memberSearchResults}
                                onClose={() => {
                                    setMemberSearchOpen(false);
                                    setMemberSearchQuery('');
                                }}
                                onSelect={(person) => {
                                    openMemberFromSearch(person);
                                }}
                                onViewAll={() => {
                                    setMemberDirectoryQuery(memberSearchQuery);
                                    setMemberSearchOpen(false);
                                    setTreeToolbarPanel(null);
                                }}
                            />
                            <AppTreeTabs
                                value={treeViewMode}
                                filterActive={treeMemberFilter !== 'all'}
                                onChange={(mode) => {
                                    setTreeViewMode(mode);
                                    setTreeToolbarPanel(null);
                                }}
                                onFilterClick={() => setTreeToolbarPanel((panel) => panel === 'filter' ? null : 'filter')}
                            />
                            {treeViewMode === 'focus' && (
                                <div className="flex gap-2 overflow-x-auto pb-1">
                                    <button type="button" onClick={() => setFocusParentLevels((level) => Math.max(0, level - 1))} disabled={focusParentLevels === 0} className="shrink-0 rounded-full bg-white/95 dark:bg-brand-darkCard px-3 py-2 text-xs font-semibold text-[#6F6A78] disabled:opacity-40 border border-[#E6E1DB] dark:border-brand-darkBorder">
                                        − {treeText('tree.collapseParents')}
                                    </button>
                                    <button type="button" onClick={() => setFocusParentLevels((level) => Math.min(12, level + 1))} className="shrink-0 rounded-full bg-white/95 dark:bg-brand-darkCard px-3 py-2 text-xs font-semibold text-[#FF6A2B] border border-[#E6E1DB] dark:border-brand-darkBorder">
                                        + {treeText('tree.expandParents')}
                                    </button>
                                    <button type="button" onClick={() => setFocusDescendantLevels((level) => Math.max(0, level - 1))} disabled={focusDescendantLevels === 0} className="shrink-0 rounded-full bg-white/95 dark:bg-brand-darkCard px-3 py-2 text-xs font-semibold text-[#6F6A78] disabled:opacity-40 border border-[#E6E1DB] dark:border-brand-darkBorder">
                                        − {treeText('tree.collapseDescendants')}
                                    </button>
                                    <button type="button" onClick={() => setFocusDescendantLevels((level) => Math.min(12, level + 1))} className="shrink-0 rounded-full bg-white/95 dark:bg-brand-darkCard px-3 py-2 text-xs font-semibold text-[#FF6A2B] border border-[#E6E1DB] dark:border-brand-darkBorder">
                                        + {treeText('tree.expandDescendants')}
                                    </button>
                                </div>
                            )}
                            {treeViewMode === 'branch' && (
                                <div className="flex items-center gap-2 rounded-2xl bg-white/95 dark:bg-brand-darkCard p-2 border border-[#E6E1DB] dark:border-brand-darkBorder">
                                    <label htmlFor="tree-branch-select" className="sr-only">{treeText('tree.branch')}</label>
                                    <select id="tree-branch-select" value={selectedBranchId} onChange={(event) => setSelectedBranchId(event.target.value)} className="min-w-0 flex-1 bg-transparent px-2 py-1 text-sm font-semibold text-[#1F1D2B] dark:text-brand-darkText">
                                        <option value="all">{treeText('tree.allBranches')}</option>
                                        {branchGroups.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                                    </select>
                                    {branchPageCount > 1 && <>
                                        <button type="button" onClick={() => setBranchPage((page) => Math.max(0, page - 1))} disabled={branchPage === 0} className="px-2 py-1 text-sm font-bold disabled:opacity-40" aria-label={treeText('tree.previousPage')}>‹</button>
                                        <span className="whitespace-nowrap text-[11px] text-[#6F6A78]">{treeText('tree.pageOf', { page: branchPage + 1, pages: branchPageCount })}</span>
                                        <button type="button" onClick={() => setBranchPage((page) => Math.min(branchPageCount - 1, page + 1))} disabled={branchPage >= branchPageCount - 1} className="px-2 py-1 text-sm font-bold disabled:opacity-40" aria-label={treeText('tree.nextPage')}>›</button>
                                    </>}
                                </div>
                            )}
                            {treeToolbarPanel && (
                                <div className="rounded-2xl border border-[#E6E1DB] dark:border-brand-darkBorder bg-white dark:bg-brand-darkCard p-3 shadow-xl" role="region" aria-label={treeToolbarPanel === 'menu' ? treeText('tree.menu') : treeText('tree.filters')}>
                                    <div className="flex items-center justify-between mb-2">
                                        <span className="text-sm font-bold text-[#1F1D2B] dark:text-brand-darkText">
                                            {treeToolbarPanel === 'menu' ? treeText('tree.menu') : treeText('tree.filters')}
                                        </span>
                                        <button type="button" onClick={() => setTreeToolbarPanel(null)} aria-label={treeText('tree.close')} className="p-1 text-[#6F6A78] dark:text-brand-darkMuted">
                                            <X size={18} />
                                        </button>
                                    </div>
                                    {treeToolbarPanel === 'menu' ? (
                                        <div className="grid grid-cols-2 gap-2">
                                            {[
                                                ['focus', treeText('tree.focusTree')],
                                                ['branch', treeText('tree.branchSubtree')],
                                                ['overview', treeText('tree.globalOverview')],
                                                ['full', treeText('tree.fullView')],
                                                ['lineage', treeText('tree.directLineage')],
                                                ['birthdays', treeText('tree.birthdays')],
                                            ].map(([mode, label]) => (
                                                <button key={mode} type="button" onClick={() => { setTreeViewMode(mode); setTreeToolbarPanel(null); }} className={`rounded-xl px-3 py-2 text-left text-sm ${treeViewMode === mode ? 'bg-[#FFF1EA] text-[#FF6A2B] font-bold' : 'text-[#2A2734] dark:text-brand-darkText'}`}>
                                                    {label}
                                                </button>
                                            ))}
                                            <button type="button" onClick={() => { setTreeToolbarPanel(null); setMemberSearchOpen(true); }} className="rounded-xl px-3 py-2 text-left text-sm text-[#2A2734] dark:text-brand-darkText">
                                                {treeText('tree.searchMembers')}
                                            </button>
                                            <button type="button" onClick={() => { setMemberDirectoryQuery(''); setMemberSearchOpen(false); setTreeToolbarPanel(null); }} className="rounded-xl px-3 py-2 text-left text-sm text-[#2A2734] dark:text-brand-darkText">
                                                {treeText('tree.viewFullList')}
                                            </button>
                                            <button type="button" onClick={() => { resetView(); setTreeToolbarPanel(null); }} className="rounded-xl px-3 py-2 text-left text-sm text-[#2A2734] dark:text-brand-darkText">
                                                {treeText('tree.centerTree')}
                                            </button>
                                        </div>
                                    ) : (
                                        <div className="flex flex-wrap gap-2">
                                            {[
                                                ['all', treeText('tree.allMembers')],
                                                ['living', treeText('tree.living')],
                                                ['deceased', treeText('tree.deceased')],
                                            ].map(([filter, label]) => (
                                                <button key={filter} type="button" onClick={() => { setTreeMemberFilter(filter); setTreeToolbarPanel(null); }} aria-pressed={treeMemberFilter === filter} className={`rounded-full border px-3 py-2 text-sm ${treeMemberFilter === filter ? 'border-[#FF6A2B] bg-[#FFF1EA] text-[#FF6A2B] font-bold' : 'border-[#E6E1DB] dark:border-brand-darkBorder text-[#2A2734] dark:text-brand-darkText'}`}>
                                                    {label}
                                                </button>
                                            ))}
                                            <div className="basis-full border-t border-[#E6E1DB] dark:border-brand-darkBorder my-1" />
                                            <label className="basis-full text-xs font-bold text-[#6F6A78] dark:text-brand-darkMuted">Relationship links</label>
                                            {[
                                                ['all', 'All relationships'],
                                                ['biological', 'Biological'],
                                                ['adoptive', 'Adoptive'],
                                                ['step-foster', 'Step / Foster'],
                                                ['guardian', 'Guardian / Godparent'],
                                            ].map(([filter, label]) => (
                                                <button key={filter} type="button" onClick={() => { setRelationshipFilter(filter); setTreeToolbarPanel(null); }} aria-pressed={relationshipFilter === filter} className={`rounded-full border px-3 py-2 text-sm ${relationshipFilter === filter ? 'border-[#FF6A2B] bg-[#FFF1EA] text-[#FF6A2B] font-bold' : 'border-[#E6E1DB] dark:border-brand-darkBorder text-[#2A2734] dark:text-brand-darkText'}`}>
                                                    {label}
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* Generation Pills — desktop admin only */}
                {!isAppView && (
                    <div className="fixed top-4 left-1/2 -translate-x-1/2 z-30 flex items-center space-x-2">
                        <div className="bg-white/80 dark:bg-brand-darkCard/80 backdrop-blur-md px-4 py-2 rounded-2xl border border-gray-100 dark:border-brand-darkBorder shadow-sm flex items-center space-x-4">
                            <button className="text-[10px] font-black text-gray-400 dark:text-gray-500 uppercase tracking-widest hover:text-brand-orange transition-colors">Master Lineage</button>
                            <div className="w-px h-4 bg-gray-200 dark:bg-brand-darkBorder" />
                            <span className="text-[10px] font-black text-brand-orange uppercase tracking-widest">
                                Generation {totalGenerations} • {totalMembers} Members
                            </span>
                            <div className="w-px h-4 bg-gray-200 dark:bg-brand-darkBorder" />
                            <button onClick={resetView} className="text-[10px] font-black text-gray-400 dark:text-gray-500 uppercase tracking-widest hover:text-brand-orange transition-colors">Center Tree</button>
                        </div>
                    </div>
                )}

                {/* Zoom Controls — mockup: two separate white circles */}
                <div className={`fixed z-30 flex flex-col ${
                    isAppView
                        ? 'left-4 bottom-7 gap-2.5'
                        : 'top-4 right-[368px] space-y-1'
                }`}>
                    <div className="relative">
                        <button
                            type="button"
                            onClick={() => setBgPickerOpen((open) => !open)}
                            className={`${isAppView
                                ? 'w-11 h-11 rounded-full bg-white dark:bg-brand-darkCard text-[#1F1D2B] dark:text-brand-darkText shadow-[0_6px_18px_rgba(26,28,46,0.12)] border border-[#EEEAE4] dark:border-brand-darkBorder'
                                : 'p-2.5 rounded-xl bg-white/95 dark:bg-brand-darkCard/80 border border-gray-100 dark:border-brand-darkBorder text-gray-500'
                            } flex items-center justify-center active:scale-95`}
                            title="Tree background"
                            aria-label="Choose tree background"
                        >
                            <Palette size={isAppView ? 18 : 16} strokeWidth={2.2} />
                        </button>
                        {bgPickerOpen && (
                            <div role="group" aria-label="Tree background" className={`absolute ${isAppView ? 'left-14 bottom-0' : 'right-12 top-0'} z-40 flex gap-2 p-2 rounded-2xl bg-white dark:bg-brand-darkCard border border-[#EEEAE4] dark:border-brand-darkBorder shadow-xl`}>
                                {TREE_BACKGROUNDS.map((bg) => (
                                    <button
                                        key={bg.id}
                                        type="button"
                                        title={bg.label}
                                        aria-label={bg.label}
                                        aria-pressed={treeBgId === bg.id}
                                        onClick={() => chooseTreeBackground(bg.id)}
                                        className={`w-7 h-7 rounded-full border-2 ${treeBgId === bg.id ? 'border-[#FF6A2B]' : 'border-white/80'}`}
                                        style={{ backgroundColor: bg.color }}
                                    />
                                ))}
                            </div>
                        )}
                    </div>
                    {treeViewMode !== 'birthdays' && treeViewMode !== 'overview' && (isAppView ? (
                        <>
                            <button
                                onClick={() => handleZoom(0.1)}
                                className="w-11 h-11 rounded-full bg-white dark:bg-brand-darkCard text-[#1F1D2B] dark:text-brand-darkText shadow-[0_6px_18px_rgba(26,28,46,0.12)] border border-[#EEEAE4] dark:border-brand-darkBorder flex items-center justify-center active:scale-95"
                                title="Zoom In"
                            >
                                <Plus size={20} strokeWidth={2.4} />
                            </button>
                            <button
                                onClick={() => handleZoom(-0.1)}
                                className="w-11 h-11 rounded-full bg-white dark:bg-brand-darkCard text-[#1F1D2B] dark:text-brand-darkText shadow-[0_6px_18px_rgba(26,28,46,0.12)] border border-[#EEEAE4] dark:border-brand-darkBorder flex items-center justify-center active:scale-95"
                                title="Zoom Out"
                            >
                                <Minus size={20} strokeWidth={2.4} />
                            </button>
                        </>
                    ) : (
                        <div className="bg-white/95 dark:bg-brand-darkCard/80 backdrop-blur-md p-1.5 rounded-2xl border border-gray-100 dark:border-brand-darkBorder shadow-xl flex flex-col space-y-0.5">
                            <button onClick={() => handleZoom(0.1)} className="p-2.5 hover:bg-gray-100 dark:hover:bg-brand-darkBg rounded-xl text-gray-500 hover:text-[#FF622E] transition-colors" title="Zoom In">
                                <Plus size={18} strokeWidth={2.5} />
                            </button>
                            <button onClick={() => handleZoom(-0.1)} className="p-2.5 hover:bg-gray-100 dark:hover:bg-brand-darkBg rounded-xl text-gray-500 hover:text-[#FF622E] transition-colors" title="Zoom Out">
                                <Minus size={18} strokeWidth={2.5} />
                            </button>
                            <div className="h-px bg-gray-100 dark:bg-brand-darkBorder mx-1.5" />
                            <button onClick={resetView} className="p-2.5 hover:bg-gray-100 dark:hover:bg-brand-darkBg rounded-xl text-gray-400 hover:text-brand-orange transition-colors" title="Reset View">
                                <RefreshCw size={16} strokeWidth={3} />
                            </button>
                        </div>
                    ))}
                </div>

                {/* App Add Person FAB */}
                {isAppView && treeViewMode !== 'overview' && (
                    <button
                        type="button"
                        onClick={() => {
                            const focus = selectedMember
                                || persons.find((p) => isYou(p, currentUserId))
                                || persons[0];
                            if (focus) openAddModal(focus);
                        }}
                        className="fixed right-4 bottom-7 z-30 w-[58px] h-[58px] rounded-full bg-[#FF6A2B] text-white shadow-[0_10px_28px_rgba(255,106,43,0.45)] flex items-center justify-center active:scale-95 transition-transform"
                        title="Add family member"
                        aria-label="Add family member"
                    >
                        <UserRoundPlus size={26} strokeWidth={2.2} />
                    </button>
                )}

                {/* Pan / Zoom Canvas */}
                <div
                    className={`w-full h-full flex items-center justify-center ${!['birthdays', 'overview'].includes(treeViewMode) && isDragging ? 'cursor-grabbing' : !['birthdays', 'overview'].includes(treeViewMode) ? 'cursor-grab' : ''}`}
                    onMouseDown={['birthdays', 'overview'].includes(treeViewMode) ? undefined : handleMouseDown}
                    onMouseMove={['birthdays', 'overview'].includes(treeViewMode) ? undefined : handleMouseMove}
                    onMouseUp={['birthdays', 'overview'].includes(treeViewMode) ? undefined : handleMouseUp}
                    onMouseLeave={['birthdays', 'overview'].includes(treeViewMode) ? undefined : handleMouseUp}
                    onWheel={['birthdays', 'overview'].includes(treeViewMode) ? undefined : handleWheel}
                >
                    {treeViewMode === 'overview' ? (
                        <div className="w-full h-full overflow-y-auto px-4 pb-24 pt-44 sm:pt-48">
                            <div className="mx-auto max-w-lg space-y-5">
                                <header>
                                    <p className="text-xs font-bold uppercase tracking-widest text-[#FF6A2B]">{treeText('tree.globalOverview')}</p>
                                    <h2 className="mt-1 text-2xl font-extrabold text-[#1F1D2B] dark:text-brand-darkText">{familyName || 'Family Tree'}</h2>
                                </header>
                                <div className="grid grid-cols-2 gap-3">
                                    <div className="rounded-2xl bg-white dark:bg-brand-darkCard border border-[#E6E1DB] dark:border-brand-darkBorder p-4"><p className="text-2xl font-extrabold text-[#FF6A2B]">{totalMembers}</p><p className="text-xs text-[#6F6A78] dark:text-brand-darkMuted">{treeText('tree.members')}</p></div>
                                    <div className="rounded-2xl bg-white dark:bg-brand-darkCard border border-[#E6E1DB] dark:border-brand-darkBorder p-4"><p className="text-2xl font-extrabold text-[#FF6A2B]">{totalGenerations}</p><p className="text-xs text-[#6F6A78] dark:text-brand-darkMuted">{treeText('tree.generations')}</p></div>
                                </div>
                                <section className="space-y-3">
                                    <h3 className="text-sm font-bold text-[#1F1D2B] dark:text-brand-darkText">{treeText('tree.branchSubtree')}</h3>
                                    {branchGroups.length ? branchGroups.map((branch) => (
                                        <button key={branch.id} type="button" onClick={() => { setSelectedBranchId(branch.id); setTreeViewMode('branch'); resetView(); }} className="w-full rounded-2xl bg-white dark:bg-brand-darkCard border border-[#E6E1DB] dark:border-brand-darkBorder p-4 text-left shadow-sm active:scale-[0.99]">
                                            <span className="block font-bold text-[#1F1D2B] dark:text-brand-darkText">{branch.name}</span>
                                            <span className="mt-1 block text-xs text-[#6F6A78] dark:text-brand-darkMuted">{branch.members.length} {treeText('tree.members')} · {treeStructure.generations.filter((generation) => generation.some((person) => branch.members.some((member) => member.id === person.id))).length} {treeText('tree.generations')}</span>
                                        </button>
                                    )) : <p className="rounded-2xl border border-dashed border-[#E6E1DB] p-5 text-sm text-[#6F6A78] dark:text-brand-darkMuted">{treeText('tree.noMembersFound')}</p>}
                                </section>
                            </div>
                        </div>
                    ) : treeViewMode === 'birthdays' ? (
                        <UpcomingBirthdaysPanel birthdays={upcomingBirthdays} onSelect={handleNodeClick} />
                    ) : (
                    <div
                        ref={wrapperRef}
                        className="relative"
                        style={{
                            transform: `scale(${zoom}) translate(${position.x}px, ${position.y}px)`,
                            transformOrigin: 'center center',
                        }}
                    >
                        {/* SVG Connector Lines — overflow:visible so lines aren't clipped */}
                        {svgLines.length > 0 && (
                            <svg
                                className="absolute pointer-events-none"
                                style={{ left: 0, top: 0, width: '100%', height: '100%', zIndex: 1, overflow: 'visible' }}
                            >
                                {svgLines.map((line, i) => {
                                    const midX = (line.x1 + line.x2) / 2;
                                    const midY = (line.y1 + line.y2) / 2;
                                    return (
                                        <g key={i}>
                                            <line
                                                x1={line.x1}
                                                y1={line.y1}
                                                x2={line.x2}
                                                y2={line.y2}
                                                stroke={selectedTreeBg ? connectorColors.line : (isAppView ? (theme === 'dark' ? 'rgba(255,255,255,0.28)' : 'rgba(160,160,170,0.85)') : 'rgba(251,146,60,0.6)')}
                                                strokeWidth={isAppView ? '1.75' : '2.5'}
                                                strokeLinecap="round"
                                                strokeDasharray={line.dash || undefined}
                                            />
                                            {line.label && (
                                                <text
                                                    x={midX}
                                                    y={midY - 6}
                                                    textAnchor="middle"
                                                    fontSize="10"
                                                    fontWeight="700"
                                                    fill={selectedTreeBg ? connectorColors.label : (theme === 'dark' ? '#E5E5E5' : '#6F6A78')}
                                                >
                                                    {line.label}
                                                </text>
                                            )}
                                        </g>
                                    );
                                })}
                            </svg>
                        )}

                        {/* Tree Generations — each generation = ONE horizontal non-wrapping row */}
                        <div className={`flex flex-col items-center ${isAppView
                            ? `space-y-[88px] pb-44 ${treeViewMode === 'focus' ? 'pt-[260px] sm:pt-52' : 'pt-[220px] sm:pt-52'}`
                            : 'space-y-40 pb-32 pt-20'} relative z-10 min-w-max`}>
                            {(isAppView ? visibleGenerations : treeStructure.generations).length > 0 ? (
                                (isAppView ? visibleGenerations : treeStructure.generations).map((gen, genIdx, allGens) => {
                                    if (isAppView) {
                                        const units = groupGenerationUnits(gen, treeStructure.spouseOf);
                                        const isLastGen = genIdx === allGens.length - 1;
                                        const addChildParent = gen.find((person) => person.id === selectedMember?.id)
                                            || gen.find((person) => isYou(person, currentUserId))
                                            || gen[0];
                                        return (
                                            <div key={genIdx} className="flex items-end gap-10 flex-nowrap">
                                                {units.map((unit) => {
                                                    if (unit.type === 'couple') {
                                                        const carded = isYou(unit.a, currentUserId) || isYou(unit.b, currentUserId)
                                                            || selectedMember?.id === unit.a.id
                                                            || selectedMember?.id === unit.b.id;
                                                        return (
                                                            <AppCoupleUnit
                                                                key={`${unit.a.id}-${unit.b.id}`}
                                                                a={unit.a}
                                                                b={unit.b}
                                                                selectedId={selectedMember?.id}
                                                                currentUserId={currentUserId}
                                                                carded={carded}
                                                                setNodeRef={(id, el) => { if (el) nodeRefs.current[id] = el; }}
                                                                onSelect={handleNodeClick}
                                                            />
                                                        );
                                                    }
                                                    return (
                                                        <AppAvatarNode
                                                            key={unit.person.id}
                                                            ref={(el) => { if (el) nodeRefs.current[unit.person.id] = el; }}
                                                            person={unit.person}
                                                            isActive={selectedMember?.id === unit.person.id}
                                                            isCurrentUser={isYou(unit.person, currentUserId)}
                                                            onClick={() => handleNodeClick(unit.person)}
                                                        />
                                                    );
                                                })}
                                                {isLastGen && addChildParent && (
                                                    <AppAddChildNode
                                                        onClick={() => {
                                                            const parent = persons.find((person) => person.id === addChildParent.id) || addChildParent;
                                                            const spouseId = (treeStructure.spouseOf[parent.id] || []).find((id) => gen.some((person) => person.id === id));
                                                            const secondParent = spouseId ? gen.find((person) => person.id === spouseId) : null;
                                                            openAddChildModal(parent, secondParent);
                                                        }}
                                                    />
                                                )}
                                            </div>
                                        );
                                    }

                                    return (
                                        <div key={genIdx} className="flex items-center gap-16 flex-nowrap">
                                            {gen.map(person => {
                                                const personIsChild = (treeStructure.parentsOf[person.id] || []).length > 0;
                                                return (
                                                    <TreeNode
                                                        key={person.id}
                                                        ref={el => { if (el) nodeRefs.current[person.id] = el; }}
                                                        person={person}
                                                        isActive={selectedMember?.id === person.id}
                                                        isChild={personIsChild}
                                                        alwaysShowAdd={false}
                                                        onAddClick={handleAddClick}
                                                        onClick={() => handleNodeClick(person)}
                                                    />
                                                );
                                            })}
                                        </div>
                                    );
                                })
                            ) : (isAppView && treeViewMode === 'branch' && persons.length > 0 && treeMemberFilter === 'all') ? (
                                <div className="py-24 text-center text-sm font-semibold text-gray-500 dark:text-brand-darkMuted">{treeText('tree.noBranchMembers')}</div>
                            ) : (isAppView && persons.length > 0 && treeMemberFilter !== 'all') ? (
                                <div className="flex flex-col items-center gap-4 py-24 text-center">
                                    <p className="text-sm font-semibold text-gray-500 dark:text-brand-darkMuted">{treeText('tree.noFilterMatches')}</p>
                                    <button type="button" onClick={() => setTreeMemberFilter('all')} className="rounded-full bg-[#FF6A2B] px-4 py-2 text-sm font-bold text-white">
                                        {treeText('tree.clearFilter')}
                                    </button>
                                </div>
                            ) : (
                                /* Empty state */
                                <div className="flex flex-col items-center space-y-6 py-24">
                                    <div className="w-20 h-20 rounded-3xl bg-orange-50 dark:bg-brand-orange/10 flex items-center justify-center">
                                        <Heart size={32} className="text-brand-orange" />
                                    </div>
                                    <div className="text-center">
                                        <h3 className="text-lg font-black text-gray-900 dark:text-brand-darkText">No Family Tree Yet</h3>
                                        <p className="text-sm text-gray-400 mt-2">Add the first member to begin your lineage</p>
                                    </div>
                                    <button
                                        onClick={() => navigate('/owner/add-member', { state: { title: 'Add Patriarch' } })}
                                        className="bg-brand-orange text-white px-6 py-3 rounded-2xl text-sm font-black uppercase tracking-widest flex items-center space-x-2 shadow-lg hover:scale-105 active:scale-95 transition-transform"
                                    >
                                        <Plus size={16} strokeWidth={3} />
                                        <span>Add First Member</span>
                                    </button>
                                </div>
                            )}
                        </div>                    </div>
                    )}
                </div>
            </div>

            {isAppView && memberDirectoryQuery !== null && (
                <AppTreeMemberDirectory
                    familySpaceId={activeFamilySpaceId || getTreeWebviewContext().spaceId || ''}
                    apiBase={API}
                    authToken={token()}
                    linkedMembers={persons.filter((person) => person.is_synthesized)}
                    initialQuery={memberDirectoryQuery}
                    onClose={() => setMemberDirectoryQuery(null)}
                    onSelect={(member) => {
                        openMemberFromSearch(member);
                        setMemberDirectoryQuery(null);
                    }}
                />
            )}

            <TreeNodeAddModal
                open={!!addModal}
                person={addModal?.person}
                secondParent={addModal?.secondParent}
                step={addModal?.step || 'menu'}
                addType={addModal?.addType}
                familySpaceId={activeFamilySpaceId || getTreeWebviewContext().spaceId || ''}
                persons={persons}
                relationships={relationships}
                onClose={() => setAddModal(null)}
                onSelectType={(type) => setAddModal((prev) => ({ ...prev, secondParent: type === 'child' ? prev?.secondParent : null, step: 'form', addType: type }))}
                onBack={() => setAddModal((prev) => ({ ...prev, step: 'menu', addType: null }))}
                onSuccess={handleAddSuccess}
            />

            {isAppView && (
                <AppMemberProfileSheet
                    member={appProfileMember}
                    readOnly={Boolean(appProfileMember?.directory_summary)}
                    onClose={() => setAppProfileMember(null)}
                    onSave={saveAppProfile}
                    canRemove={
                        Boolean(appProfileMember?.id)
                        && !appProfileMember?.is_virtual
                        && (
                            (!appProfileMember?.is_synthesized && !isYou(appProfileMember, currentUserId))
                            || canManageClaimedPeople
                        )
                    }
                    onRemove={removeAppMember}
                    onRemovePreview={previewAppMemberRemoval}
                    onAddRelative={(member) => {
                        setAppProfileMember(null);
                        openAddModal(member);
                    }}
                />
            )}

            {/* ── RIGHT SIDEBAR ── */}
            {/* Fixed to the viewport right edge — never moves regardless of tree state */}
            {!isAppView && selectedMember && (
                <div className="fixed top-0 right-0 h-screen w-[360px] bg-white dark:bg-brand-darkCard border-l border-gray-100 dark:border-brand-darkBorder flex flex-col shadow-2xl z-50 transition-colors text-left">
                    <div className="flex-1 overflow-y-auto px-8 py-10 no-scrollbar text-left">

                        {/* ── Member Header ── */}
                        <div className="flex flex-col items-center mb-12">
                            <div className="group relative">
                                <div className="w-28 h-28 rounded-[2.5rem] overflow-hidden mb-6 border-4 border-white dark:border-brand-darkBorder ring-8 ring-gray-50 dark:ring-brand-orange/10 shadow-lg transition-transform group-hover:rotate-6">
                                    <img src={selectedMember.avatar} alt={selectedMember.name} className="w-full h-full object-cover" />
                                </div>
                                <div className="absolute -bottom-1 -right-1 w-8 h-8 bg-brand-orange text-white rounded-xl flex items-center justify-center shadow-lg border-2 border-white dark:border-brand-darkCard">
                                    <Shield size={14} strokeWidth={3} />
                                </div>
                            </div>
                            <h3 className="text-2xl font-black text-gray-900 dark:text-brand-darkText leading-tight tracking-tight">{selectedMember.name}</h3>
                            <p className="text-xs font-bold text-gray-400 dark:text-gray-500 mt-1 uppercase tracking-widest">{selectedMember.role}</p>
                        </div>

                        <div className="space-y-12">

                            {/* ── Personal Identity ── */}
                            <section>
                                <div className="flex items-center space-x-2 mb-8">
                                    <div className="w-8 h-8 rounded-xl bg-orange-50 dark:bg-brand-orange/10 flex items-center justify-center text-brand-orange">
                                        <Info size={16} strokeWidth={2.5} />
                                    </div>
                                    <h4 className="text-sm font-black text-gray-900 dark:text-brand-darkText uppercase tracking-widest">Personal Identity</h4>
                                </div>
                                <div className="space-y-6">
                                    <div>
                                        <label className="block text-[10px] font-black text-gray-400 dark:text-gray-500 uppercase tracking-widest mb-3 ml-1">Legal Name</label>
                                        <input
                                            type="text"
                                            value={selectedMember.name}
                                            onChange={(e) => { setSelectedMember(p => ({ ...p, name: e.target.value })); setIsDirty(true); setIsSaved(false); }}
                                            className="w-full bg-gray-50 dark:bg-brand-darkBg/50 border border-gray-100 dark:border-brand-darkBorder rounded-2xl py-3.5 px-6 text-sm font-bold text-gray-800 dark:text-brand-darkText outline-none focus:ring-4 focus:ring-brand-orange/5 transition-all"
                                        />
                                    </div>
                                    <div className="grid grid-cols-2 gap-4">
                                        <div>
                                            <label className="block text-[10px] font-black text-gray-400 dark:text-gray-500 uppercase tracking-widest mb-3 ml-1">Date of Birth</label>
                                            <div className="relative">
                                                <input type="text" value={selectedMember.dob} readOnly className="w-full bg-gray-50 dark:bg-brand-darkBg/50 border border-gray-100 dark:border-brand-darkBorder rounded-2xl py-3.5 px-6 text-sm font-bold text-gray-800 dark:text-brand-darkText cursor-default" />
                                                <Calendar className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                                            </div>
                                        </div>
                                        <div>
                                            <label className="block text-[10px] font-black text-gray-400 dark:text-gray-500 uppercase tracking-widest mb-3 ml-1">Place of Birth</label>
                                            <input
                                                type="text"
                                                value={selectedMember.pob}
                                                onChange={(e) => { setSelectedMember(p => ({ ...p, pob: e.target.value })); setIsDirty(true); setIsSaved(false); }}
                                                className="w-full bg-white dark:bg-brand-darkCard border border-gray-100 dark:border-brand-darkBorder rounded-2xl py-3.5 px-6 text-sm font-bold text-gray-800 dark:text-brand-darkText outline-none"
                                            />
                                        </div>
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-black text-gray-400 dark:text-gray-500 uppercase tracking-widest mb-3 ml-1">ID Ref (DNA / SSN)</label>
                                        <div className="flex items-center space-x-2">
                                            <div className="flex-1 bg-gray-900 border border-gray-800 rounded-2xl py-3.5 px-6 text-[10px] font-mono text-emerald-400 uppercase tracking-widest overflow-hidden truncate">
                                                {selectedMember.dna}
                                            </div>
                                            <button className="w-12 h-12 bg-emerald-500/10 text-emerald-500 rounded-2xl flex items-center justify-center border border-emerald-500/20 hover:bg-emerald-500 hover:text-white transition-all shadow-sm">
                                                <RefreshCw size={18} />
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            </section>

                            {/* ── Family Info ── */}
                            <section>
                                <div className="flex items-center space-x-2 mb-6">
                                    <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-500/10 flex items-center justify-center text-blue-500">
                                        <Heart size={16} strokeWidth={2.5} />
                                    </div>
                                    <h4 className="text-sm font-black text-gray-900 dark:text-brand-darkText uppercase tracking-widest">Family Info</h4>
                                </div>
                                <div className="space-y-3">
                                    <div className="p-4 bg-gray-50 dark:bg-brand-darkBg rounded-2xl flex justify-between items-center border border-gray-100 dark:border-brand-darkBorder">
                                        <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Current Branch</span>
                                        <span className="text-[10px] font-black text-brand-orange uppercase tracking-widest">{selectedMember.branch}</span>
                                    </div>
                                    <div className="p-4 bg-gray-50 dark:bg-brand-darkBg rounded-2xl flex justify-between items-center border border-gray-100 dark:border-brand-darkBorder">
                                        <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">{treeText('tree.directLineageLabel')}</span>
                                        <span className="text-[10px] font-black text-brand-orange uppercase tracking-widest">
                                            {genIndex >= 0 ? ordinal(genIndex + 1) : 'Unknown'}
                                        </span>
                                    </div>
                                    {(() => {
                                        const { parents, children, spouses } = selectedMember.id
                                            ? getRelations(selectedMember.id)
                                            : { parents: [], children: [], spouses: [] };
                                        return (
                                            <>
                                                {parents.length > 0 && (
                                                    <div className="p-4 bg-gray-50 dark:bg-brand-darkBg rounded-2xl border border-gray-100 dark:border-brand-darkBorder">
                                                        <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-2">Parents</span>
                                                        {parents.map(p => <p key={p.id} className="text-[11px] font-bold text-gray-700 dark:text-gray-300">{getPersonName(p)}</p>)}
                                                    </div>
                                                )}
                                                {spouses.length > 0 && (
                                                    <div className="p-4 bg-gray-50 dark:bg-brand-darkBg rounded-2xl border border-gray-100 dark:border-brand-darkBorder">
                                                        <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-2">Spouse</span>
                                                        {spouses.map(p => <p key={p.id} className="text-[11px] font-bold text-gray-700 dark:text-gray-300">{getPersonName(p)}</p>)}
                                                    </div>
                                                )}
                                                {children.length > 0 && (
                                                    <div className="p-4 bg-gray-50 dark:bg-brand-darkBg rounded-2xl border border-gray-100 dark:border-brand-darkBorder">
                                                        <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-2">Children ({children.length})</span>
                                                        {children.map(p => <p key={p.id} className="text-[11px] font-bold text-gray-700 dark:text-gray-300">{getPersonName(p)}</p>)}
                                                    </div>
                                                )}
                                                {relationships.some((rel) => String(rel.relationship_type || rel.relation_type || '').toLowerCase().startsWith('parent') && (rel.person_id === selectedMember.id || rel.related_person_id === selectedMember.id)) && (
                                                    <div className="p-4 bg-gray-50 dark:bg-brand-darkBg rounded-2xl border border-gray-100 dark:border-brand-darkBorder space-y-3">
                                                        <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest block">Manage parent relationships</span>
                                                        {relationships.filter((rel) => String(rel.relationship_type || rel.relation_type || '').toLowerCase().startsWith('parent') && (rel.person_id === selectedMember.id || rel.related_person_id === selectedMember.id)).map((rel) => {
                                                            const relationType = String(rel.relationship_type || rel.relation_type || '').toLowerCase();
                                                            const kind = rel.relationship_kind || relationType.split(':')[1] || 'biological';
                                                            const role = rel.relationship_role || relationType.split(':')[2] || 'parent';
                                                            const otherId = rel.person_id === selectedMember.id ? rel.related_person_id : rel.person_id;
                                                            const otherPerson = treeStructure.personMap.get(otherId);
                                                            return (
                                                                <div key={rel.id} className="flex items-center gap-2">
                                                                    <span className="text-[11px] font-semibold text-gray-700 dark:text-gray-300 flex-1 min-w-0 truncate">{getPersonName(otherPerson || {})}</span>
                                                                    <select
                                                                        aria-label={`Relationship type for ${getPersonName(otherPerson || {})}`}
                                                                        value={kind}
                                                                        onChange={async (event) => {
                                                                            try { await changeParentRelationship(rel, { relationship_kind: event.target.value, relationship_role: role, relationship_label: rel.relationship_label || null }); }
                                                                            catch (err) { showAlert(err.message, 'error', 'Error'); }
                                                                        }}
                                                                        className="max-w-[132px] rounded-lg border border-gray-200 dark:border-brand-darkBorder bg-white dark:bg-brand-darkCard px-2 py-1 text-[10px] text-gray-700 dark:text-brand-darkText"
                                                                    >
                                                                        {['biological', 'adoptive', 'step-parent', 'foster', 'godparent', 'guardian', 'other', 'unknown'].map((option) => <option key={option} value={option}>{option}</option>)}
                                                                    </select>
                                                                    <button type="button" onClick={async () => {
                                                                        try { await removeParentRelationship(rel); }
                                                                        catch (err) { showAlert(err.message, 'error', 'Error'); }
                                                                    }} className="text-[10px] font-bold text-red-500 hover:text-red-700">Remove link</button>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                )}
                                            </>
                                        );
                                    })()}
                                </div>
                            </section>

                            {/* ── Private Notes ── */}
                            <section>
                                <div className="flex items-center space-x-2 mb-8">
                                    <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 flex items-center justify-center text-emerald-500">
                                        <FileText size={16} strokeWidth={2.5} />
                                    </div>
                                    <h4 className="text-sm font-black text-gray-900 dark:text-brand-darkText uppercase tracking-widest">Private Notes</h4>
                                </div>
                                <textarea
                                    rows="3"
                                    value={selectedMember.notes}
                                    onChange={(e) => { setSelectedMember(p => ({ ...p, notes: e.target.value })); setIsDirty(true); setIsSaved(false); }}
                                    placeholder="Add lineage observations..."
                                    className="w-full bg-white dark:bg-brand-darkCard border border-gray-100 dark:border-brand-darkBorder rounded-2xl py-4 px-6 text-sm font-bold text-gray-800 dark:text-brand-darkText outline-none focus:ring-4 focus:ring-brand-orange/5 transition-all resize-none shadow-sm"
                                />
                            </section>

                            {/* ── Merge Families ── */}
                            <section className="border-t border-gray-100 dark:border-brand-darkBorder pt-8 mt-8">
                                <h4 className="text-sm font-black text-gray-900 dark:text-brand-darkText uppercase tracking-widest mb-2 flex items-center gap-2">
                                    <GitMerge size={16} className="text-brand-orange" />
                                    Merge Families
                                </h4>
                                <p className="text-xs text-gray-400 mb-4">Search public families to consolidate lineage data.</p>
                                <div className="relative mb-2">
                                    <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
                                    <input
                                        type="text"
                                        value={mergeSearch}
                                        onChange={(e) => setMergeSearch(e.target.value)}
                                        placeholder="Search Surname / Space Code"
                                        className="w-full bg-gray-50 dark:bg-brand-darkBg border border-gray-100 dark:border-brand-darkBorder rounded-2xl py-3 pl-11 pr-6 text-xs font-bold text-gray-800 dark:text-brand-darkText outline-none focus:ring-4 focus:ring-brand-orange/5 transition-all"
                                    />
                                </div>

                                {/* Search Results dropdown */}
                                {searching && <div className="text-[10px] font-bold text-brand-orange animate-pulse py-1">Searching...</div>}
                                {searchResults.length > 0 && (
                                    <div className="bg-white dark:bg-brand-darkCard border border-gray-100 dark:border-brand-darkBorder rounded-2xl p-2 max-h-40 overflow-y-auto mb-4 shadow-sm space-y-1">
                                        {searchResults.map(space => (
                                            <button
                                                key={space.id}
                                                onClick={() => handleSelectTarget(space)}
                                                className="w-full text-left p-2 rounded-xl text-xs font-semibold hover:bg-orange-50 dark:hover:bg-brand-orange/10 flex items-center justify-between group transition-all"
                                            >
                                                <span className="text-gray-800 dark:text-brand-darkText font-black group-hover:text-brand-orange">{space.name}</span>
                                                <span className="text-[9px] text-gray-400 uppercase font-bold">{space.code}</span>
                                            </button>
                                        ))}
                                    </div>
                                )}

                                {/* Selected Merge Target and Preview */}
                                {selectedMergeTarget && (
                                    <div className="bg-orange-50/50 dark:bg-brand-orange/5 border border-brand-orange/10 rounded-2xl p-4 mt-3">
                                        <div className="flex justify-between items-center mb-3">
                                            <span className="text-[10px] font-black text-brand-orange uppercase tracking-wider">Target: {selectedMergeTarget.name}</span>
                                            <button onClick={() => { setSelectedMergeTarget(null); setMergePreview(null); }} className="text-[9px] font-extrabold text-gray-400 hover:text-red-500 uppercase tracking-widest">Cancel</button>
                                        </div>

                                        {loadingPreview ? (
                                            <div className="text-[10px] font-bold text-gray-400 py-2">Loading Merge Preview...</div>
                                        ) : mergePreview ? (
                                            <div className="space-y-2 text-left">
                                                <div className="flex justify-between text-[11px]">
                                                     <span className="text-gray-500 font-semibold">Total Members to Import:</span>
                                                     <span className="font-extrabold text-gray-800 dark:text-brand-darkText">{mergePreview.target_members_count}</span>
                                                </div>
                                                <div className="flex justify-between text-[11px]">
                                                     <span className="text-gray-500 font-semibold">Branches to Import:</span>
                                                     <span className="font-extrabold text-gray-800 dark:text-brand-darkText">{mergePreview.branch_count}</span>
                                                </div>
                                                <div className="flex justify-between text-[11px]">
                                                     <span className="text-gray-500 font-semibold">Overlapping Duplicates:</span>
                                                     <span className={`font-extrabold ${mergePreview.duplicate_count > 0 ? 'text-red-500' : 'text-emerald-500'}`}>
                                                         {mergePreview.duplicate_count}
                                                     </span>
                                                </div>
                                                {mergePreview.duplicate_count > 0 && (
                                                     <p className="text-[9px] text-red-400 font-medium italic">
                                                         Duplicates detected. Council review and conflict resolution will be required.
                                                     </p>
                                                )}

                                                <button
                                                    onClick={() => showConfirm(`Are you sure you want to merge this family tree into ${selectedMergeTarget.name}? This action is irreversible.`, handleInitiateMerge, 'Initiate Merge?')}
                                                    disabled={submittingMerge}
                                                    className="w-full mt-2 bg-brand-orange text-white rounded-xl py-3 text-xs font-black uppercase tracking-widest flex items-center justify-center space-x-2 hover:bg-orange-600 transition-all shadow-md shadow-brand-orange/10 disabled:opacity-50"
                                                >
                                                    {submittingMerge ? 'Initiating...' : 'Send Merge Request'}
                                                </button>
                                            </div>
                                        ) : (
                                            <div className="text-[10px] font-bold text-red-500 py-2">Failed to load preview details.</div>
                                        )}
                                    </div>
                                )}
                            </section>
                        </div>
                    </div>

                    {/* ── Footer Actions ── */}
                    <div className="p-8 bg-white dark:bg-brand-darkCard border-t border-gray-50 dark:border-brand-darkBorder flex flex-col space-y-4 transition-colors shadow-inner">
                        {/* Spouse / parent / member quick-add */}
                        <div className="grid grid-cols-2 gap-2">
                            <button
                                onClick={() => handleAction('Add Spouse')}
                                className="bg-brand-orange text-white rounded-2xl py-3 text-[10px] font-black uppercase tracking-widest flex flex-col items-center justify-center gap-1 hover:bg-brand-orange/90 active:scale-95 transition-all shadow-lg"
                            >
                                <Heart size={14} strokeWidth={2.5} />
                                <span>Spouse</span>
                            </button>
                            <button
                                onClick={() => handleAction('Add Parent')}
                                className="bg-gray-900 text-white rounded-2xl py-3 text-[10px] font-black uppercase tracking-widest flex flex-col items-center justify-center gap-1 hover:bg-gray-800 active:scale-95 transition-all shadow-lg"
                            >
                                <UserPlus size={14} strokeWidth={2.5} />
                                <span>Parent</span>
                            </button>
                            <button
                                onClick={() => handleAction('Add Child')}
                                className="bg-blue-500 text-white rounded-2xl py-3 text-[10px] font-black uppercase tracking-widest flex flex-col items-center justify-center gap-1 hover:bg-blue-600 active:scale-95 transition-all shadow-lg"
                            >
                                <Baby size={14} strokeWidth={2.5} />
                                <span>Child</span>
                            </button>
                            <button
                                onClick={() => handleAction('Add Member')}
                                className="bg-pink-500 text-white rounded-2xl py-3 text-[10px] font-black uppercase tracking-widest flex flex-col items-center justify-center gap-1 hover:bg-pink-600 active:scale-95 transition-all shadow-lg"
                            >
                                <UserPlus size={14} strokeWidth={2.5} />
                                <span>Member</span>
                            </button>
                        </div>
                        {/* Save / Undo */}
                        <div className="flex items-center space-x-3">
                            <button
                                onClick={handleSave}
                                className={`flex-1 ${isSaved ? 'bg-emerald-500' : 'bg-gray-900'} text-white rounded-2xl py-5 text-xs font-black uppercase tracking-widest flex items-center justify-center space-x-3 transition-all transform active:scale-95 shadow-lg group`}
                            >
                                {isSaved ? (
                                    <><Plus className="w-4 h-4 rotate-45" strokeWidth={4} /><span>Profile Saved</span></>
                                ) : (
                                    <><Save size={18} strokeWidth={3} className="group-hover:scale-110 transition-transform" /><span>Save Profile</span></>
                                )}
                            </button>
                            <button
                                disabled={!isDirty}
                                onClick={() => { setIsDirty(false); setSelectedMember(mapToMember(treeStructure.personMap?.get(selectedMember.id) || selectedMember)); }}
                                className={`w-16 h-16 rounded-2xl flex items-center justify-center transition-all ${isDirty ? 'bg-orange-100 text-brand-orange hover:bg-orange-200 shadow-md' : 'bg-gray-50 text-gray-300 cursor-not-allowed'}`}
                            >
                                <Undo2 size={24} strokeWidth={2.5} />
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Custom Premium Confirmation/Alert Modal */}
            {modal.isOpen && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-md animate-in fade-in duration-200">
                    <div className="bg-white dark:bg-brand-darkCard rounded-[2.5rem] border border-gray-150 dark:border-brand-darkBorder p-8 max-w-md w-full shadow-2xl relative text-center transform scale-100 transition-all duration-300">
                        <div className={`w-16 h-16 rounded-3xl mx-auto flex items-center justify-center mb-6 shadow-sm ${
                            modal.type === 'success' ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-500' :
                            modal.type === 'error' ? 'bg-rose-50 dark:bg-rose-500/10 text-rose-500' :
                            modal.type === 'confirm' ? 'bg-amber-50 dark:bg-amber-500/10 text-amber-500' :
                            'bg-blue-50 dark:bg-blue-500/10 text-blue-500'
                        }`}>
                            {modal.type === 'success' && <CheckCircle2 className="w-8 h-8" />}
                            {modal.type === 'error' && <Lock className="w-8 h-8" />}
                            {modal.type === 'confirm' && <AlertTriangle className="w-8 h-8" />}
                            {modal.type === 'info' && <Info className="w-8 h-8" />}
                        </div>
                        <h3 className="text-xl font-extrabold text-gray-900 dark:text-brand-darkText mb-3">
                            {modal.title}
                        </h3>
                        <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mb-8 leading-relaxed">
                            {modal.message}
                        </p>
                        <div className="flex gap-4">
                            {modal.type === 'confirm' && (
                                <button
                                    onClick={() => setModal(prev => ({ ...prev, isOpen: false }))}
                                    className="flex-1 py-4 bg-gray-100 dark:bg-brand-darkBg text-gray-600 dark:text-brand-darkText rounded-2xl font-bold text-xs uppercase tracking-widest hover:bg-gray-250 dark:hover:bg-brand-darkBorder transition-all active:scale-95"
                                >
                                    {modal.cancelText}
                                </button>
                            )}
                            <button 
                                onClick={modal.onConfirm}
                                className="flex-1 py-4 bg-brand-orange text-white rounded-2xl font-black uppercase text-xs tracking-widest hover:bg-orange-600 transition-all active:scale-95 shadow-lg shadow-brand-orange/20"
                            >
                                {modal.confirmText}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default FamilyTree;
