/*
  Christian Larsen, 2026
  "PRTF structure"
  prtf-edit.model.ts
*/

/**
 * Represents any possible parsed DDS element type for a printer file.
 */
export type PrtfElement =
  | PrtfFile
  | PrtfRecord
  | PrtfAttribute
  | PrtfField
  | PrtfConstant;

/**
 * Represents a general DDS attribute (keyword) line. Stored as raw text (e.g. "SPACEA(1)
 * UNDERLINE") rather than split into individual keyword nodes — consumers grep this for the
 * specific keyword they care about.
 */
export interface PrtfAttribute {
  kind: 'attribute';
  lineIndex: number;
  lastLineIndex?: number;
  value: string;
  indicators?: PrtfIndicator[];
  /** Every physical source line that contributed to `indicators`, in order — every indicator-only
   * continuation line consumed before this one, then this line's own index last (indicator
   * continuation lines precede, rather than follow, the line they condition — see
   * resolveLineIndicators in the parser). Undefined when there are no indicators at all. Lets a
   * write-back command find exactly which lines to rewrite/remove without re-deriving the parser's
   * own accumulation logic. */
  indicatorLineIndices?: number[];
  /** Set on the wrapper 'attribute' element the parser emits per source line: the actual
   * keyword attribute(s) found on that line, later merged into the parent's own `attributes`. */
  attributes?: PrtfAttribute[];
};

/**
 * Represents an indicator (e.g., *IN01).
 */
export interface PrtfIndicator {
  active: boolean;
  number: number;
  /** Zero-based AND-group index, for elements conditioned by more than one OR'd group of
   * indicators (continued across lines) — see groupIndicatorsByCondition. */
  group?: number;
};

/**
 * Splits a flat, group-tagged indicator array back into its OR'd AND-groups, in group order.
 * Shared so downstream consumers (tree labels, tooltips) agree on the same grouping.
 * @param indicators - The element's indicators, possibly spanning several OR'd AND-groups
 */
export function groupIndicatorsByCondition(indicators?: PrtfIndicator[]): PrtfIndicator[][] {
  if (!indicators || indicators.length === 0) {return [];}

  const groups = new Map<number, PrtfIndicator[]>();
  for (const ind of indicators) {
    const key = ind.group ?? 0;
    const group = groups.get(key);
    if (group) {group.push(ind);} else {groups.set(key, [ind]);}
  };

  return [...groups.entries()].sort((a, b) => a[0] - b[0]).map(([, group]) => group);
};

/**
 * True when a constant's keyword-zone text (columns 45-80) is a quoted literal ('text' or
 * X'hex') rather than a bare system keyword invocation (DATE, TIME, PAGNBR, ...). Constants with
 * no quoted literal print a system-supplied value at run time — see "Constant fields in printer
 * files" in the DDS reference.
 * @param value - The raw (untrimmed-of-quotes) constant text
 */
export function isLiteralConstantValue(value: string): boolean {
  return value.startsWith("'") || /^X'/i.test(value);
};

/**
 * Approximate printed value for a bare system-keyword constant (DATE/TIME/PAGNBR — no quoted
 * literal), shared by the parser (to estimate "+n" relative-position chaining) and the preview
 * (as placeholder text) so the two stay in sync. Not exact — the real value depends on job
 * DATFMT/TIMFMT/EDTCDE at print time — just a representative stand-in, same spirit as the O/6
 * field placeholders.
 * @param attributeValue - One field/constant attribute's raw value text
 * @param dateSeparator - Character to place between DATE's day/month/year groups — defaults to
 *   the same '/' the configured date-separator format defaults to (see
 *   prtf-edit.utils/prtf-edit.date-format.ts); callers that only check this function's return
 *   value's definedness or length (not its actual characters) can safely omit it.
 */
export function systemKeywordPlaceholder(attributeValue: string, dateSeparator: string = '/'): string | undefined {
  const upper = attributeValue.toUpperCase();
  if (upper === 'DATE' || upper.startsWith('DATE(')) {return `DD${dateSeparator}DD${dateSeparator}DD`;};
  if (upper === 'TIME' || upper.startsWith('TIME(')) {return 'TT:TT:TT';};
  // 9999 (not a plausible "page 1"), matching RLU's own "fill with the widest possible value"
  // design-view convention — the page count never grows past 9999 anyway (see the PAGNBR
  // reference), so this doubles as the field's true worst case, not just an arbitrary choice.
  // PAGNBR takes no parameters of its own, so (unlike DATE/TIME's own `KEYWORD(` check) a bare
  // trailing space is what tolerates another keyword coded on the same line (e.g. "PAGNBR
  // EDTCDE(Y)") without over-matching an unrelated word that merely starts with "PAGNBR".
  if (upper === 'PAGNBR' || upper.startsWith('PAGNBR ')) {return '9999';};
  return undefined;
};

