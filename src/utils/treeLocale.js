const english = {
    'tree.fullView': 'Full View',
    'tree.directLineage': 'Direct Lineage',
    'tree.birthdays': 'Birthdays',
    'tree.addChild': 'Add Child',
    'tree.age': ({ age }) => `${age} y/o`,
    'tree.directLineageLabel': 'Direct Lineage',
};

const chinese = {
    'tree.fullView': '完整视图',
    'tree.directLineage': '直系血统',
    'tree.birthdays': '生日',
    'tree.addChild': '添加孩子',
    'tree.age': ({ age }) => `${age} 岁`,
    'tree.directLineageLabel': '直系血统',
    'relationship.stepParent': '继父/继母',
    'relationship.biological.father': '生父',
    'relationship.biological.mother': '生母',
    'relationship.biological.parent': '亲生父母',
    'relationship.adoptive.father': '养父',
    'relationship.adoptive.mother': '养母',
    'relationship.adoptive.parent': '养父母',
    'relationship.step-parent.father': '继父',
    'relationship.step-parent.mother': '继母',
    'relationship.step-parent.parent': '继父母',
    'relationship.foster.father': '寄养父亲',
    'relationship.foster.mother': '寄养母亲',
    'relationship.foster.parent': '寄养父母',
    'relationship.guardian.father': '监护人（父亲）',
    'relationship.guardian.mother': '监护人（母亲）',
    'relationship.guardian.parent': '监护人',
    'relationship.unknown.father': '未知关系（父亲）',
    'relationship.unknown.mother': '未知关系（母亲）',
    'relationship.unknown.parent': '未知关系',
};

export const getTreeLanguage = () => {
    const requested = new URLSearchParams(window.location.search).get('lang');
    return (requested || navigator.language || 'en').toLowerCase().startsWith('zh')
        ? 'zh'
        : 'en';
};

export const treeText = (key, values = {}) => {
    const value = getTreeLanguage() === 'zh' ? chinese[key] : english[key];
    if (typeof value === 'function') return value(values);
    return value || values.fallback || key;
};

export const formatParentRelationship = (type) => {
    const [kind, relation, role] = String(type || '').toLowerCase().split(':');
    if (kind !== 'parent' || !relation) return '';
    const resolvedRole = role || 'parent';
    if (getTreeLanguage() === 'zh') {
        return chinese[`relationship.${relation}.${resolvedRole}`] || '';
    }
    const kindNames = {
        biological: 'Biological', adoptive: 'Adoptive',
        'step-parent': 'Step-parent', foster: 'Foster',
        guardian: 'Guardian', unknown: 'Unknown',
    };
    const roleNames = { father: 'Father', mother: 'Mother', parent: 'Parent' };
    return [kindNames[relation], roleNames[resolvedRole] || ''].filter(Boolean).join(' ');
};
