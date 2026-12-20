'use client';

import React from 'react';

interface InlineToken {
  type: 'text' | 'bold' | 'code' | 'italic';
  value: string;
}

function tokenizeInline(text: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: text.slice(lastIndex, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push({ type: 'bold', value: raw.slice(2, -2) });
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push({ type: 'code', value: raw.slice(1, -1) });
    } else if (raw.startsWith('*') && raw.endsWith('*')) {
      tokens.push({ type: 'italic', value: raw.slice(1, -1) });
    } else {
      tokens.push({ type: 'text', value: raw });
    }
    lastIndex = match.index + raw.length;
  }

  if (lastIndex < text.length) {
    tokens.push({ type: 'text', value: text.slice(lastIndex) });
  }
  return tokens;
}

function renderInline(text: string, keyPrefix: string): React.ReactNode {
  return tokenizeInline(text).map((tok, i) => {
    const key = `${keyPrefix}-${i}`;
    switch (tok.type) {
      case 'bold':
        return (
          <strong key={key} className="font-semibold text-[var(--tv-text)]">
            {tok.value}
          </strong>
        );
      case 'code':
        return (
          <code
            key={key}
            className="rounded-md border border-[var(--tv-border)] bg-[var(--tv-surface-elevated)] px-1.5 py-[1px] font-mono text-[11px] font-medium text-[var(--tv-gold)]"
          >
            {tok.value}
          </code>
        );
      case 'italic':
        return (
          <em key={key} className="italic opacity-90">
            {tok.value}
          </em>
        );
      default:
        return <React.Fragment key={key}>{tok.value}</React.Fragment>;
    }
  });
}

interface ParsedBlock {
  type: 'paragraph' | 'bullet' | 'numbered';
  text: string;
  indent: number;
  order?: string;
}

interface ParsedSection {
  heading: string | null;
  kind: 'summary' | 'steps' | 'detail' | 'other';
  blocks: ParsedBlock[];
}

function classifyHeading(heading: string): ParsedSection['kind'] {
  const lower = heading.toLowerCase();
  if (lower.includes('kesimpulan') || lower.includes('ringkasan') || lower.includes('summary') || lower.includes('tldr')) {
    return 'summary';
  }
  if (
    lower.includes('langkah') ||
    lower.includes('saran') ||
    lower.includes('rekomendasi') ||
    lower.includes('action')
  ) {
    return 'steps';
  }
  if (lower.includes('penjabaran') || lower.includes('detail') || lower.includes('analisis')) {
    return 'detail';
  }
  return 'other';
}

function parseMarkdownSections(content: string): ParsedSection[] {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const sections: ParsedSection[] = [];
  let current: ParsedSection = { heading: null, kind: 'other', blocks: [] };

  const pushCurrent = () => {
    if (current.heading !== null || current.blocks.length > 0) {
      sections.push(current);
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // Heading: ## or ### or ####
    const headingMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      pushCurrent();
      const headingText = headingMatch[1].replace(/\*\*/g, '').trim();
      current = {
        heading: headingText,
        kind: classifyHeading(headingText),
        blocks: [],
      };
      continue;
    }

    // Leading spaces for nested list detection
    const leadingSpaces = rawLine.match(/^(\s*)/)?.[1].length ?? 0;
    const indent = leadingSpaces >= 2 ? 1 : 0;

    // Bullet item (- or *)
    const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      current.blocks.push({
        type: 'bullet',
        text: bulletMatch[1].trim(),
        indent,
      });
      continue;
    }

    // Numbered item (1. / 2.)
    const numMatch = trimmed.match(/^(\d+)[.)]\s+(.+)$/);
    if (numMatch) {
      current.blocks.push({
        type: 'numbered',
        text: numMatch[2].trim(),
        indent,
        order: numMatch[1],
      });
      continue;
    }

    // Horizontal rule skip
    if (/^---+$/.test(trimmed)) continue;

    current.blocks.push({
      type: 'paragraph',
      text: trimmed,
      indent: 0,
    });
  }

  pushCurrent();
  return sections;
}

function renderBlocks(blocks: ParsedBlock[], sectionKey: string) {
  return (
    <div className="space-y-1.5">
      {blocks.map((block, idx) => {
        const key = `${sectionKey}-b-${idx}`;
        if (block.type === 'bullet') {
          return (
            <div
              key={key}
              className={`flex items-start gap-2 text-[12px] leading-[1.58] text-[var(--tv-text)]/92 ${
                block.indent > 0 ? 'pl-4' : ''
              }`}
            >
              <span
                className={`mt-[7px] shrink-0 rounded-full ${
                  block.indent > 0
                    ? 'h-1 w-1 bg-[var(--tv-muted)]'
                    : 'h-1.5 w-1.5 bg-[var(--tv-accent)]'
                }`}
              />
              <span className="min-w-0 flex-1">{renderInline(block.text, key)}</span>
            </div>
          );
        }

        if (block.type === 'numbered') {
          return (
            <div
              key={key}
              className={`flex items-start gap-2 text-[12px] leading-[1.58] text-[var(--tv-text)]/92 ${
                block.indent > 0 ? 'pl-4' : ''
              }`}
            >
              <span className="mt-[1px] inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-md bg-[var(--tv-accent)]/15 px-1 font-mono text-[10px] font-semibold text-[var(--tv-accent)] tabular-nums">
                {block.order}
              </span>
              <span className="min-w-0 flex-1">{renderInline(block.text, key)}</span>
            </div>
          );
        }

        return (
          <p key={key} className="text-[12px] leading-[1.6] text-[var(--tv-text)]/92">
            {renderInline(block.text, key)}
          </p>
        );
      })}
    </div>
  );
}

export interface BuddyMarkdownProps {
  content: string;
}

export function BuddyMarkdown({ content }: BuddyMarkdownProps) {
  const sections = parseMarkdownSections(content);

  return (
    <div className="space-y-3">
      {sections.map((section, sIdx) => {
        const key = `sec-${sIdx}`;

        if (section.kind === 'summary') {
          return (
            <div
              key={key}
              className="rounded-xl border border-[var(--tv-gold)]/35 bg-[var(--tv-gold)]/10 px-3 py-2.5"
            >
              <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold tracking-wide text-[var(--tv-gold)] uppercase">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--tv-gold)]" />
                {section.heading ?? 'Kesimpulan'}
              </div>
              {renderBlocks(section.blocks, key)}
            </div>
          );
        }

        if (section.kind === 'steps') {
          return (
            <div
              key={key}
              className="rounded-xl border border-[var(--tv-accent)]/35 bg-[var(--tv-accent)]/10 px-3 py-2.5"
            >
              <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold tracking-wide text-[var(--tv-accent)] uppercase">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--tv-accent)]" />
                {section.heading ?? 'Langkah Disarankan'}
              </div>
              {renderBlocks(section.blocks, key)}
            </div>
          );
        }

        return (
          <div key={key} className={sIdx > 0 ? 'pt-0.5' : ''}>
            {section.heading && (
              <h4 className="font-serif-editorial mb-1.5 border-b border-[var(--tv-border)] pb-1 text-[12.5px] font-semibold text-[var(--tv-text)]">
                {section.heading}
              </h4>
            )}
            {renderBlocks(section.blocks, key)}
          </div>
        );
      })}
    </div>
  );
}