/**
 * Removes quotes from a constant's raw name for storage/length purposes — but only when it's
 * actually a quoted literal (a bare DDS system keyword like DATE/TIME/PAGNBR can be coded
 * unquoted in the same position).
 */
export function stripConstantQuotes(rawName: string): string {
  return rawName.length >= 2 && rawName.startsWith("'") && rawName.endsWith("'")
    ? rawName.slice(1, -1)
    : rawName;
};

/**
 * A constant's printed width — the same estimate the parser uses to chain "+n" relative
 * positions, also reused as the width lookup for "Fill to Width of...". A quoted literal's
 * unescaped length, or a recognized system keyword's placeholder width (DATE/TIME/PAGNBR),
 * falling back to the raw text's own length for anything else (e.g. a hex literal, or an
 * unrecognized system keyword) — an approximation, not an exact print-time value.
 * @param rawName - A constant's raw (still-quoted, if applicable) name/text
 */
export function constantPrintedWidth(rawName: string): number {
  const isLiteral = rawName === '' || isLiteralConstantValue(rawName);
  return isLiteral
    ? stripConstantQuotes(rawName).length
    : (systemKeywordPlaceholder(rawName)?.length ?? rawName.length);
};

/**
 * Extracts a field/constant/record's TEXT() keyword description, if present — pure DDS
 * documentation with no runtime effect, surfaced as a hover tooltip in the preview.
 * @param attributes - The element's own DDS attributes
 */
export function findTextKeyword(attributes: PrtfAttribute[] | undefined): string | undefined {
  for (const attr of attributes ?? []) {
    const match = attr.value.match(/\bTEXT\(\s*'((?:[^']|'')*)'\s*\)/i);
    if (match) {return match[1].replace(/''/g, "'");};
  };
  return undefined;
};

/**
 * DDS printer-file keywords this extension doesn't understand yet — the AFPDS-only graphics/
 * resource surface the README's own "To Do" already calls out as out of scope for now. The
 * preview has no way to draw what these actually describe (a BOX/LINE shape, a barcode symbol, a
 * PAGSEG/OVERLAY resource, an AFPRSC reference, explicit AFP POSITIONing) — silently rendering the
 * record as if they weren't there would be misleading rather than merely incomplete, the same
 * reasoning RLU itself acts on when it refuses to lay out a record like this at all ("Formato de
 * Registro AFPDS").
 */
export const UNSUPPORTED_AFPDS_KEYWORDS = ['AFPRSC', 'BOX', 'LINE', 'GDF', 'OVERLAY', 'PAGSEG', 'POSITION', 'BARCODE'] as const;

/**
 * Which of UNSUPPORTED_AFPDS_KEYWORDS (if any) appear among one element's own attributes, in
 * UNSUPPORTED_AFPDS_KEYWORDS's own order. Every one of these keywords always takes a parenthesized
 * parameter in real DDS, so matching "KEYWORD(" (word-boundary aware, same convention as the
 * parser's own SKIPB/SPACEB matching) is enough to avoid a false hit on an unrelated word that
 * merely starts with the same letters.
 */
function findUnsupportedAfpdsKeywords(attributes: PrtfAttribute[] | undefined): string[] {
  return UNSUPPORTED_AFPDS_KEYWORDS.filter(keyword => {
    const pattern = new RegExp(`(?:\\b|(?<=\\d))${keyword}\\(`, 'i');
    return (attributes ?? []).some(attr => pattern.test(attr.value));
  });
};

/**
 * Every unsupported AFPDS keyword (see UNSUPPORTED_AFPDS_KEYWORDS) used anywhere in one record
 * format — its own attributes plus every one of its fields' and constants' — so the preview can
 * warn once per record instead of silently mis-rendering (or simply omitting) whatever those
 * keywords were meant to draw. De-duplicated, in UNSUPPORTED_AFPDS_KEYWORDS's own order.
 * @param elements - The full parsed document (ExtensionState.lastPrtfElements)
 * @param recordName - The record format to scan
 */
