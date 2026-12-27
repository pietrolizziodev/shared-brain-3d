export const $ = (s) => document.querySelector(s);

/** Text always goes in as text: a note, or a colleague's file, can contain anything. */
export function el(tag, props = {}, ...children) {
  const { data, style, ...rest } = props, e = Object.assign(document.createElement(tag), rest);
  Object.assign(e.dataset, data);
  if (style) for (const k in style) e.style.setProperty(k, style[k]);
  e.append(...children.filter((c) => c != null));
  return e;
}
export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

export function download(blob, name) {
  const link = el('a', { href: URL.createObjectURL(blob), download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
