import type { CSSProperties } from "react";

// Shape and stroke settings for the "Shop by Category" cards. They are delivered
// inside the `categoryImages` customization blob, alongside the
// `<category name> -> image url` entries, so these keys are reserved.

export const CATEGORY_CARD_SHAPES = [
  "rounded-rect",
  "circle",
  "squircle",
  "arch",
] as const;

export const CATEGORY_CARD_BORDER_STYLES = [
  "solid",
  "dashed",
  "dotted",
  "double",
] as const;

export type CategoryCardShape = (typeof CATEGORY_CARD_SHAPES)[number];
export type CategoryCardBorderStyle =
  (typeof CATEGORY_CARD_BORDER_STYLES)[number];

export interface CategoryCardStyle {
  shape: CategoryCardShape;
  borderEnabled: boolean;
  borderColor: string;
  borderWidth: number;
  borderStyle: CategoryCardBorderStyle;
  ctaEnabled: boolean;
  ctaText: string;
  ctaStyle: "solid" | "outline" | "text";
  ctaPosition: "bottom" | "center";
  ctaBackground: string;
  ctaTextColor: string;
  ctaRadius: number;
  overlayEnabled: boolean;
  overlayColor: string;
  overlayOpacity: number;
}

/** `categoryImages` mixes styling keys with `<category name> -> image url` entries. */
export type CategoryImagesConfig = Partial<CategoryCardStyle> &
  Record<string, unknown>;

export const DEFAULT_CATEGORY_CARD_STYLE: CategoryCardStyle = {
  shape: "rounded-rect",
  borderEnabled: false,
  borderColor: "#c9a84c",
  borderWidth: 2,
  borderStyle: "solid",
  ctaEnabled: true,
  ctaText: "Shop now",
  ctaStyle: "solid",
  ctaPosition: "bottom",
  ctaBackground: "#ffffff",
  ctaTextColor: "#171717",
  ctaRadius: 999,
  overlayEnabled: true,
  overlayColor: "#1a0808",
  overlayOpacity: 68,
};

const MAX_BORDER_WIDTH = 12;
const normalizeBoundedNumber = (value: unknown, fallback: number, max: number) => {
  const parsed = typeof value === "string" ? parseFloat(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed)
    ? Math.min(Math.max(Math.round(parsed), 0), max)
    : fallback;
};

const HEX_COLOR = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const RGB_COLOR =
  /^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(?:,\s*(?:0|1|0?\.\d+)\s*)?\)$/i;

// The backend validates these too, but the editor's live preview pushes raw
// unsaved values straight into the page, so re-check before emitting CSS.
function normalizeBorderColor(
  value: unknown,
  fallback = DEFAULT_CATEGORY_CARD_STYLE.borderColor,
): string {
  if (typeof value !== "string") return fallback;
  const color = value.trim();
  if (!color) return fallback;
  if (color.toLowerCase() === "transparent") return "transparent";
  if (HEX_COLOR.test(color)) return color.toLowerCase();
  if (RGB_COLOR.test(color)) return color.replace(/\s+/g, "");
  return fallback;
}

function normalizeBorderWidth(value: unknown): number {
  const width = typeof value === "string" ? parseFloat(value) : value;
  if (typeof width !== "number" || !Number.isFinite(width)) {
    return DEFAULT_CATEGORY_CARD_STYLE.borderWidth;
  }
  return Math.min(Math.max(Math.round(width * 10) / 10, 0), MAX_BORDER_WIDTH);
}

export function resolveCategoryCardStyle(
  categoryImages: CategoryImagesConfig | null | undefined,
): CategoryCardStyle {
  const raw =
    categoryImages && typeof categoryImages === "object" ? categoryImages : {};

  return {
    shape: CATEGORY_CARD_SHAPES.includes(raw.shape as CategoryCardShape)
      ? (raw.shape as CategoryCardShape)
      : DEFAULT_CATEGORY_CARD_STYLE.shape,
    borderEnabled: raw.borderEnabled === true || (raw.borderEnabled as unknown) === "true",
    borderColor: normalizeBorderColor(raw.borderColor),
    borderWidth: normalizeBorderWidth(raw.borderWidth),
    borderStyle: CATEGORY_CARD_BORDER_STYLES.includes(
      raw.borderStyle as CategoryCardBorderStyle,
    )
      ? (raw.borderStyle as CategoryCardBorderStyle)
      : DEFAULT_CATEGORY_CARD_STYLE.borderStyle,
    ctaEnabled: raw.ctaEnabled === false || (raw.ctaEnabled as unknown) === "false" ? false : true,
    ctaText: typeof raw.ctaText === "string" && raw.ctaText.trim() ? raw.ctaText.trim().slice(0, 32) : DEFAULT_CATEGORY_CARD_STYLE.ctaText,
    ctaStyle: ["solid", "outline", "text"].includes(String(raw.ctaStyle)) ? raw.ctaStyle as CategoryCardStyle["ctaStyle"] : DEFAULT_CATEGORY_CARD_STYLE.ctaStyle,
    ctaPosition: ["bottom", "center"].includes(String(raw.ctaPosition)) ? raw.ctaPosition as CategoryCardStyle["ctaPosition"] : DEFAULT_CATEGORY_CARD_STYLE.ctaPosition,
    ctaBackground: normalizeBorderColor(raw.ctaBackground, DEFAULT_CATEGORY_CARD_STYLE.ctaBackground),
    ctaTextColor: normalizeBorderColor(raw.ctaTextColor, DEFAULT_CATEGORY_CARD_STYLE.ctaTextColor),
    ctaRadius: normalizeBoundedNumber(raw.ctaRadius, DEFAULT_CATEGORY_CARD_STYLE.ctaRadius, 999),
    overlayEnabled: raw.overlayEnabled === false || (raw.overlayEnabled as unknown) === "false" ? false : true,
    overlayColor: normalizeBorderColor(raw.overlayColor, DEFAULT_CATEGORY_CARD_STYLE.overlayColor),
    overlayOpacity: normalizeBoundedNumber(raw.overlayOpacity, DEFAULT_CATEGORY_CARD_STYLE.overlayOpacity, 100),
  };
}

/**
 * The stroke is applied through custom properties on the grid so every shape
 * variant in page.css inherits it without duplicating a rule per shape.
 */
export function categoryCardStyleVars(
  style: CategoryCardStyle,
): CSSProperties | undefined {
  return {
    "--category-card-border-width": `${style.borderEnabled ? style.borderWidth : 0}px`,
    "--category-card-border-style": style.borderStyle,
    "--category-card-border-color": style.borderColor,
    "--category-cta-bg": style.ctaBackground,
    "--category-cta-color": style.ctaTextColor,
    "--category-cta-radius": `${style.ctaRadius}px`,
    "--category-overlay-color": style.overlayColor,
    "--category-overlay-opacity": `${style.overlayEnabled ? style.overlayOpacity : 0}%`,
  } as CSSProperties;
}
