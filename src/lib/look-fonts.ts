import type { FontStyle } from "../../convex/lib/look";

/**
 * The lettering behind each font style, for the two places that draw:
 * pictures (a browser canvas) and flyers (a PDF).
 *
 * "Clean" and "Classic" use fonts every browser and every PDF already has.
 * The other three use open-licence fonts served from /fonts.
 */

export type Face = {
  /** The name the font is registered under in the browser and in the PDF. */
  family: string;
  weight: 400 | 600 | 700;
  /** Present when the font has to be loaded; absent for built-in ones. */
  file?: string;
  /** What a canvas falls back to until (or unless) the file loads. */
  fallback: string;
  /** The built-in PDF font used when there is no file. */
  pdfBuiltIn?: string;
};

export type LookFonts = { heading: Face; body: Face; bodyBold: Face; upperHeadings: boolean };

const SANS = '"Helvetica Neue", Helvetica, Arial, sans-serif';
const SERIF = 'Georgia, "Times New Roman", Times, serif';

const helvetica: Face = { family: "Helvetica", weight: 400, fallback: SANS, pdfBuiltIn: "Helvetica" };
const helveticaBold: Face = { family: "Helvetica", weight: 700, fallback: SANS, pdfBuiltIn: "Helvetica-Bold" };
const times: Face = { family: "Times", weight: 400, fallback: SERIF, pdfBuiltIn: "Times-Roman" };
const timesBold: Face = { family: "Times", weight: 700, fallback: SERIF, pdfBuiltIn: "Times-Bold" };
const lato: Face = { family: "EV Lato", weight: 400, file: "/fonts/lato-latin-400-normal.woff", fallback: SANS };
const latoBold: Face = { family: "EV Lato", weight: 700, file: "/fonts/lato-latin-700-normal.woff", fallback: SANS };
const montserrat: Face = { family: "EV Montserrat", weight: 400, file: "/fonts/montserrat-latin-400-normal.woff", fallback: SANS };
const montserratBold: Face = { family: "EV Montserrat", weight: 700, file: "/fonts/montserrat-latin-700-normal.woff", fallback: SANS };
const playfair: Face = { family: "EV Playfair", weight: 700, file: "/fonts/playfair-display-latin-700-normal.woff", fallback: SERIF };
const oswald: Face = { family: "EV Oswald", weight: 600, file: "/fonts/oswald-latin-600-normal.woff", fallback: SANS };

export const LOOK_FONTS: Record<FontStyle, LookFonts> = {
  clean: { heading: helveticaBold, body: helvetica, bodyBold: helveticaBold, upperHeadings: false },
  classic: { heading: timesBold, body: times, bodyBold: timesBold, upperHeadings: false },
  elegant: { heading: playfair, body: lato, bodyBold: latoBold, upperHeadings: false },
  modern: { heading: montserratBold, body: montserrat, bodyBold: montserratBold, upperHeadings: false },
  bold: { heading: oswald, body: lato, bodyBold: latoBold, upperHeadings: true },
};

/** The CSS `font` shorthand for a canvas or an inline style. */
export function cssFont(face: Face, px: number): string {
  const family = face.file ? `"${face.family}", ${face.fallback}` : face.fallback;
  return `${face.weight} ${px}px ${family}`;
}

const loading = new Map<string, Promise<void>>();

/**
 * Make sure a style's fonts are ready to draw with in the browser. Never
 * rejects: a font that will not load leaves the fallback in place.
 */
export async function loadLookFonts(style: FontStyle): Promise<void> {
  if (typeof document === "undefined" || typeof FontFace === "undefined") return;
  const fonts = LOOK_FONTS[style];
  await Promise.all(
    [fonts.heading, fonts.body, fonts.bodyBold].map((face) => {
      if (!face.file) return Promise.resolve();
      const key = `${face.family}-${face.weight}`;
      let pending = loading.get(key);
      if (!pending) {
        pending = new FontFace(face.family, `url(${face.file})`, { weight: String(face.weight) })
          .load()
          .then((loaded) => {
            document.fonts.add(loaded);
          })
          .catch(() => {
            loading.delete(key);
          });
        loading.set(key, pending);
      }
      return pending;
    }),
  );
}
