import React from 'react';

interface FormattedTextProps {
  text?: string | null;
  underlineClassName?: string;
}

interface TagSpec {
  open: string;
  close: string;
  kind: 'u' | 'b' | 'i';
  caseInsensitive: boolean;
}

const TAG_SPECS: TagSpec[] = [
  { open: '<u>', close: '</u>', kind: 'u', caseInsensitive: true },
  { open: '<b>', close: '</b>', kind: 'b', caseInsensitive: true },
  { open: '<strong>', close: '</strong>', kind: 'b', caseInsensitive: true },
  { open: '<i>', close: '</i>', kind: 'i', caseInsensitive: true },
  { open: '<em>', close: '</em>', kind: 'i', caseInsensitive: true },
  { open: '**', close: '**', kind: 'b', caseInsensitive: false },
];

function findClosingIndex(
  source: string,
  lowerSource: string,
  fromIndex: number,
  spec: TagSpec
): number {
  if (!spec.caseInsensitive) {
    // Para '**', exige caractere não-espaço logo após abertura e antes do fechamento
    if (fromIndex >= source.length || /\s/.test(source[fromIndex])) {
      return -1;
    }
    let searchPos = fromIndex;
    while (searchPos < source.length) {
      const idx = source.indexOf(spec.close, searchPos);
      if (idx === -1) return -1;
      const beforeClose = source[idx - 1];
      if (idx > fromIndex && beforeClose && !/\s/.test(beforeClose)) {
        const inner = source.slice(fromIndex, idx);
        if (!inner.includes('\n\n')) {
          return idx;
        }
      }
      searchPos = idx + spec.close.length;
    }
    return -1;
  }

  // Tags XML-like: suporta aninhamento da mesma tag (ex: <u>...<u>...</u>...</u>)
  let depth = 1;
  let cursor = fromIndex;
  while (cursor < lowerSource.length) {
    const nextOpen = lowerSource.indexOf(spec.open, cursor);
    const nextClose = lowerSource.indexOf(spec.close, cursor);

    if (nextClose === -1) return -1;

    if (nextOpen !== -1 && nextOpen < nextClose) {
      depth++;
      cursor = nextOpen + spec.open.length;
    } else {
      depth--;
      if (depth === 0) return nextClose;
      cursor = nextClose + spec.close.length;
    }
  }
  return -1;
}

function parseFormattedNodes(
  text: string,
  keyPrefix: string,
  underlineClassName: string
): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const lower = text.toLowerCase();
  let cursor = 0;
  let tokenIndex = 0;

  while (cursor < text.length) {
    let bestStart = -1;
    let bestClose = -1;
    let bestSpec: TagSpec | null = null;

    for (const spec of TAG_SPECS) {
      let searchFrom = cursor;
      while (searchFrom < text.length) {
        const idx = spec.caseInsensitive
          ? lower.indexOf(spec.open, searchFrom)
          : text.indexOf(spec.open, searchFrom);

        if (idx === -1) break;
        if (bestStart !== -1 && idx >= bestStart) break;

        const closeIdx = findClosingIndex(text, lower, idx + spec.open.length, spec);
        if (closeIdx !== -1) {
          bestStart = idx;
          bestClose = closeIdx;
          bestSpec = spec;
          break;
        }

        searchFrom = idx + spec.open.length;
      }
    }

    if (bestSpec === null || bestStart === -1 || bestClose === -1) {
      nodes.push(text.slice(cursor));
      break;
    }

    if (bestStart > cursor) {
      nodes.push(text.slice(cursor, bestStart));
    }

    const innerText = text.slice(bestStart + bestSpec.open.length, bestClose);
    const children = parseFormattedNodes(
      innerText,
      `${keyPrefix}-${tokenIndex}`,
      underlineClassName
    );
    const key = `${keyPrefix}-${tokenIndex++}`;

    if (bestSpec.kind === 'u') {
      nodes.push(
        <u key={key} className={underlineClassName}>
          {children}
        </u>
      );
    } else if (bestSpec.kind === 'b') {
      nodes.push(
        <strong key={key} className="font-bold text-white">
          {children}
        </strong>
      );
    } else {
      nodes.push(
        <em key={key} className="italic">
          {children}
        </em>
      );
    }

    cursor = bestClose + bestSpec.close.length;
  }

  return nodes;
}

/**
 * Renderiza texto de questões e comentários com suporte seguro (sem dangerouslySetInnerHTML)
 * a marcações de sublinhado (<u>...</u>), negrito (<b>...</b>, **...**) e itálico (<i>...</i>).
 */
export default function FormattedText({
  text,
  underlineClassName = 'underline decoration-yellow-400/90 decoration-2 underline-offset-4',
}: FormattedTextProps) {
  if (!text) return null;
  return <>{parseFormattedNodes(text, 'fmt', underlineClassName)}</>;
}
