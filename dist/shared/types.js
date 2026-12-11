export const styles = ['succinct', 'conversational', 'technical', 'thoughtful', 'witty'];
export const isStyle = (value) => styles.some(style => style === value);
export const chatHome = 'https://chatgpt.com/';
export function chatDestination(input) {
    const url = new URL(input.trim() || chatHome);
    if (url.origin !== 'https://chatgpt.com' || url.username || url.password) {
        throw new Error('Enter an HTTPS URL on chatgpt.com.');
    }
    return url.href;
}
export function postRoute(input, base) {
    try {
        const url = new URL(input, base);
        if (url.origin !== 'https://x.com' || url.username || url.password)
            return null;
        const match = url.pathname.match(/^\/(?:([A-Za-z0-9_]+)\/status|i\/web\/status)\/(\d+)\/?$/);
        if (!match)
            return null;
        const [, handle, id] = match;
        return {
            id,
            authorHandle: handle ? '@' + handle : '',
            url: handle ? `https://x.com/${handle}/status/${id}` : `https://x.com/i/web/status/${id}`
        };
    }
    catch {
        return null;
    }
}
