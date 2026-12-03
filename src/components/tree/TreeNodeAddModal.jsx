import React, { useEffect, useRef, useState } from 'react';
import { Heart, User, X, ChevronLeft, Camera, Plus, Baby } from 'lucide-react';
import { treeText } from '../../utils/treeLocale';

const API = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';
const token = () => new URLSearchParams(window.location.search).get('token') || localStorage.getItem('token');

const ADD_CONFIG = {
    spouse: {
        title: 'Add Spouse',
        endpoint: '/clantree/add-member',
        relationship_type: 'spouse',
        defaultGender: 'Female',
    },
    parent: {
        title: 'Add Parent',
        endpoint: '/clantree/add-parent',
        defaultGender: 'Male',
    },
    member: {
        title: 'Add Member',
        endpoint: '/clantree/add-member',
        relationship_type: 'member',
        defaultGender: 'Other',
    },
    child: {
        title: treeText('tree.addChild'),
        endpoint: '/clantree/add-child',
        defaultGender: 'Male',
    },
};

const GENDER_OPTIONS = {
    default: [
        { value: 'Male', label: 'Male' },
        { value: 'Female', label: 'Female' },
        { value: 'Other', label: 'Other' },
    ],
};

const PARENT_ROLE_OPTIONS = [
    { value: 'father', label: 'Father', gender: 'Male' },
    { value: 'mother', label: 'Mother', gender: 'Female' },
    { value: 'parent', label: 'Parent', gender: 'Other' },
];

const PARENT_RELATIONSHIP_OPTIONS = [
    { value: 'biological', label: 'Biological' },
    { value: 'adoptive', label: 'Adoptive' },
    { value: 'step-parent', label: treeText('relationship.stepParent', { fallback: 'Step-parent' }) },
    { value: 'foster', label: 'Foster' },
    { value: 'guardian', label: 'Guardian' },
    { value: 'godparent', label: 'Godparent' },
    { value: 'other', label: 'Other' },
    { value: 'unknown', label: 'Unknown' },
];

const VISIBILITY_OPTIONS = [
    { value: 'public', label: 'Public' },
    { value: 'private', label: 'Private' },
];

const emptyForm = (addType) => ({
    first_name: '',
    last_name: '',
    email: '',
    gender: ADD_CONFIG[addType]?.defaultGender || 'Other',
    parent_role: 'father',
    relationship_to_child: 'biological',
    relationship_label: '',
    child_relationship: 'biological',
    existing_person_id: '',
    second_parent_id: '',
    link_existing: false,
    life_status: 'living',
    date_of_birth: '',
    date_of_birth_precision: 'exact',
    date_of_birth_approximate: false,
    place_of_birth: '',
    anniversary_date: '',
    current_location: '',
    occupation: '',
    bio_notes: '',
    school_college: '',
    qualification: '',
    study_location: '',
    profile_visibility: 'public',
    hide_sensitive_details: false,
});

const getPersonName = (p) =>
    p?.full_name || `${p?.first_name || ''} ${p?.last_name || ''}`.trim() || 'Member';

const validateEmail = (email) => {
    const clean = email?.trim();
    if (!clean) return null;
    const regex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!regex.test(clean)) return 'Please enter a valid email address.';
    return null;
};

/** Parse YYYY-MM-DD, ISO timestamps, year-only, or MM/DD/YYYY into Date at UTC noon. */
const parseDob = (raw) => {
    if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw;
    if (raw == null) return null;
    const s = String(raw).trim();
    if (!s || s.toLowerCase() === 'unknown' || s.toLowerCase() === 'null') return null;
    const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (iso) {
        const d = new Date(Date.UTC(+iso[1], +iso[2] - 1, +iso[3], 12));
        return Number.isNaN(d.getTime()) ? null : d;
    }
    const yearOnly = s.match(/^(\d{4})$/);
    if (yearOnly) {
        const d = new Date(Date.UTC(+yearOnly[1], 0, 1, 12));
        return Number.isNaN(d.getTime()) ? null : d;
    }
    const slash = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (slash) {
        let month = +slash[1];
        let day = +slash[2];
        const year = +slash[3];
        if (month > 12 && day <= 12) {
            const tmp = month;
            month = day;
            day = tmp;
        }
        const d = new Date(Date.UTC(year, month - 1, day, 12));
        return Number.isNaN(d.getTime()) ? null : d;
    }
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : d;
};

const getPersonDob = (person) =>
    parseDob(person?.birth_date || person?.date_of_birth || person?.dob || '');

const todayIsoDate = () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
};

