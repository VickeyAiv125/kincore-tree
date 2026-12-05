export const TREE_WEBVIEW_TOKEN_KEY = 'kincore_tree_webview_token';

export const getTreeWebviewToken = () => {
    const isWebview = window.location.pathname.includes('/family-tree/webview');
    if (isWebview) {
        try {
            return window.sessionStorage.getItem(TREE_WEBVIEW_TOKEN_KEY);
        } catch {
            return null;
        }
    }
    return window.localStorage.getItem('token');
};

export const getTreeWebviewContext = () => {
    const urlParams = new URLSearchParams(window.location.search);
    const pathParts = window.location.pathname.split('/').filter(Boolean);
    const webviewIdx = pathParts.indexOf('webview');
    const spaceId = webviewIdx >= 0
        ? pathParts[webviewIdx + 1]
        : (window.localStorage.getItem('currentFamilySpaceId')
            || window.localStorage.getItem('selected_family_id')
            || null);
    const isAppView = urlParams.get('view') === 'app' || webviewIdx >= 0;

    return { isAppView, spaceId, token: getTreeWebviewToken(), appQuery: 'view=app' };
};

export const treeWebviewHomePath = (spaceId) =>
    `/family-tree/webview/${spaceId}?view=app`;

export const treeWebviewFormPath = (spaceId, formSlug) =>
    `/family-tree/webview/${spaceId}/${formSlug}?view=app`;

export const navigateAfterTreeFormSave = (navigate, spaceId) => {
    if (spaceId) {
        navigate(treeWebviewHomePath(spaceId));
        return;
    }
    navigate('/owner/family-tree');
};