export function findUnsupportedAfpdsKeywordsInRecord(elements: PrtfElement[], recordName: string): string[] {
  const record = elements.find((el): el is PrtfRecord => el.kind === 'record' && el.name === recordName);
  if (!record) {return [];};

  const attributeSets: (PrtfAttribute[] | undefined)[] = [record.attributes];
  for (const el of elements) {
    if ((el.kind === 'field' || el.kind === 'constant') && el.recordname === recordName) {
      attributeSets.push(el.attributes);
    };
  };

  const found = new Set<string>();
  for (const attrs of attributeSets) {
    for (const keyword of findUnsupportedAfpdsKeywords(attrs)) {found.add(keyword);};
  };
  return UNSUPPORTED_AFPDS_KEYWORDS.filter(keyword => found.has(keyword));
};

// ELEMENT-SPECIFIC INTERFACES

/** DDS File element */
export interface PrtfFile {
  kind: 'file';
  lineIndex: number;
  attributes?: PrtfAttribute[];
  children?: PrtfElement[];
};

/** DDS Record element */
export interface PrtfRecord {
  kind: 'record';
  name: string;
  lineIndex: number;
  endIndex?: number;
  children?: PrtfElement[];
  attributes?: PrtfAttribute[];
};

/**
 * DDS Field element. Unlike DSPF, a printer file field has no input/hidden usage — position 38
 * (Usage) is only ever blank/O (output) or P (program-to-system: a field that never prints, only
 * feeds another keyword's parameter at runtime, e.g. AFPRSC's resource-name).
 */
export interface PrtfField {
  kind: 'field';
  name: string;
  type?: string;
  length?: number;
  decimals?: number;
  usage: string;
  programToSystem: boolean;
  /** Absolute line (row), resolved from either an explicit Line entry or "blank = same row as the
   * preceding field/constant in this record". Undefined when the record uses SPACE/SKIP-driven
   * flow positioning instead of explicit Line/Position (no line number given at all). */
  row?: number;
  /** Absolute column, resolved the same way — a "+n" Position entry is n spaces after the end of
   * the preceding field/constant. */
  column?: number;
  /** How `row` was resolved: 'explicit' from an actual Line entry (or blank-row inheritance
   * within an explicit-mode record); 'flow' from simulating this record's SPACEB/SPACEA/SKIPB/
   * SKIPA keywords (no Line anywhere in the record — see resolveFlowModePositions in the parser).
   * Undefined when `row` itself is still unresolved. The two modes are mutually exclusive per
   * record format (see prtf-edit.validation.ts) — this lets consumers that only care about real
   * compile errors (the validator) tell them apart from each other. */
  positionSource?: 'explicit' | 'flow';
  referenced?: boolean;
  /** For a referenced field: what its own length/type/decimals columns change from the field it
   * refers to (see RefOverrides). Undefined when they're all blank. */
  refOverrides?: RefOverrides;
  /** For a referenced field, where its type/length/decimals come from: 'resolved' from the field
   * it refers to (see resolveReferencedField), 'defined' entirely in its own columns, or 'pending'
   * while still unknown. Undefined for any other field. */
  reference?: 'resolved' | 'defined' | 'pending';
  /** For a referenced field: the field/file/library its type/length/decimals are borrowed from,
   * parsed from its REFFLD() keyword (or, absent one, its own name in an R-flagged field). */
  refTarget?: { fieldName: string; file?: string; library?: string; recordFormat?: string };
  lineIndex: number;
  recordname: string;
  attributes?: PrtfAttribute[];
  indicators?: PrtfIndicator[];
  /** See the same field on PrtfAttribute. */
  indicatorLineIndices?: number[];
};

/**
 * What a referenced field's own columns change from the field it refers to, per the DDS reference:
 * a number in the length (positions 30-34) or decimal positions (36-37) replaces the referenced
 * value, +n/-n changes it by n, and a data type (35) replaces it. Blank keeps it.
 */
export interface RefOverrides {
  length?: number;
  lengthDelta?: number;
  decimals?: number;
  decimalsDelta?: number;
  type?: string;
};

/** DDS Constant element (unnamed field, or *NONE when POSITION keyword is used) */
export interface PrtfConstant {
  kind: 'constant';
  name: string;
  row: number;
  column: number;
  /** How `row` was resolved — see the same field on PrtfField. */
  positionSource?: 'explicit' | 'flow';
  lineIndex: number;
  lastLineIndex: number;
  recordname: string;
  attributes?: PrtfAttribute[];
  /** See the same field on PrtfAttribute. */
  indicatorLineIndices?: number[];
  indicators?: PrtfIndicator[];
};