/**
 * Parent must be born before the target (child/self).
 * Child must be born after the target (parent/self).
 */
const validateRelationDob = (addType, formDobRaw, targetPerson, relationship = 'biological', approximate = false, precision = 'exact') => {
    if (addType !== 'parent' && addType !== 'child') return null;
    const formDob = parseDob(formDobRaw);
    const targetDob = getPersonDob(targetPerson);
    const name = getPersonName(targetPerson);
    if (!formDob || !targetDob || approximate || precision === 'year' || precision === 'approximate') return null;
    const biological = relationship === 'biological';
    if (addType === 'parent' && biological) {
        if (formDob.getTime() >= targetDob.getTime()) {
            return `Parent date of birth must be earlier than ${name}'s date of birth.`;
        }
        const ageGap = (targetDob.getTime() - formDob.getTime()) / (365.2425 * 86400000);
        if (ageGap < 12) return 'warning: The biological parent is less than 12 years older. Confirm this exceptional date or relationship before saving.';
    }
    if (addType === 'child' && biological) {
        if (formDob.getTime() <= targetDob.getTime()) {
            return `Child date of birth must be later than ${name}'s date of birth.`;
        }
    }
    return null;
};

/** Shown as soon as the form is open, including before a date is typed. */
const relationDobBlock = (addType, formDobRaw, targetPerson, relationship, approximate, precision) => {
    if (addType !== 'parent' && addType !== 'child') return '';
    return validateRelationDob(addType, formDobRaw, targetPerson, relationship, approximate, precision) || '';
};

const uploadPersonPhoto = async (file, familySpaceId) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('family_space_id', familySpaceId);
    fd.append('visibility', 'family');

    const res = await fetch(`${API}/media/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token()}` },
        body: fd,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Photo upload failed');
    return data.media?.url || data.url || '';
};

const Field = ({ label, name, type = 'text', value, onChange, placeholder, required, min, max, disabled }) => (
    <div className="space-y-1.5">
        <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">{label}</label>
        <input
            type={type}
            name={name}
            value={value}
            onChange={onChange}
            placeholder={placeholder}
            required={required}
            min={min}
            max={max}
            disabled={disabled}
            className="w-full bg-gray-50 dark:bg-brand-darkBg/50 border border-gray-100 dark:border-brand-darkBorder rounded-2xl py-3.5 px-4 text-sm font-semibold text-gray-800 dark:text-brand-darkText outline-none focus:ring-4 focus:ring-brand-orange/10 disabled:opacity-60"
        />
    </div>
);

const SelectField = ({ label, name, value, onChange, options }) => (
    <div className="space-y-1.5">
        <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">{label}</label>
        <select
            name={name}
            value={value}
            onChange={onChange}
            className="w-full bg-gray-50 dark:bg-brand-darkBg/50 border border-gray-100 dark:border-brand-darkBorder rounded-2xl py-3.5 px-4 text-sm font-semibold text-gray-800 dark:text-brand-darkText outline-none focus:ring-4 focus:ring-brand-orange/10"
        >
            {options.map((opt) => (
                <option key={opt.value} value={opt.value}>
                    {opt.label}
                </option>
            ))}
        </select>
    </div>
);

const ToggleField = ({ label, description, name, checked, onChange }) => (
    <label className="flex items-center justify-between gap-4 p-4 rounded-2xl bg-gray-50 dark:bg-brand-darkBg/50 border border-gray-100 dark:border-brand-darkBorder cursor-pointer">
        <div>
            <p className="text-sm font-bold text-gray-800 dark:text-brand-darkText">{label}</p>
            {description && <p className="text-[10px] text-gray-400 mt-0.5">{description}</p>}
        </div>
        <input
            type="checkbox"
            name={name}
            checked={checked}
            onChange={onChange}
            className="w-5 h-5 rounded accent-brand-orange shrink-0"
        />
    </label>
);

const GenderPicker = ({ value, onChange }) => {
    const options = GENDER_OPTIONS.default;
    return (
        <div>
            <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-2 ml-1">Gender</label>
            <div className="flex flex-wrap gap-2">
                {options.map((opt) => (
                    <button
                        key={opt.value}
                        type="button"
                        onClick={() => onChange(opt.value)}
                        className={`px-4 py-2 rounded-xl text-xs font-black ${value === opt.value ? 'bg-brand-orange text-white' : 'bg-gray-100 dark:bg-brand-darkBg text-gray-500'}`}
                    >
                        {opt.label}
                    </button>
                ))}
            </div>
        </div>
    );
};

