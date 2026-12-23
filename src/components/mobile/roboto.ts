import localFont from "next/font/local";

/**
 * Alibaba's own type on its phone screens, which My AFFHAN and its Settings follow (the owner, 2026-10-15: the
 * fonts "perfect same as alibaba"). Measured from the owner's screenshots of m.alibaba.com, by ink width and
 * weight against Roboto drawn at the same scale: bold for the title (15.5px) and the name (17.5px), regular for
 * the rows and Sign out (15px). Only the pages that import it load it; the rest of the site keeps its own face.
 * The Supplier Centre is set in it too (2026-10-26, "alibaba style ... fonts ... bold"), with 500 for its lists.
 *
 * From our own file since 2026-12-23. Google now lists some of Roboto's alphabets at addresses carrying "&"
 * (fonts.gstatic.com/l/font?kit=…&skey=…), which next/font/google in Next 16.3.8 cannot read, so every build stopped
 * ("next/font/google queries have exactly one entry"). roboto-latin.woff2 is the file Google serves for Latin, the
 * only alphabet asked for before (fonts.gstatic.com/s/roboto/v51: the variable Roboto, one file for every weight;
 * SIL Open Font License 1.1, named inside the file).
 */
export const roboto = localFont({ src: "./roboto-latin.woff2", weight: "400 700", style: "normal", display: "swap" });
