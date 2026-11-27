import type { ReactNode } from "react";
import type { LegalSection } from "../../../../shared/legal.ts";
import { legalBlockId } from "../../../../shared/public-routes.ts";
import { usePublicAvailability } from "../../shared/publicAvailability.ts";
import { useLanguage } from "../../shared/language.ts";

/** "### " opens a subheading, consecutive "- " lines form a list, "\n" is a line break. */
function renderParagraphs(paragraphs: string[]): ReactNode[] {
  const nodes: ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) nodes.push(<ul key={`list-${nodes.length}`}>{list.map((item, i) => <li key={i}>{item}</li>)}</ul>);
    list = [];
  };
  paragraphs.forEach((paragraph, index) => {
    if (paragraph.startsWith("- ")) return void list.push(paragraph.slice(2));
    flush();
    nodes.push(paragraph.startsWith("### ")
      ? <h3 key={index}>{paragraph.slice(4)}</h3>
      : <p key={index}>{paragraph}</p>);
  });
  flush();
  return nodes;
}

/** "## " lines split a legal page into parts (one block each). */
function splitBlocks(paragraphs: string[]) {
  const blocks: { title: string | null; paragraphs: string[] }[] = [{ title: null, paragraphs: [] }];
  for (const paragraph of paragraphs)
    if (paragraph.startsWith("## ")) blocks.push({ title: paragraph.slice(3), paragraphs: [] });
    else blocks.at(-1)!.paragraphs.push(paragraph);
  return blocks;
}

/** Block ids come from the French text so links stay the same in every language. */
function LegalPage({ page, source, lang }: { page: LegalSection; source: LegalSection; lang: string }) {
  const blocks = splitBlocks(page.paragraphs);
  const ids = splitBlocks(source.paragraphs).map((block, index) =>
    index ? legalBlockId(source.id, block.title!) : `${source.id}-haut`);
  return (
    <div className={`view view--legal${blocks.length === 1 ? " view--centered" : ""}`} id={page.id} data-title={`${page.title}, Anivaya`} lang={lang}>
      {blocks.map((block, index) => (
        <section
          key={index}
          id={ids[index]}
          className={`section section--legal${index ? "" : " section--tight-top"}`}
        >
          <div className="wrap legal">
            {index ? <h2>{block.title}</h2> : <h1>{page.title}</h1>}
            {renderParagraphs(block.paragraphs)}
          </div>
        </section>
      ))}
    </div>
  );
}

/** One independent view per legal page; French remains the fallback language. */
export default function LegalPages() {
  const { legal: content } = usePublicAvailability();
  const [language] = useLanguage();
  if (!content) return null;
  const translated = language === "en" ? content.translations?.en : undefined;
  return <>
    {content.sections.map(page => (
      <LegalPage
        key={page.id}
        source={page}
        page={translated?.find(t => t.id === page.id) || page}
        lang={translated ? language : "fr"}
      />
    ))}
  </>;
}
