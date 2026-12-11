import { isStyle, type Detection, type ReplySession, type Style, type Target } from '../shared/types.js';

export function sessionFrom(postId: string, defaultStyle: Style, value?: unknown): ReplySession {
  const empty = { postId, style: defaultStyle, opinion: '', draft: '', manualContext: '', updatedAt: 0 };
  if (!value || typeof value !== 'object' || !('postId' in value) || value.postId !== postId) return empty;
  return {
    ...empty,
    style: 'style' in value && isStyle(value.style) ? value.style : defaultStyle,
    opinion: 'opinion' in value && typeof value.opinion === 'string' ? value.opinion : '',
    draft: 'draft' in value && typeof value.draft === 'string' ? value.draft : '',
    manualContext: 'manualContext' in value && typeof value.manualContext === 'string' ? value.manualContext : '',
    updatedAt: 'updatedAt' in value && typeof value.updatedAt === 'number' ? value.updatedAt : 0
  };
}

export function sameTarget(a: Target | null, b: Target | null): boolean {
  return Boolean(a && b && a.tabId === b.tabId && a.windowId === b.windowId && a.postId === b.postId);
}

export function generationBlocker({
  busy, onPost, opinion, hasContext, detection
}: {
  busy: boolean;
  onPost: boolean;
  opinion: string;
  hasContext: boolean;
  detection: Detection;
}): string {
  if (busy) return 'Wait for the current action to finish.';
  if (!onPost) return 'Return to this draft’s X post to generate.';
  if (!opinion.trim()) return 'Enter your opinion to enable Generate draft.';
  if (hasContext) return '';
  if (detection.post?.truncated) return 'Expand the post on X or enter the full post text manually above.';
  if (detection.state === 'loading') return 'Waiting for post text. You can enter it manually above.';
  if (detection.state === 'disconnected') {
    return 'Refresh the X tab to connect the extension, or enter the post text manually above.';
  }
  return 'The extension couldn’t read this post. Enter the post text manually above to continue.';
}
