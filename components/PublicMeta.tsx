import { useLayoutEffect } from 'react';
import { canonicalUrl, jsonLdScriptBody, openGraph, publicOrigin, type PublicMetaModel } from '../lib/reach/publicMeta';

const MARK = 'data-msi-public-meta';

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  const selector = `meta[${attr}="${key}"][${MARK}="1"]`;
  let el = document.head.querySelector(selector);
  if (!(el instanceof HTMLMetaElement)) {
    const existing = document.head.querySelector(`meta[${attr}="${key}"]`);
    if (existing instanceof HTMLMetaElement) el = existing;
  }
  if (!(el instanceof HTMLMetaElement)) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute(MARK, '1');
  el.setAttribute('content', content);
}

/** Client-side title, description, canonical, and Open Graph for public routes. */
export default function PublicMeta({ meta }: { meta: PublicMetaModel }) {
  const jsonKey = meta.jsonLd ? jsonLdScriptBody(meta.jsonLd) : '';
  useLayoutEffect(() => {
    const origin = publicOrigin(window.location.origin);
    document.documentElement.dataset.msiPublicMeta = '1';
    document.title = meta.title;
    upsertMeta('name', 'description', meta.description);
    const canonicalHref = canonicalUrl(meta.canonicalPath, origin);
    let canonical = document.head.querySelector(`link[rel="canonical"][${MARK}="1"]`);
    if (!(canonical instanceof HTMLLinkElement)) {
      const existing = document.head.querySelector('link[rel="canonical"]');
      if (existing instanceof HTMLLinkElement) canonical = existing;
    }
    if (!(canonical instanceof HTMLLinkElement)) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute(MARK, '1');
    canonical.setAttribute('href', canonicalHref);
    for (const tag of openGraph(meta, origin)) upsertMeta('property', tag.property, tag.content);
    document.querySelectorAll('script[type="application/ld+json"]').forEach((node) => node.remove());
    if (meta.jsonLd) {
      const script = document.createElement('script');
      script.id = 'msi-public-jsonld';
      script.type = 'application/ld+json';
      script.textContent = jsonLdScriptBody({ ...meta.jsonLd, url: canonicalHref });
      document.head.appendChild(script);
    }
    return () => {
      delete document.documentElement.dataset.msiPublicMeta;
      document.head.querySelectorAll(`[${MARK}="1"]`).forEach((node) => node.remove());
      document.getElementById('msi-public-jsonld')?.remove();
    };
  }, [meta, jsonKey]);
  return null;
}
