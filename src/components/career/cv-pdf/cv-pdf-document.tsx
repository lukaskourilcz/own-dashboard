import { Document, Image, Link, Page, Text, View } from "@react-pdf/renderer";
import type { CvLayout, CvMeasurer, CvTextItem } from "@/lib/cv-layout/layout";
import { CV_FONT_FACES } from "./fonts";

/** Storage key of the photo or an icon, mapped to a `data:` URL. A key without an entry draws nothing. */
export type CvAssets = Record<string, string>;
export type CvPdfMeta = { title: string; author: string; subject?: string; language: "en" | "cs" };

/** react-pdf would wrap a line whose width rounds a hair over its box; 2 pt of slack keeps every line whole. */
const WIDTH_SLACK = 2;

function TextItem({ item, measurer }: { item: CvTextItem; measurer: Pick<CvMeasurer, "ascent"> }) {
  const style = {
    position: "absolute" as const,
    left: item.x,
    // react-pdf puts the baseline one ascent below the top of the text box.
    top: item.baseline - measurer.ascent(item.face) * item.size,
    width: item.width + WIDTH_SLACK,
    ...CV_FONT_FACES[item.face],
    fontSize: item.size,
    letterSpacing: item.letterSpacingEm * item.size,
    color: item.color,
    textDecoration: "none" as const,
  };
  if (item.href) {
    return (
      <Link src={item.href} style={style}>
        {item.text}
      </Link>
    );
  }
  return <Text style={style}>{item.text}</Text>;
}

/**
 * Draws a finished `CvLayout`: every line, rectangle and image at its absolute place. All decisions about where
 * things go were made by `layoutCv`; this only paints them, so the preview, the download and the fit status agree.
 */
export function CvPdfDocument({ layout, assets, meta, measurer }: { layout: CvLayout; assets: CvAssets; meta: CvPdfMeta; measurer: Pick<CvMeasurer, "ascent"> }) {
  return (
    <Document title={meta.title} author={meta.author} subject={meta.subject} language={meta.language} creator="" producer="">
      {layout.pages.map((page, pageIndex) => (
        <Page key={pageIndex} size="A4" style={{ padding: 0, backgroundColor: "#FFFFFF" }}>
          {page.items.map((item, index) => {
            if (item.kind === "text") return <TextItem key={index} item={item} measurer={measurer} />;
            if (item.kind === "rect") {
              return (
                <View
                  key={index}
                  style={{ position: "absolute", left: item.x, top: item.y, width: item.w, height: item.h, backgroundColor: item.color, opacity: item.opacity }}
                />
              );
            }
            const src = assets[item.storageKey];
            if (!src) return null;
            return (
              // react-pdf's Image is a PDF drawing, not an HTML <img>; there is no alt text to give.
              // eslint-disable-next-line jsx-a11y/alt-text
              <Image key={index} src={src} style={{ position: "absolute", left: item.x, top: item.y, width: item.w, height: item.h, objectFit: item.fit }} />
            );
          })}
        </Page>
      ))}
    </Document>
  );
}