const PhotoPicker = ({ preview, fileName, inputRef, onPick, onClear }) => (
    <div className="space-y-2">
        <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">Photo</label>
        <div className="flex items-center gap-4">
            <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="w-20 h-20 rounded-2xl bg-orange-50 dark:bg-brand-orange/10 border-2 border-dashed border-orange-200 dark:border-brand-orange/30 flex items-center justify-center overflow-hidden shrink-0 relative group"
            >
                {preview ? (
                    <>
                        <img src={preview} alt="Selected" className="w-full h-full object-cover" />
                        <div className="absolute inset-0 bg-black/25 opacity-0 group-hover:opacity-100 group-active:opacity-100 transition-opacity flex items-center justify-center">
                            <Plus className="text-white" size={20} />
                        </div>
                    </>
                ) : (
                    <Camera className="text-brand-orange" size={24} />
                )}
            </button>
            <div className="flex-1 min-w-0">
                <button
                    type="button"
                    onClick={() => inputRef.current?.click()}
                    className="text-sm font-bold text-brand-orange"
                >
                    {preview ? 'Change photo' : 'Choose from device'}
                </button>
                <p className="text-[10px] text-gray-400 mt-1 truncate">
                    {fileName || 'JPG, PNG, WEBP or GIF'}
                </p>
                {preview && (
                    <button type="button" onClick={onClear} className="text-[10px] font-bold text-gray-400 mt-1 underline">
                        Remove photo
                    </button>
                )}
            </div>
        </div>
        <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="hidden"
            onChange={onPick}
        />
    </div>
);

const appendIfPresent = (body, key, value) => {
    if (value === '' || value === null || value === undefined) return;
    body[key] = value;
};

const buildSubmitBody = (addType, form, familySpaceId, personId, avatarUrl) => {
    const body = {
        family_space_id: familySpaceId,
        target_person_id: personId,
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        gender: form.gender,
        is_alive: form.life_status !== 'deceased',
        life_status: form.life_status,
        date_of_birth_precision: form.date_of_birth_precision,
        date_of_birth_approximate: form.date_of_birth_approximate,
    };

    appendIfPresent(body, 'email', form.email.trim());
    appendIfPresent(body, 'avatar_url', avatarUrl);

    if (addType === 'parent') {
        const role = PARENT_ROLE_OPTIONS.find((opt) => opt.value === form.parent_role) || PARENT_ROLE_OPTIONS[0];
        body.gender = role.gender;
        body.parent_role = role.value;
        body.relationship_to_child = form.relationship_to_child || 'biological';
        body.relationship_label = form.relationship_label?.trim() || null;
        body.relationship_verification_status = 'user_reported';
        appendIfPresent(body, 'date_of_birth', form.date_of_birth);
        body.date_of_birth_approximate = form.date_of_birth_approximate;
        body.date_of_birth_precision = form.date_of_birth_precision;
        appendIfPresent(body, 'place_of_birth', form.place_of_birth);
        appendIfPresent(body, 'current_location', form.current_location);
        return body;
    }

    if (addType === 'child') {
        appendIfPresent(body, 'second_parent_id', form.second_parent_id);
        body.relationship_to_parent = form.child_relationship || 'biological';
        body.relationship_label = form.relationship_label?.trim() || null;
        body.relationship_verification_status = 'user_reported';
        appendIfPresent(body, 'date_of_birth', form.date_of_birth);
        body.date_of_birth_approximate = form.date_of_birth_approximate;
        body.date_of_birth_precision = form.date_of_birth_precision;
        appendIfPresent(body, 'place_of_birth', form.place_of_birth);
        appendIfPresent(body, 'anniversary_date', form.anniversary_date);
        appendIfPresent(body, 'current_location', form.current_location);
        appendIfPresent(body, 'school_college', form.school_college?.trim());
        appendIfPresent(body, 'qualification', form.qualification?.trim());
        appendIfPresent(body, 'study_location', form.study_location?.trim());
        return body;
    }

    body.relationship_type = ADD_CONFIG[addType].relationship_type;
    appendIfPresent(body, 'date_of_birth', form.date_of_birth);
    appendIfPresent(body, 'anniversary_date', form.anniversary_date);
    appendIfPresent(body, 'place_of_birth', form.place_of_birth);
    appendIfPresent(body, 'occupation', form.occupation?.trim());
    appendIfPresent(body, 'bio_notes', form.bio_notes?.trim());
    body.profile_visibility = form.profile_visibility;
    body.hide_sensitive_details = form.hide_sensitive_details;

    return body;
};

