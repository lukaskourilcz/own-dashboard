/**
 * The CV template: the layout of the owner's Google Docs CV, measured from its PDF export (A4, 2 cm side margins,
 * the header slots, the bar, dash bullets, dates flush right, a justified summary). These are layout facts, not
 * content. Positions are in pt from the top-left corner of the page. Roboto and Fira Sans (google/fonts) stand in for
 * Helvetica Neue and Trebuchet MS; the letter-spacing per text role makes every line break where Google Docs breaks
 * it, and the line boxes keep Google's Helvetica Neue and Trebuchet MS metrics, so no line moves vertically.
 */

export type CvFace = "roboto-300" | "roboto-400" | "roboto-700" | "fira-600";

/** A4 as react-pdf draws it. */
export const PAGE_WIDTH = 595.28;
export const PAGE_HEIGHT = 841.89;
export const MARGIN_TOP = 36;
export const COLUMN_LEFT = 56.7;
export const COLUMN_RIGHT = 538.6;
export const COLUMN_WIDTH = 481.9;
/** The bottom margin: a line box may end here at the latest. */
export const PAGE_BOTTOM = 805.89;
/** The body starts below the header. */
export const FLOW_TOP = 149.72;

export const CV_COLORS = {
  ink: "#000000",
  navy: "#2C3E50",
  grey: "#999999",
  heading: "#7EA9B9",
  link: "#1155CC",
  bar: "#76A5AF",
} as const;

export type CvTextStyle = { face: CvFace; size: number; letterSpacingEm: number; color: string };

const style = (face: CvFace, size: number, letterSpacingEm: number, color: string): CvTextStyle => ({ face, size, letterSpacingEm, color });

/**
 * Letter-spacing in em per text role. The wrapping roles (light body text, skills) are fitted so Roboto and Fira Sans
 * break every line where Google Docs breaks it. The one-line roles (header, job and school lines, dates) are fitted
 * by least squares on the word advances of the Google Docs PDF, so their words and right-aligned starts land where
 * the original puts them: Roboto Bold letters run narrower than Helvetica Neue Bold, its digits wider.
 */
export const LETTER_SPACING = {
  light: -0.006,
  regular: 0.018,
  skillLabel: 0.02,
  fira: 0.015,
  name: 0.013,
  headline: 0.028,
  contact: 0.002,
  email: -0.021,
  profileLink: -0.0145,
  website: 0.03,
  entry: 0.027,
  entryPlace: 0.034,
  dates: -0.011,
} as const;

export const BODY_SIZE = 8.5;
export const HEADING_SIZE = 12;

export const TEXT_STYLES = {
  name: style("fira-600", 16, LETTER_SPACING.name, CV_COLORS.ink),
  headline: style("roboto-700", 11, LETTER_SPACING.headline, CV_COLORS.ink),
  contact: style("roboto-300", 10, LETTER_SPACING.contact, CV_COLORS.ink),
  contactLink: style("roboto-300", 10, LETTER_SPACING.email, CV_COLORS.link),
  profileLink: style("roboto-300", 9, LETTER_SPACING.profileLink, CV_COLORS.link),
  website: style("roboto-700", 10, LETTER_SPACING.website, CV_COLORS.link),
  summary: style("roboto-300", BODY_SIZE, LETTER_SPACING.light, CV_COLORS.ink),
  entry: style("roboto-700", BODY_SIZE, LETTER_SPACING.entry, CV_COLORS.navy),
  entryPlace: style("roboto-700", BODY_SIZE, LETTER_SPACING.entryPlace, CV_COLORS.grey),
  entryDates: style("roboto-700", BODY_SIZE, LETTER_SPACING.dates, CV_COLORS.navy),
  bullet: style("roboto-300", BODY_SIZE, LETTER_SPACING.light, CV_COLORS.navy),
  schoolTitle: style("roboto-700", BODY_SIZE, LETTER_SPACING.entry, CV_COLORS.navy),
  schoolDates: style("roboto-700", BODY_SIZE, LETTER_SPACING.dates, CV_COLORS.ink),
  schoolText: style("roboto-300", BODY_SIZE, LETTER_SPACING.light, CV_COLORS.ink),
} as const;

export const headingStyle = (size = HEADING_SIZE) => style("fira-600", size, LETTER_SPACING.fira, CV_COLORS.heading);
export const skillLabelStyle = (size = BODY_SIZE) => style("roboto-700", size, LETTER_SPACING.skillLabel, CV_COLORS.navy);
export const skillItemsStyle = (size = BODY_SIZE) => style("roboto-400", size, LETTER_SPACING.regular, CV_COLORS.navy);

/**
 * Google Docs single spacing: a line box is (ascent + descent) x size of the original font, the baseline sits
 * ascent x size below the box top, and a larger line height adds its extra below the line.
 */
export const LINE_METRICS = {
  roboto: { box: 1.26025, baseline: 0.97314 },
  fira: { box: 1.16113, baseline: 0.93896 },
} as const;
export const metricsOf = (face: CvFace) => (face === "fira-600" ? LINE_METRICS.fira : LINE_METRICS.roboto);
/** The 8.5 pt body line box, the unit of "room for N more lines". */
export const BODY_LINE_BOX = LINE_METRICS.roboto.box * BODY_SIZE;

/**
 * The header slots as the Google Docs PDF places them. The doc lines its contacts up with spaces, so the phone and
 * each row of the right column start at their own x; GitHub's start moves 0.26 pt with the headline, this is the middle.
 */
export const HEADER = {
  photo: { x: 56.7, y: 36, w: 107.11, h: 104.97 },
  name: { x: 195.17, baseline: 51.57 },
  headline: [{ x: 194.33, baseline: 76.95 }, { x: 194.33, baseline: 92.89 }],
  email: { x: 194.33, baseline: 118.84 },
  phone: { x: 192.39, baseline: 139.63 },
  leftSlotWidth: 158,
  bar: { x: 357.56, y: 32, w: 15.75, h: 116.25, stripe: 7.875, softEnd: 0.75 },
  linkedinIcon: { x: 380.7, y: 41.25, size: 15 },
  githubIcon: { x: 380.7, y: 66.25, size: 15 },
  linkedin: { x: 408.83, baseline: 51.57 },
  github: { x: 409.35, baseline: 76.95 },
  location: { x: 408.5, baseline: 118.84 },
  website: { x: 409.58, baseline: 139.63 },
  rightSlotWidth: 129.6,
} as const;

/** Underlines of links: 1 pt in the link colour, its top 0.25 pt below the baseline. */
export const UNDERLINE = { offset: 0.25, thickness: 1 };

/** Space before and after each block; the gap between two blocks is the larger of the two. */
export const SPACING = {
  paragraph: { before: 12, after: 12 },
  heading: { before: 10, after: 0 },
  job: { before: 5, after: 0 },
  bullet: { before: 0, after: 0 },
  schoolFirst: { before: 5, after: 0 },
  school: { before: 0, after: 0 },
  schoolText: { before: 0, after: 0 },
  skills: { before: 10, after: 10 },
} as const;

export const BULLET = { dashX: 74.7, textX: 92.7, width: COLUMN_RIGHT - 92.7, dash: "-" };

/** The job line: "organisation:", 4.72 pt, role, 7.08 pt, "|", 7.08 pt, location; the gaps of the original. */
export const JOB_GAPS = { afterColon: 4.72, beforeBar: 7.08, afterBar: 7.08 };
/** Less room than this between the left part of a job or school line and its dates counts as running into them. */
export const DATES_MIN_GAP = 7;

/** The page count every original has. */
export const TARGET_PAGES = 1;
