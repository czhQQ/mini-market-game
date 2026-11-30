/** Translate a render's text and accessible labels, never IDs, input values or user content. */
export function translateMarkup(markup: string, t: (text: string) => string): string {
  const template = document.createElement('template');
  template.innerHTML = markup;
  const walker = document.createTreeWalker(
    template.content,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
  );
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const element = node instanceof Element ? node : node.parentElement;
    if (element?.closest('[translate="no"], kbd, code, script, style')) continue;
    if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim())
      node.textContent = t(node.textContent);
    if (node instanceof Element)
      for (const attribute of ['aria-label', 'aria-valuetext', 'title', 'placeholder']) {
        const value = node.getAttribute(attribute);
        if (value && value !== 'you@example.com') node.setAttribute(attribute, t(value));
      }
  }
  return template.innerHTML;
}