const TreeNodeAddModal = ({
    open,
    person,
    secondParent = null,
    step,
    addType,
    familySpaceId,
    persons = [],
    relationships = [],
    onClose,
    onSelectType,
    onBack,
    onSuccess,
}) => {
    const [form, setForm] = useState(emptyForm('member'));
    const [avatarFile, setAvatarFile] = useState(null);
    const [avatarPreview, setAvatarPreview] = useState('');
    const [avatarFileName, setAvatarFileName] = useState('');
    const [loading, setLoading] = useState(false);
    const [loadingLabel, setLoadingLabel] = useState('Save');
    const [error, setError] = useState('');
    const fileInputRef = useRef(null);

    const resetPhoto = () => {
        if (avatarPreview) URL.revokeObjectURL(avatarPreview);
        setAvatarFile(null);
        setAvatarPreview('');
        setAvatarFileName('');
        if (fileInputRef.current) fileInputRef.current.value = '';
    };

    useEffect(() => {
        if (open && addType && step === 'form') {
            setForm({ ...emptyForm(addType), second_parent_id: addType === 'child' ? (secondParent?.id || '') : '' });
            resetPhoto();
            setError('');
        }
    }, [open, addType, step, secondParent?.id]);

    useEffect(() => () => {
        if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    }, [avatarPreview]);

    if (!open || !person) return null;

    const relationKind = addType === 'parent' ? form.relationship_to_child : form.child_relationship;
    const dobBlock = form.link_existing ? '' : relationDobBlock(addType, form.date_of_birth, person, relationKind, form.date_of_birth_approximate, form.date_of_birth_precision);

    const personName = getPersonName(person);
    const selectedSecondParent = persons.find((candidate) => String(candidate.id) === String(form.second_parent_id));
    const secondParentName = selectedSecondParent ? getPersonName(selectedSecondParent) : '';
    const headingPeople = secondParentName ? `${personName} + ${secondParentName}` : personName;
    const config = addType ? ADD_CONFIG[addType] : null;

    const handleChange = (e) => {
        const { name, value, type, checked } = e.target;
        setForm((prev) => ({
            ...prev,
            [name]: type === 'checkbox' ? checked : value,
            ...(name === 'existing_person_id' && String(value) === String(prev.second_parent_id) ? { second_parent_id: '' } : {}),
        }));
    };

    const handlePhotoPick = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (!file.type.startsWith('image/')) {
            setError('Please select an image file.');
            return;
        }
        if (avatarPreview) URL.revokeObjectURL(avatarPreview);
        setAvatarFile(file);
        setAvatarPreview(URL.createObjectURL(file));
        setAvatarFileName(file.name);
        setError('');
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!familySpaceId || !person?.id) {
            setError('Family space or target person is missing.');
            return;
        }
        if (addType === 'child' && form.second_parent_id) {
            if (String(form.second_parent_id) === String(person.id)) {
                setError('Choose a different person as the second parent.');
                return;
            }
            if (form.link_existing && String(form.second_parent_id) === String(form.existing_person_id)) {
                setError('The child cannot also be selected as a parent.');
                return;
            }
        }
        if (!form.link_existing && (!form.first_name?.trim() || !form.last_name?.trim())) {
            setError('First name and last name are required.');
            return;
        }
        if (form.link_existing && !form.existing_person_id) {
            setError('Select an existing family member.');
            return;
        }

        const emailError = validateEmail(form.email);
        if (emailError) {
            setError(emailError);
            return;
        }

        const selectedExisting = form.link_existing ? persons.find((candidate) => candidate.id === form.existing_person_id) : null;
        const validationDob = selectedExisting?.date_of_birth || selectedExisting?.birth_date || form.date_of_birth;
        const validationApproximate = selectedExisting
            ? selectedExisting.date_of_birth_approximate || ['year', 'approximate', 'unknown'].includes(selectedExisting.date_of_birth_precision)
            : form.date_of_birth_approximate;
        const validationPrecision = selectedExisting?.date_of_birth_precision || form.date_of_birth_precision;
        const dobError = validateRelationDob(addType, validationDob, person, relationKind, validationApproximate, validationPrecision);
        if (dobError && !dobError.startsWith('warning:')) {
            setError(dobError);
            return;
        }
        if (dobError?.startsWith('warning:') && !window.confirm(`${dobError.slice(8).trim()}\n\nContinue?`)) return;
        if (addType === 'parent' && (form.relationship_to_child || 'biological') === 'biological') {
            const biologicalParents = relationships.filter((rel) => {
                const relation = String(rel.relationship_type || rel.relation_type || '').toLowerCase();
                const kind = rel.relationship_kind || relation.split(':')[1] || 'biological';
                return rel.related_person_id === person.id && relation.startsWith('parent') && kind === 'biological';
            });
            if (biologicalParents.length >= 2 && !window.confirm('This person already has two reported biological parents. Add another biological-parent link anyway?')) return;
        }

        setLoading(true);
        setLoadingLabel('Save');
        setError('');
        try {
            let avatarUrl = '';
            if (avatarFile) {
                setLoadingLabel('Uploading photo…');
                avatarUrl = await uploadPersonPhoto(avatarFile, familySpaceId);
            }

            setLoadingLabel('Saving…');
            const body = buildSubmitBody(addType, form, familySpaceId, person.id, avatarUrl);
            if (form.link_existing) body.existing_person_id = form.existing_person_id;

            const res = await fetch(`${API}${config.endpoint}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token()}`,
                },
                body: JSON.stringify(body),
            });

            const data = await res.json().catch(() => ({}));
            if (res.status === 202) {
                onSuccess?.(data.message || 'Request sent for approval.');
                return;
            }
            if (!res.ok) {
                throw new Error(data.error || data.message || 'Failed to save');
            }
            const linkedPerson = form.link_existing ? selectedExisting : null;
            const savedPerson = data.id ? {
                ...(linkedPerson || {}),
                ...data,
                id: data.id,
                family_space_id: data.family_space_id || familySpaceId,
                clan_tree_id: data.clan_tree_id || linkedPerson?.clan_tree_id || person.clan_tree_id || selectedSecondParent?.clan_tree_id || null,
                first_name: data.first_name || linkedPerson?.first_name || form.first_name.trim(),
                last_name: data.last_name || linkedPerson?.last_name || form.last_name.trim(),
                full_name: data.full_name || linkedPerson?.full_name || `${form.first_name} ${form.last_name}`.trim(),
                gender: data.gender || linkedPerson?.gender || form.gender,
                date_of_birth: data.date_of_birth ?? linkedPerson?.date_of_birth ?? (form.date_of_birth || null),
                date_of_birth_precision: data.date_of_birth_precision || linkedPerson?.date_of_birth_precision || form.date_of_birth_precision,
                date_of_birth_approximate: data.date_of_birth_approximate ?? linkedPerson?.date_of_birth_approximate ?? form.date_of_birth_approximate,
                is_alive: data.is_alive ?? linkedPerson?.is_alive ?? form.life_status !== 'deceased',
                life_status: data.life_status || linkedPerson?.life_status || form.life_status,
                place_of_birth: data.place_of_birth || linkedPerson?.place_of_birth || form.place_of_birth,
                occupation: data.occupation || linkedPerson?.occupation || form.occupation,
                bio_notes: data.bio_notes || linkedPerson?.bio_notes || form.bio_notes,
                avatar_url: data.avatar_url || linkedPerson?.avatar_url || avatarUrl || '',
            } : null;

            const makeParentLink = (parentId, childId, kind, role = 'parent') => ({
                id: `local-${parentId}-${childId}-${kind}-${role}`,
                person_id: parentId,
                related_person_id: childId,
                relationship_type: `parent:${kind}:${role}`,
                relation_type: `parent:${kind}:${role}`,
                relationship_kind: kind,
                relationship_role: role,
                relationship_label: form.relationship_label?.trim() || null,
                verification_status: 'user_reported',
                clan_tree_id: person.clan_tree_id || selectedSecondParent?.clan_tree_id || null,
                relationship_source: 'person_relations',
            });

            let addedRelationships = [];
            if (savedPerson && addType === 'parent') {
                addedRelationships = [makeParentLink(savedPerson.id, person.id, form.relationship_to_child || 'biological', form.parent_role || 'parent')];
            } else if (savedPerson && addType === 'child') {
                const parentIds = data.parent_ids || [person.id, form.second_parent_id].filter(Boolean);
                addedRelationships = parentIds.map((parentId) => makeParentLink(parentId, savedPerson.id, form.child_relationship || 'biological'));
            } else if (savedPerson && (addType === 'spouse' || addType === 'member')) {
                const relationshipType = ADD_CONFIG[addType].relationship_type;
                addedRelationships = [{
                    id: `local-${savedPerson.id}-${person.id}-${relationshipType}`,
                    person_id: savedPerson.id,
                    related_person_id: person.id,
                    relationship_type: relationshipType,
                    relation_type: relationshipType,
                    clan_tree_id: person.clan_tree_id || null,
                    relationship_source: 'person_relations',
                }];
            }

            onSuccess?.('Member added successfully.', savedPerson, addedRelationships);
        } catch (err) {
            setError(err.message || 'Failed to save');
        } finally {
            setLoading(false);
            setLoadingLabel('Save');
        }
    };

    const privacyFields = addType === 'spouse' || addType === 'member';

    return (
        <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <div
                className="bg-white dark:bg-brand-darkCard rounded-[2rem] border border-gray-100 dark:border-brand-darkBorder w-full max-w-md max-h-[90vh] overflow-hidden shadow-2xl flex flex-col"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-center justify-between px-6 py-5 border-b border-gray-100 dark:border-brand-darkBorder">
                    <div>
                        {step === 'form' && (
                            <button
                                type="button"
                                onClick={onBack}
                                className="flex items-center text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1"
                            >
                                <ChevronLeft size={14} className="mr-1" />
                                Back
                            </button>
                        )}
                        <h3 className="text-lg font-extrabold text-gray-900 dark:text-brand-darkText">
                            {step === 'menu' ? 'Add to tree' : config?.title}
                        </h3>
                        <p className="text-xs text-gray-400 mt-0.5">For {headingPeople}</p>
                    </div>
                    <button type="button" onClick={onClose} className="p-2 rounded-xl text-gray-400 hover:text-brand-orange">
                        <X size={22} />
                    </button>
                </div>

                <div className="overflow-y-auto flex-1 px-6 py-5">
                    {step === 'menu' && (
                        <div className="grid grid-cols-1 gap-3">
                            {[
                                {
                                    type: 'spouse',
                                    title: 'Add Spouse',
                                    subtitle: 'Link as life partner',
                                    Icon: Heart,
                                },
                                {
                                    type: 'parent',
                                    title: 'Add Parent',
                                    subtitle: 'Add mother or father',
                                    Icon: User,
                                },
                                {
                                    type: 'child',
                                    title: treeText('tree.addChild'),
                                    subtitle: 'Add son or daughter',
                                    Icon: Baby,
                                },
                                {
                                    type: 'member',
                                    title: 'Add Member',
                                    subtitle: 'Add related family member',
                                    Icon: User,
                                },
                            ].map(({ type, title, subtitle, Icon }) => (
                                <button
                                    key={type}
                                    type="button"
                                    onClick={() => onSelectType(type)}
                                    className="flex items-center gap-4 p-4 rounded-2xl bg-[#FFF0EB] dark:bg-[#2C2420] border border-[#FFD5C7] dark:border-[#5C4036] text-left hover:bg-[#FFE4DB] dark:hover:bg-[#3A2E28] hover:scale-[1.01] active:scale-[0.99] transition-all"
                                >
                                    <div className="w-10 h-10 rounded-xl bg-[#FF622E] text-white flex items-center justify-center shadow-sm shadow-[#FF622E]/25">
                                        <Icon size={18} />
                                    </div>
                                    <div>
                                        <p className="text-sm font-black text-gray-900 dark:text-brand-darkText">{title}</p>
                                        <p className="text-[10px] text-gray-400">{subtitle}</p>
                                    </div>
                                </button>
                            ))}
                        </div>
                    )}

                    {step === 'form' && config && (
                        <form id="tree-add-form" onSubmit={handleSubmit} className="space-y-4">
                            {(addType === 'parent' || addType === 'child') && (
                                <label className="flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-brand-darkText">
                                    <input type="checkbox" checked={form.link_existing} onChange={(e) => setForm((prev) => ({ ...prev, link_existing: e.target.checked, existing_person_id: '' }))} />
                                    Link an existing family member
                                </label>
                            )}
                            {addType === 'child' && persons.length > 1 && (
                                <SelectField
                                    label="Second parent (optional)"
                                    name="second_parent_id"
                                    value={form.second_parent_id || ''}
                                    onChange={handleChange}
                                    options={[
                                        { value: '', label: 'No second parent' },
                                        ...persons
                                            .filter((candidate) => candidate.id !== person.id && candidate.id !== form.existing_person_id)
                                            .map((candidate) => ({ value: candidate.id, label: getPersonName(candidate) })),
                                    ]}
                                />
                            )}
                            {form.link_existing && (
                                <SelectField label="Choose family member" name="existing_person_id" value={form.existing_person_id} onChange={handleChange} options={[
                                    { value: '', label: 'Select a person' },
                                    ...persons.filter((candidate) => candidate.id !== person.id).map((candidate) => ({ value: candidate.id, label: getPersonName(candidate) })),
                                ]} />
                            )}
                            {!form.link_existing && <>
                            <PhotoPicker
                                preview={avatarPreview}
                                fileName={avatarFileName}
                                inputRef={fileInputRef}
                                onPick={handlePhotoPick}
                                onClear={resetPhoto}
                            />

                            <div className="grid grid-cols-2 gap-3">
                                <Field label="First name *" name="first_name" value={form.first_name} onChange={handleChange} placeholder="First name" required />
                                <Field label="Last name *" name="last_name" value={form.last_name} onChange={handleChange} placeholder="Last name" required />
                            </div>
                            <Field
                                label="Email (optional)"
                                name="email"
                                type="email"
                                value={form.email}
                                onChange={handleChange}
                                placeholder="email@example.com"
                            />
                            </>}

                            {addType === 'parent' ? (
                                <>
                                    <SelectField
                                        label="Parent role"
                                        name="parent_role"
                                        value={form.parent_role}
                                        onChange={handleChange}
                                        options={PARENT_ROLE_OPTIONS}
                                    />
                                    <SelectField
                                        label="Relationship to this child"
                                        name="relationship_to_child"
                                        value={form.relationship_to_child}
                                        onChange={handleChange}
                                        options={PARENT_RELATIONSHIP_OPTIONS}
                                    />
                                </>
                            ) : !form.link_existing ? (
                                <GenderPicker
                                    value={form.gender}
                                    onChange={(gender) => setForm((p) => ({ ...p, gender }))}
                                />
                            ) : null}

                            {!form.link_existing && <SelectField label="Life status" name="life_status" value={form.life_status} onChange={handleChange} options={[
                                { value: 'living', label: 'Living' },
                                { value: 'deceased', label: 'Deceased' },
                                { value: 'unknown', label: 'Unknown' },
                            ]} />}

                            {addType === 'parent' && (
                                <>
                                    {!form.link_existing && <><div className="grid grid-cols-2 gap-3">
                                        <Field
                                            label="Date of birth (optional / approximate)"
                                            name="date_of_birth"
                                            type="date"
                                            value={form.date_of_birth}
                                            onChange={handleChange}
                                            max={todayIsoDate()}
                                        />
                                    </div>
                                    <SelectField label="Date precision" name="date_of_birth_precision" value={form.date_of_birth_precision} onChange={handleChange} options={[
                                        { value: 'exact', label: 'Exact date' }, { value: 'year', label: 'Year only' }, { value: 'approximate', label: 'Approximate' }, { value: 'unknown', label: 'Unknown' },
                                    ]} />
                                    <label className="flex items-center gap-2 text-xs text-gray-600"><input type="checkbox" name="date_of_birth_approximate" checked={form.date_of_birth_approximate} onChange={handleChange} /> Date is approximate</label>
                                    <details className="rounded-xl border border-gray-100 dark:border-brand-darkBorder p-3">
                                        <summary className="cursor-pointer text-sm font-bold">Optional additional details</summary>
                                        <div className="mt-3 space-y-3">
                                            <Field label="Place of birth" name="place_of_birth" value={form.place_of_birth} onChange={handleChange} placeholder="City, country" />
                                            <Field label="Current location" name="current_location" value={form.current_location} onChange={handleChange} placeholder="Current address" />
                                        </div>
                                    </details>
                                    {dobBlock && <p className="text-xs text-amber-600">{dobBlock.replace(/^warning:\s*/i, '')}</p>}
                                    </>}
                                    {(form.relationship_to_child === 'other') && <Field label="Relationship label" name="relationship_label" value={form.relationship_label || ''} onChange={handleChange} placeholder="Describe relationship" />}
                                </>
                            )}

                            {addType === 'spouse' && (
                                <>
                                    <div className="grid grid-cols-2 gap-3">
                                        <Field label="Date of birth" name="date_of_birth" type="date" value={form.date_of_birth} onChange={handleChange} />
                                        <Field label="Marriage date" name="anniversary_date" type="date" value={form.anniversary_date} onChange={handleChange} />
                                    </div>
                                    <Field label="Place of marriage" name="place_of_birth" value={form.place_of_birth} onChange={handleChange} placeholder="City, country" />
                                    <Field label="Occupation" name="occupation" value={form.occupation} onChange={handleChange} placeholder="Occupation (optional)" />
                                    <Field label="Notes / bio" name="bio_notes" value={form.bio_notes} onChange={handleChange} placeholder="Optional notes" />
                                </>
                            )}

                            {addType === 'child' && (
                                <>
                                    {!form.link_existing && <>
                                    <Field
                                        label="Date of birth (optional / approximate)"
                                        name="date_of_birth"
                                        type="date"
                                        value={form.date_of_birth}
                                        onChange={handleChange}
                                        max={todayIsoDate()}
                                    />
                                    <SelectField label="Date precision" name="date_of_birth_precision" value={form.date_of_birth_precision} onChange={handleChange} options={[
                                        { value: 'exact', label: 'Exact date' }, { value: 'year', label: 'Year only' }, { value: 'approximate', label: 'Approximate' }, { value: 'unknown', label: 'Unknown' },
                                    ]} />
                                    <label className="flex items-center gap-2 text-xs text-gray-600"><input type="checkbox" name="date_of_birth_approximate" checked={form.date_of_birth_approximate} onChange={handleChange} /> Date is approximate</label>
                                    <div className="grid grid-cols-2 gap-3">
                                        <Field label="Place of birth" name="place_of_birth" value={form.place_of_birth} onChange={handleChange} placeholder="City, country" />
                                        <Field label="Anniversary date" name="anniversary_date" type="date" value={form.anniversary_date} onChange={handleChange} />
                                    </div>
                                    </>}
                                    <SelectField label={form.second_parent_id ? 'Relationship to both parents' : 'Relationship to this parent'} name="child_relationship" value={form.child_relationship || 'biological'} onChange={handleChange} options={PARENT_RELATIONSHIP_OPTIONS} />
                                    {(form.child_relationship === 'other') && <Field label="Relationship label" name="relationship_label" value={form.relationship_label || ''} onChange={handleChange} placeholder="Describe relationship" />}
                                    {!form.link_existing && <>
                                    <Field label="Current location" name="current_location" value={form.current_location} onChange={handleChange} placeholder="Current address" />
                                    <Field label="School / college" name="school_college" value={form.school_college} onChange={handleChange} placeholder="School or college name" />
                                    <div className="grid grid-cols-2 gap-3">
                                        <Field label="Qualification" name="qualification" value={form.qualification} onChange={handleChange} placeholder="Highest qualification" />
                                        <Field label="Study location" name="study_location" value={form.study_location} onChange={handleChange} placeholder="Study location" />
                                    </div>
                                    </>}
                                </>
                            )}

                            {addType === 'member' && (
                                <>
                                    <div className="grid grid-cols-2 gap-3">
                                        <Field label="Date of birth" name="date_of_birth" type="date" value={form.date_of_birth} onChange={handleChange} />
                                        <Field label="Anniversary date" name="anniversary_date" type="date" value={form.anniversary_date} onChange={handleChange} />
                                    </div>
                                    <Field label="Place of birth" name="place_of_birth" value={form.place_of_birth} onChange={handleChange} placeholder="City, country" />
                                    <Field label="Occupation" name="occupation" value={form.occupation} onChange={handleChange} placeholder="Occupation (optional)" />
                                    <Field label="Notes / bio" name="bio_notes" value={form.bio_notes} onChange={handleChange} placeholder="Optional notes" />
                                </>
                            )}

                            {privacyFields && (
                                <>
                                    <SelectField
                                        label="Profile visibility"
                                        name="profile_visibility"
                                        value={form.profile_visibility}
                                        onChange={handleChange}
                                        options={VISIBILITY_OPTIONS}
                                    />
                                    <ToggleField
                                        label="Hide sensitive details"
                                        description="Hide private information from other members"
                                        name="hide_sensitive_details"
                                        checked={form.hide_sensitive_details}
                                        onChange={handleChange}
                                    />
                                </>
                            )}

                            {error && (
                                <p className="text-sm font-semibold text-red-500 bg-red-50 dark:bg-red-500/10 rounded-xl px-4 py-3">{error}</p>
                            )}
                        </form>
                    )}
                </div>

                {step === 'form' && (
                    <div className="px-6 py-4 border-t border-gray-100 dark:border-brand-darkBorder space-y-3">
                        {(dobBlock || error) && (
                            <p className="text-sm font-semibold text-red-600 bg-red-50 dark:bg-red-500/10 rounded-xl px-4 py-3">
                                {dobBlock || error}
                            </p>
                        )}
                        <div className="flex gap-3">
                            <button
                                type="button"
                                onClick={onClose}
                                className="flex-1 py-3.5 rounded-2xl font-bold text-gray-500 bg-gray-100 dark:bg-brand-darkBg text-sm uppercase tracking-wider"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                form="tree-add-form"
                                disabled={loading || Boolean(dobBlock)}
                                className="flex-1 py-3.5 rounded-2xl font-bold text-white bg-brand-orange text-sm uppercase tracking-wider disabled:opacity-50"
                            >
                                {loading ? loadingLabel : 'Save'}
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

export default TreeNodeAddModal;
