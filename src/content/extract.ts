import { postRoute, type PostContext, type Route } from '../shared/types.js';

const articleSelector = 'article, [role="article"]';
const quoteSelector = '[data-testid="quoteTweet"], [data-testid="quoteTweetContainer"], [data-testid="card.wrapper"], [role="link"]:not(a)';
const textSelector = '[data-testid="tweetText"]';
const textFallback = '[lang][dir]';
const postMetadata = '[data-testid="User-Name"], [data-testid="socialContext"], [role="group"]';

export function visible(element: Element): boolean {
  return !element.closest('[hidden], [aria-hidden="true"], [inert]') &&
    (!element.getClientRects || element.getClientRects().length > 0);
}

function primaryPart(element: Element, article: Element): boolean {
  const quote = element.closest(quoteSelector);
  return element.closest(articleSelector) === article && (!quote || !article.contains(quote));
}

function hasContainerWithin(element: Element, selector: string, boundary: Element): boolean {
  const container = element.closest(selector);
  return container !== null && container !== boundary && boundary.contains(container);
}

function identityLinks(article: Element): string[] {
  const links = [...article.querySelectorAll<HTMLAnchorElement>('a[href]')]
    .filter(link => primaryPart(link, article) && visible(link) &&
      !hasContainerWithin(link, `${textSelector}, ${textFallback}, [data-testid="socialContext"]`, article));
  const direct: string[] = [];
  const actions: string[] = [];
  for (const link of links) {
    const href = link.getAttribute('href') ?? '';
    const status = postRoute(href, 'https://x.com/');
    if (status) {
      // Detail pages can render the timestamp as a regular anchor outside User-Name.
      direct.push(status.id);
      continue;
    }
    // The metrics link can be the only permalink rendered on the detail article.
    const action = postRoute(href.replace(/\/(?:analytics|(?:photo|video)\/\d+)\/?(?=[?#]|$)/, ''),
      'https://x.com/');
    if (action) actions.push(action.id);
  }
  const explicit = article.getAttribute('data-tweet-id') ?? article.getAttribute('data-status-id');
  if (explicit && /^\d+$/.test(explicit)) direct.push(explicit);
  return [...new Set([...direct, ...actions])];
}

export function findPost(scope: ParentNode, route: Route): Element | null {
  const candidates = [...scope.querySelectorAll(articleSelector)].filter(article => {
    if (!visible(article) || article.parentElement?.closest(articleSelector) ||
        article.closest('[role="dialog"]')) return false;
    const identities = identityLinks(article);
    return identities.length === 1 && identities[0] === route.id;
  });
  return candidates.length === 1 ? candidates[0] : null;
}

export function extractPost(article: Element, route: Route): PostContext {
  const own = (selector: string) =>
    [...article.querySelectorAll<HTMLElement>(selector)].filter(element =>
      primaryPart(element, article) && visible(element));
  const labeledText = own(textSelector).filter(element => (!element.parentElement || !hasContainerWithin(element.parentElement, textSelector, article)));
  const semanticText = own(textFallback).filter(element => !element.matches('a, time') &&
    !hasContainerWithin(element, postMetadata, article) &&
    (!element.parentElement || !hasContainerWithin(element.parentElement, textFallback, article)));
  const texts = labeledText.length ? labeledText : semanticText.length === 1 ? semanticText : [];
  const quoted = [...article.querySelectorAll<HTMLElement>(textSelector)].find(element =>
    !primaryPart(element, article) && visible(element));
  const author = own('[data-testid="User-Name"] a[href]')
    .map(element => element.getAttribute('href')?.match(/^\/([A-Za-z0-9_]+)\/?$/)?.[1])
    .find(Boolean);
  const truncated = own('[data-testid="tweet-text-show-more-link"], button, [role="button"], a')
    .some(element => element.matches('[data-testid="tweet-text-show-more-link"]') ||
      /^show more$/i.test(readText(element)));
  return {
    ...route,
    authorHandle: author ? '@' + author : route.authorHandle,
    text: texts.map(readText).filter(Boolean).join('\n'),
    quotedText: quoted ? readText(quoted) : undefined,
    hasMedia: own('[data-testid="tweetPhoto"], [data-testid="videoPlayer"], video').length > 0,
    truncated,
    extractedAt: Date.now()
  };
}

function readText(element: HTMLElement): string {
  // innerText omits hidden DOM text and preserves rendered line breaks.
  return (element.innerText ?? element.textContent ?? '').trim();
}

