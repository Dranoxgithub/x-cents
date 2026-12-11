export const styles = ['succinct', 'conversational', 'technical', 'thoughtful', 'witty'] as const;
export type Style = typeof styles[number];
export const isStyle = (value: unknown): value is Style => styles.some(style => style === value);

export type Route = { id: string; url: string; authorHandle: string };
export type PostContext = Route & {
  text: string;
  quotedText?: string;
  hasMedia: boolean;
  truncated?: boolean;
  extractedAt: number;
};
export type ReplySession = {
  postId: string;
  opinion: string;
  style: Style;
  draft: string;
  manualContext: string;
  updatedAt: number;
};
export type DraftRequest = { post: PostContext; opinion: string; style: Style };
export interface LLMProvider {
  prepare(request: DraftRequest): Promise<{ prompt: string; destination: string }>;
}
export type Settings = { destination: string; defaultStyle: Style };
export type Detection = {
  state: 'loading' | 'unavailable' | 'no-text' | 'found' | 'other' | 'disconnected';
  post?: PostContext;
};
export type Result = { ok: true } | { ok: false; error: string };
export type Target = { tabId: number; windowId: number; postId: string };

export const chatHome = 'https://chatgpt.com/';
export function chatDestination(input: string): string {
  const url = new URL(input.trim() || chatHome);
  if (url.origin !== 'https://chatgpt.com' || url.username || url.password) {
    throw new Error('Enter an HTTPS URL on chatgpt.com.');
  }
  return url.href;
}

export function postRoute(input: string, base?: string): Route | null {
  try {
    const url = new URL(input, base);
    if (url.origin !== 'https://x.com' || url.username || url.password) return null;
    const match = url.pathname.match(/^\/(?:([A-Za-z0-9_]+)\/status|i\/web\/status)\/(\d+)\/?$/);
    if (!match) return null;
    const [, handle, id] = match;
    return {
      id,
      authorHandle: handle ? '@' + handle : '',
      url: handle ? `https://x.com/${handle}/status/${id}` : `https://x.com/i/web/status/${id}`
    };
  } catch {
    return null;
  }
}
