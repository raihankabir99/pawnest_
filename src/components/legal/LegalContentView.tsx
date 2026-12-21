import { parseSafeMarkdownBlocks } from '../../lib/legalPolicies.mjs';

interface Props {
  content: string;
  dir: 'ltr' | 'rtl';
}

/**
 * Renders safe, structured legal policy Markdown using plain React elements.
 * Deliberately avoids raw HTML injection sinks so admin-authored policy text
 * can never inject raw HTML or scripts.
 */
export default function LegalContentView({ content, dir }: Props) {
  const blocks = parseSafeMarkdownBlocks(content);
  if (blocks.length === 0) return null;

  return (
    <div dir={dir} className="space-y-4 text-start text-[13.5px] leading-[1.85] text-ink/90 sm:text-[14.5px]">
      {blocks.map((block, index) => {
        if (block.type === 'h2') {
          return (
            <h2
              key={index}
              className="mt-7 border-b border-hairline pb-2 text-[18px] font-bold leading-snug text-emerald first:mt-0 sm:text-[20px]"
            >
              {block.text}
            </h2>
          );
        }
        if (block.type === 'h3') {
          return (
            <h3 key={index} className="mt-5 text-[15px] font-bold leading-snug text-emerald sm:text-[16px]">
              {block.text}
            </h3>
          );
        }
        if (block.type === 'ul') {
          return (
            <ul key={index} className="list-disc space-y-1.5 ps-5 text-stone">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx}>{item}</li>
              ))}
            </ul>
          );
        }
        return (
          <p key={index} className="whitespace-pre-line text-stone">
            {block.text}
          </p>
        );
      })}
    </div>
  );
}
