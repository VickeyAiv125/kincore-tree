const english = {
    'tree.focusTree': 'Focus Tree',
    'tree.branchSubtree': 'Branch Subtree',
    'tree.globalOverview': 'Global Overview',
    'tree.expandParents': 'Expand parents',
    'tree.collapseParents': 'Collapse parents',
    'tree.expandDescendants': 'Expand descendants',
    'tree.collapseDescendants': 'Collapse descendants',
    'tree.branch': 'Branch',
    'tree.allBranches': 'All branches',
    'tree.unassignedBranch': 'Unassigned members',
    'tree.noBranchMembers': 'No members are assigned to this branch.',
    'tree.members': 'Members',
    'tree.generations': 'Generations',
    'tree.openBranch': 'Open branch',
    'tree.pageOf': ({ page, pages }) => `Page ${page} of ${pages}`,
    'tree.fullView': 'Full View',
    'tree.directLineage': 'Direct Lineage',
    'tree.birthdays': 'Birthdays',
    'tree.upcomingBirthdays': 'Upcoming birthdays',
    'tree.birthdayHorizon': 'Birthdays over the next 12 months',
    'tree.noUpcomingBirthdays': 'No upcoming birthdays in the next year.',
    'tree.birthdayToday': 'Today',
    'tree.birthdayTomorrow': 'Tomorrow',
    'tree.birthdayInDays': ({ days }) => `In ${days} days`,
    'tree.addChild': 'Add Child',
    'tree.age': ({ age }) => `${age} y/o`,
    'tree.directLineageLabel': 'Direct Lineage',
    'tree.menu': 'Tree menu',
    'tree.filters': 'Filter members',
    'tree.close': 'Close',
    'tree.searchMembers': 'Search members',
    'tree.centerTree': 'Center tree',
    'tree.allMembers': 'All members',
    'tree.living': 'Living',
    'tree.deceased': 'Deceased',
    'tree.noFilterMatches': 'No members match this filter.',
    'tree.clearFilter': 'Clear filter',
    'tree.viewFullList': 'View full member list',
    'tree.memberDirectory': 'Family member list',
    'tree.directoryHint': 'Browse and find people in this family tree',
    'tree.directoryLoadError': 'Could not load family members',
    'tree.loadingMembers': 'Loading members…',
    'tree.noMembersFound': 'No members found',
    'tree.memberName': 'Name',
    'tree.gender': 'Gender',
    'tree.status': 'Status',
    'tree.viewMember': 'View',
    'tree.unknown': 'Unknown',
    'tree.previousPage': 'Previous page',
    'tree.nextPage': 'Next page',
    'tree.linkedMembers': 'Linked family accounts',
};

const chinese = {
    'tree.focusTree': '焦点家谱',
    'tree.branchSubtree': '分支家谱',
    'tree.globalOverview': '全局总览',
    'tree.expandParents': '展开上一代',
    'tree.collapseParents': '收起上一代',
    'tree.expandDescendants': '展开后代',
    'tree.collapseDescendants': '收起后代',
    'tree.branch': '分支',
    'tree.allBranches': '所有分支',
    'tree.unassignedBranch': '未分配分支的成员',
    'tree.noBranchMembers': '此分支尚未分配成员。',
    'tree.members': '成员',
    'tree.generations': '代',
    'tree.openBranch': '打开分支',
    'tree.pageOf': ({ page, pages }) => `第 ${page} / ${pages} 页`,
    'tree.fullView': '完整视图',
    'tree.directLineage': '直系血统',
    'tree.birthdays': '生日',
    'tree.upcomingBirthdays': '即将到来的生日',
    'tree.birthdayHorizon': '未来 12 个月的生日',
    'tree.noUpcomingBirthdays': '未来一年没有生日。',
    'tree.birthdayToday': '今天',
    'tree.birthdayTomorrow': '明天',
    'tree.birthdayInDays': ({ days }) => `${days} 天后`,
    'tree.addChild': '添加孩子',
    'tree.age': ({ age }) => `${age} 岁`,
    'tree.directLineageLabel': '直系血统',
    'tree.menu': '家谱菜单',
    'tree.filters': '筛选成员',
    'tree.close': '关闭',
    'tree.searchMembers': '搜索成员',
    'tree.centerTree': '居中显示家谱',
    'tree.allMembers': '全部成员',
    'tree.living': '在世',
    'tree.deceased': '已故',
    'tree.noFilterMatches': '没有符合筛选条件的成员。',
    'tree.clearFilter': '清除筛选',
    'tree.viewFullList': '查看完整成员列表',
    'tree.memberDirectory': '家族成员列表',
    'tree.directoryHint': '浏览并查找家谱中的成员',
    'tree.directoryLoadError': '无法加载家族成员',
    'tree.loadingMembers': '正在加载成员…',
    'tree.noMembersFound': '未找到成员',
    'tree.memberName': '姓名',
    'tree.gender': '性别',
    'tree.status': '状态',
    'tree.viewMember': '查看',
    'tree.unknown': '未知',
    'tree.previousPage': '上一页',
    'tree.nextPage': '下一页',
    'tree.linkedMembers': '已关联的家族账号',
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
