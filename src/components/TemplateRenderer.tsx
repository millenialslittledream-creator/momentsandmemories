import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import type {
  EventsListColumnStyle,
  EventsListLayout,
  EviteTemplate,
  TemplateFieldLayout,
} from '@/data/eviteTemplates';
import { formatFieldValue } from '@/utils/templateRendering';

export interface PhotoOverlay {
  src: string;
  x: number;
  y: number;
  size: number;
  shape: 'circle' | 'square' | 'arch';
}

interface TemplateRendererProps {
  template: EviteTemplate;
  formData: Record<string, string>;
  className?: string;
  /** Per-field overrides (font/color/position), keyed by the field's
   * formKey, falling back to `field-${idx}` for fields without one
   * (e.g. static decorative text like the "&" in wed-multi). Merged on
   * top of the template's default field layout — never mutates it. */
  overrides?: Record<string, Partial<TemplateFieldLayout>>;
  photoOverlay?: PhotoOverlay | null;
  /** Editor-only. When true, text fields + the photo overlay become
   * selectable (click / double-click) and draggable with the pointer.
   * Read-only call sites (published evite, previews, gallery) omit this and
   * stay completely static — nothing below runs for them. */
  interactive?: boolean;
  /** Override key of the currently-selected field — gets a selection ring. */
  selectedKey?: string | null;
  /** Fired when a field is clicked / double-clicked (or null to deselect). */
  onSelectField?: (key: string | null) => void;
  /** Fired continuously while a field is dragged — absolute natural-px x/y. */
  onMoveField?: (key: string, x: number, y: number) => void;
  /** Fired continuously while the photo overlay is dragged. */
  onMovePhoto?: (x: number, y: number) => void;
}

function formatDateShort(yyyymmdd: string): string {
  if (!yyyymmdd) return '';
  const d = new Date(yyyymmdd + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return yyyymmdd;
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${mm}/${dd}/${d.getFullYear()}`;
}

function formatTime12h(hhmm: string): string {
  if (!hhmm) return '';
  const [hStr, mStr] = hhmm.split(':');
  const hh = Number(hStr);
  const mm = Number(mStr);
  if (Number.isNaN(hh) || Number.isNaN(mm)) return hhmm;
  const meridian = hh >= 12 ? 'PM' : 'AM';
  const h12 = hh % 12 || 12;
  return `${h12}:${mm.toString().padStart(2, '0')} ${meridian}`;
}

/**
 * Wrap `text` into multiple lines, each line at most `limit` characters
 * long, breaking at the nearest space boundary. Used by the events-list
 * venue renderer so long addresses cascade onto line 2, 3, 4… without
 * spilling past the right edge.
 */
function wrapAfter(text: string, limit: number): string {
  if (text.length <= limit) return text;
  const lines: string[] = [];
  let rest = text.trim();
  while (rest.length > limit) {
    // Prefer the last space at or before the limit.
    let breakIdx = rest.lastIndexOf(' ', limit);
    if (breakIdx <= 0) {
      // No space in the first `limit` chars — fall back to the first
      // space ANYWHERE after the limit. If there's no space at all,
      // dump what's left as a single line and bail.
      breakIdx = rest.indexOf(' ', limit);
      if (breakIdx <= 0) {
        lines.push(rest);
        return lines.join('\n');
      }
    }
    lines.push(rest.slice(0, breakIdx));
    rest = rest.slice(breakIdx + 1).trimStart();
  }
  if (rest) lines.push(rest);
  return lines.join('\n');
}

/**
 * Shrink-to-fit for single-line values whose length varies with the data.
 * A concept card's date column is drawn around the designer's own sample
 * ("22 JUNE 2026"); a longer month ("27 SEPTEMBER 2026") would otherwise run
 * straight through the divider beside it. `fitChars` is the widest the slot
 * can take, so anything longer is scaled down to fit instead of overflowing.
 */
type MeasurableTextStyle = Pick<
  TemplateFieldLayout,
  'fontFamily' | 'fontSize' | 'fontWeight' | 'fontStyle' | 'letterSpacing' | 'maxWidth' | 'textTransform'
> & Partial<Pick<TemplateFieldLayout, 'fitChars' | 'iconBefore' | 'iconSize' | 'iconGap'>>;

let measurementCanvas: HTMLCanvasElement | null = null;

function transformedText(style: MeasurableTextStyle, text: string): string {
  if (style.textTransform === 'uppercase') return text.toUpperCase();
  if (style.textTransform === 'lowercase') return text.toLowerCase();
  return text;
}

function measuredLineWidth(style: MeasurableTextStyle, text: string, fontSize: number): number {
  if (typeof document === 'undefined') return text.length * fontSize * 0.56;
  measurementCanvas ??= document.createElement('canvas');
  const context = measurementCanvas.getContext('2d');
  if (!context) return text.length * fontSize * 0.56;
  context.font = `${style.fontStyle || 'normal'} ${style.fontWeight || 400} ${fontSize}px "${style.fontFamily}"`;
  return context.measureText(text).width + Math.max(0, text.length - 1) * (style.letterSpacing || 0);
}

/**
 * Preserve the designer's sample size whenever the entered value fits, then
 * shrink only the values that would cross the field's measured text slot.
 * This makes long real names/venues safe without making normal values smaller
 * than the reference artwork.
 */
function fittedFontSize(
  field: MeasurableTextStyle & {
    x?: number;
    y?: number;
    align?: 'left' | 'center' | 'right';
    lineHeight?: number;
  },
  text: string,
  naturalWidth?: number,
  naturalHeight?: number,
): number {
  if (!text) return field.fontSize;
  const lines = transformedText(field, text).split('\n');
  let size = field.fontSize;

  if (field.fitChars) {
    const longest = Math.max(...lines.map((line) => line.length));
    if (longest > field.fitChars) size *= field.fitChars / longest;
  }

  if (field.maxWidth || (naturalWidth && field.x !== undefined)) {
    const iconWidth = field.iconBefore ? (field.iconSize ?? field.fontSize) + (field.iconGap ?? 12) : 0;
    const boundaryWidth = naturalWidth && field.x !== undefined
      ? field.align === 'center'
        ? Math.max(1, Math.min(field.x, naturalWidth - field.x) * 2)
        : field.align === 'right'
          ? Math.max(1, field.x)
          : Math.max(1, naturalWidth - field.x)
      : Number.POSITIVE_INFINITY;
    const availableWidth = Math.max(1, Math.min(field.maxWidth ?? boundaryWidth, boundaryWidth) - iconWidth);
    const renderedWidth = Math.max(...lines.map((line) => measuredLineWidth(field, line, size)));
    if (renderedWidth > availableWidth) size *= availableWidth / renderedWidth;
  }

  if (naturalHeight && field.y !== undefined && lines.length > 1) {
    const lineHeightRatio = field.lineHeight ? field.lineHeight / field.fontSize : 1.3;
    const availableHeight = Math.max(1, naturalHeight - field.y);
    const renderedHeight = lines.length * size * lineHeightRatio;
    if (renderedHeight > availableHeight) size *= availableHeight / renderedHeight;
  }

  return Math.min(field.fontSize, Math.max(6, size));
}

function fieldStyle(
  field: TemplateFieldLayout,
  naturalWidth: number,
  naturalHeight: number,
  text = ''
): CSSProperties {
  const leftPct = (field.x / naturalWidth) * 100;
  const topPct = (field.y / naturalHeight) * 100;
  const translateX =
    field.align === 'center' ? '-50%' : field.align === 'right' ? '-100%' : '0';
  const lineHeightRatio = field.lineHeight
    ? field.lineHeight / field.fontSize
    : 1.3;

  return {
    position: 'absolute',
    left: `${leftPct}%`,
    top: `${topPct}%`,
    transform: `translateX(${translateX})`,
    transformOrigin: 'top left',
    display: 'inline-flex',
    alignItems: 'center',
    gap: field.iconBefore
      ? `calc(${field.iconGap ?? 12} / ${naturalWidth} * 100cqi)`
      : undefined,
    fontFamily: `"${field.fontFamily}"`,
    fontWeight: field.fontWeight || 400,
    fontStyle: field.fontStyle || 'normal',
    color: field.color,
    fontSize: `calc(${fittedFontSize(field, text, naturalWidth, naturalHeight)} / ${naturalWidth} * 100cqi)`,
    lineHeight: lineHeightRatio,
    letterSpacing: field.letterSpacing
      ? `calc(${field.letterSpacing} / ${naturalWidth} * 100cqi)`
      : undefined,
    textAlign: field.align,
    textTransform: field.textTransform,
    fontVariantNumeric: field.liningNums ? 'lining-nums' : undefined,
    whiteSpace: 'pre',
    pointerEvents: 'none',
    maxWidth: field.maxWidth
      ? `calc(${field.maxWidth} / ${naturalWidth} * 100cqi)`
      : undefined,
  };
}

/**
 * Build the absolute-positioned style for a single piece of text inside
 * one sub-event row. `y` is the absolute Y in image pixels (sourced
 * from the row entry's nameY / dateTimeY / venueY).
 */
function eventColumnStyle(
  col: EventsListColumnStyle,
  y: number,
  naturalWidth: number,
  naturalHeight: number,
  text = ''
): CSSProperties {
  const leftPct = (col.x / naturalWidth) * 100;
  const topPct = (y / naturalHeight) * 100;
  const align = col.align ?? 'left';
  const translateX = align === 'center' ? '-50%' : align === 'right' ? '-100%' : '0';
  const lineHeightRatio = col.lineHeight ? col.lineHeight / col.fontSize : 1.3;

  return {
    position: 'absolute',
    left: `${leftPct}%`,
    top: `${topPct}%`,
    transform: `translateX(${translateX})`,
    transformOrigin: 'top left',
    fontFamily: `"${col.fontFamily}"`,
    fontWeight: col.fontWeight || 400,
    fontStyle: col.fontStyle || 'normal',
    color: col.color,
    fontSize: `calc(${fittedFontSize({ ...col, y }, text, naturalWidth, naturalHeight)} / ${naturalWidth} * 100cqi)`,
    lineHeight: lineHeightRatio,
    letterSpacing: col.letterSpacing
      ? `calc(${col.letterSpacing} / ${naturalWidth} * 100cqi)`
      : undefined,
    textAlign: align,
    textTransform: col.textTransform,
    whiteSpace: 'pre',
    pointerEvents: 'none',
    maxWidth: col.maxWidth
      ? `calc(${col.maxWidth} / ${naturalWidth} * 100cqi)`
      : undefined,
  };
}

function iconStyle(
  field: TemplateFieldLayout,
  naturalWidth: number
): CSSProperties {
  const size = field.iconSize ?? field.fontSize;
  return {
    fontFamily: '"Material Icons"',
    fontStyle: 'normal',
    fontWeight: 'normal',
    fontSize: `calc(${size} / ${naturalWidth} * 100cqi)`,
    color: field.iconColor || field.color,
    letterSpacing: 'normal',
    lineHeight: 1,
    flexShrink: 0,
  };
}

function photoOverlayStyle(overlay: PhotoOverlay, naturalWidth: number, naturalHeight: number): CSSProperties {
  const leftPct = (overlay.x / naturalWidth) * 100;
  const topPct = (overlay.y / naturalHeight) * 100;
  const sizePct = (overlay.size / naturalWidth) * 100;
  const clipPath =
    overlay.shape === 'circle'
      ? 'circle(50%)'
      : overlay.shape === 'arch'
      ? 'polygon(0% 100%, 0% 38%, 2% 28%, 6% 19%, 12% 12%, 19% 6%, 28% 2%, 38% 0%, 62% 0%, 72% 2%, 81% 6%, 88% 12%, 94% 19%, 98% 28%, 100% 38%, 100% 100%)'
      : undefined;
  return {
    position: 'absolute',
    left: `${leftPct}%`,
    top: `${topPct}%`,
    transform: 'translate(-50%, -50%)',
    width: `${sizePct}%`,
    aspectRatio: overlay.shape === 'arch' ? '4 / 5' : '1 / 1',
    objectFit: 'cover',
    clipPath,
    borderRadius: overlay.shape === 'circle' ? '50%' : undefined,
  };
}

export default function TemplateRenderer({
  template,
  formData,
  className,
  overrides,
  photoOverlay,
  interactive = false,
  selectedKey = null,
  onSelectField,
  onMoveField,
  onMovePhoto,
}: TemplateRendererProps) {
  const layout = template.layout;

  // ── Drag-to-move (editor only) ───────────────────────────────────
  // Measures the rendered container so screen-pixel deltas can be mapped
  // back into the template's natural pixel coordinate space.
  const containerRef = useRef<HTMLDivElement>(null);
  const [fontRevision, setFontRevision] = useState(0);
  const dragRef = useRef<{
    key: string;
    kind: 'field' | 'photo';
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
    moved: boolean;
    pointerId: number;
    el: HTMLElement;
  } | null>(null);

  const beginDrag = useCallback(
    (
      e: ReactPointerEvent<HTMLElement>,
      key: string,
      kind: 'field' | 'photo',
      startX: number,
      startY: number
    ) => {
      if (!interactive) return;
      e.preventDefault();
      e.stopPropagation(); // don't let the root's deselect handler fire
      if (kind === 'field') onSelectField?.(key);
      const el = e.currentTarget;
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* ignore — capture is best-effort */
      }
      dragRef.current = {
        key,
        kind,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startX,
        startY,
        moved: false,
        pointerId: e.pointerId,
        el,
      };
    },
    [interactive, onSelectField]
  );

  const onDragMove = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const drag = dragRef.current;
      if (!drag || !layout) return;
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect || rect.width === 0 || rect.height === 0) return;
      const dx = e.clientX - drag.startClientX;
      const dy = e.clientY - drag.startClientY;
      // Small threshold so a plain click selects without nudging the element.
      if (!drag.moved && Math.hypot(dx, dy) < 3) return;
      drag.moved = true;
      const nextX = Math.round(drag.startX + dx * (layout.naturalWidth / rect.width));
      const nextY = Math.round(drag.startY + dy * (layout.naturalHeight / rect.height));
      const x = Math.max(0, Math.min(layout.naturalWidth, nextX));
      const y = Math.max(0, Math.min(layout.naturalHeight, nextY));
      if (drag.kind === 'photo') onMovePhoto?.(x, y);
      else onMoveField?.(drag.key, x, y);
    },
    [layout, onMoveField, onMovePhoto]
  );

  const endDrag = useCallback(() => {
    const drag = dragRef.current;
    if (!drag) return;
    try {
      drag.el.releasePointerCapture(drag.pointerId);
    } catch {
      /* ignore */
    }
    dragRef.current = null;
  }, []);

  // Canvas text metrics become exact once the web fonts have loaded. Re-run
  // the fitting pass at that point so the final/public render uses the real
  // invitation typeface rather than fallback-font estimates.
  useEffect(() => {
    if (typeof document === 'undefined' || !document.fonts) return;
    let active = true;
    void document.fonts.ready.then(() => {
      if (active) setFontRevision((revision) => revision + 1);
    });
    return () => { active = false; };
  }, []);

  const fieldNodes = useMemo(() => {
    if (!layout) return null;
    // Older pre-wedding evites saved the honoree under celebrantName. Their
    // legacy cards now read brideName from the shared event form, so preserve
    // the printed name when rendering an already published evite.
    const displayData = template.eventType === 'bridetobe' && !formData.brideName && formData.celebrantName
      ? { ...formData, brideName: formData.celebrantName }
      : formData;
    return layout.fields.map((field, idx) => {
      const overrideKey = field.formKey ?? `field-${idx}`;
      const override = overrides?.[overrideKey];
      const effectiveField = override ? { ...field, ...override } : field;
      const text = formatFieldValue(effectiveField, displayData);
      if (!text && !effectiveField.iconBefore) return null;
      const key = field.formKey || field.text || `field-${idx}`;
      const baseStyle = fieldStyle(effectiveField, layout.naturalWidth, layout.naturalHeight, text);
      const isSelected = interactive && selectedKey === overrideKey;
      const style: CSSProperties = interactive
        ? {
            ...baseStyle,
            pointerEvents: 'auto',
            cursor: 'grab',
            touchAction: 'none',
            outline: isSelected ? '1.5px dashed rgba(156,176,146,0.95)' : undefined,
            outlineOffset: 3,
          }
        : baseStyle;
      return (
        <div
          key={`${key}-${idx}`}
          data-template-field={overrideKey}
          className={interactive ? 'evite-editable' : undefined}
          style={style}
          onPointerDown={
            interactive
              ? (e) => beginDrag(e, overrideKey, 'field', effectiveField.x, effectiveField.y)
              : undefined
          }
          onPointerMove={interactive ? onDragMove : undefined}
          onPointerUp={interactive ? endDrag : undefined}
          onDoubleClick={
            interactive
              ? (e) => {
                  e.stopPropagation();
                  onSelectField?.(overrideKey);
                }
              : undefined
          }
        >
          {effectiveField.iconBefore && (
            <span style={iconStyle(effectiveField, layout.naturalWidth)}>
              {effectiveField.iconBefore}
            </span>
          )}
          {text && <span>{text}</span>}
        </div>
      );
    });
  }, [layout, formData, template.eventType, overrides, interactive, selectedKey, beginDrag, onDragMove, endDrag, onSelectField, fontRevision]);

  // Dynamic events list. Row 0 is ALWAYS the main event (sourced from
  // the main form's eventDate / eventTime / timezone / venue, with its
  // name pulled from layout.eventsList.mainEventName, defaulting to
  // "Main Event"). Rows 1+ are sub-events the host added via the
  // Multiple Events toggle (sub_0_*, sub_1_*, ...). Capped at maxRows.
  const eventListNodes = useMemo<ReactNode>(() => {
    if (!layout?.eventsList) return null;
    const list: EventsListLayout = layout.eventsList;

    // Build the combined event list (main + sub) in order.
    type Row = { name: string; date: string; time: string; tz: string; venue: string };
    const events: Row[] = [];

    // Row 0 — main event from the main form
    const mainName = (list.mainEventName ?? 'Main Event').trim();
    const mainDate = formData['eventDate'] || '';
    const mainTime = formData['eventTime'] || '';
    const mainTz = formData['timezone'] || '';
    const mainVenue = formData['venue']?.trim() || '';
    if (mainName || mainDate || mainTime || mainVenue) {
      events.push({
        name: mainName,
        date: mainDate,
        time: mainTime,
        tz: mainTz,
        venue: mainVenue,
      });
    }

    // Rows 1+ — sub-events
    const subCount = parseInt(formData['sub_events_count'] || '0', 10) || 0;
    const maxRows = list.rows.length;
    for (let i = 0; i < subCount; i++) {
      if (events.length >= maxRows) break;
      const name = formData[`sub_${i}_name`]?.trim() || '';
      const date = formData[`sub_${i}_date`] || '';
      const time = formData[`sub_${i}_time`] || '';
      const tz = formData[`sub_${i}_timezone`] || '';
      const venue = formData[`sub_${i}_venue`]?.trim() || '';
      if (!name && !date && !time && !venue) continue;
      events.push({ name, date, time, tz, venue });
    }

    if (events.length === 0) return null;

    const nodes: ReactNode[] = [];
    events.forEach((ev, i) => {
      const row = list.rows[i];
      // Date on line 1, time + timezone on line 2.
      // The renderer's `whiteSpace: 'pre'` honors the \n as a real break.
      const dateStr = formatDateShort(ev.date);
      const timeStr = formatTime12h(ev.time);
      const lines: string[] = [];
      if (dateStr) lines.push(dateStr);
      if (timeStr) lines.push(timeStr + (ev.tz ? ` ${ev.tz}` : ''));
      const dateTimeStr = lines.join('\n');

      const venueStr = list.venue.wrapAfterChars
        ? wrapAfter(ev.venue, list.venue.wrapAfterChars)
        : ev.venue;

      const nameStr = list.name.wrapAfterChars
        ? wrapAfter(ev.name, list.name.wrapAfterChars)
        : ev.name;

      nodes.push(
        <Fragment key={`evrow-${i}`}>
          {nameStr && (
            <div data-template-event-field="name" style={eventColumnStyle(list.name, row.nameY, layout.naturalWidth, layout.naturalHeight, nameStr)}>
              {nameStr}
            </div>
          )}
          {dateTimeStr && (
            <div data-template-event-field="date-time" style={eventColumnStyle(list.dateTime, row.dateTimeY, layout.naturalWidth, layout.naturalHeight, dateTimeStr)}>
              {dateTimeStr}
            </div>
          )}
          {venueStr && (
            <div data-template-event-field="venue" style={eventColumnStyle(list.venue, row.venueY, layout.naturalWidth, layout.naturalHeight, venueStr)}>
              {venueStr}
            </div>
          )}
        </Fragment>
      );
    });

    return nodes;
  }, [layout, formData, fontRevision]);

  if (!layout) {
    return (
      <div className={className}>
        <img
          src={template.previewImage}
          alt={template.name}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={className}
      style={{
        position: 'relative',
        containerType: 'inline-size',
        aspectRatio: `${layout.naturalWidth} / ${layout.naturalHeight}`,
        overflow: 'hidden',
        width: '100%',
        height: '100%',
      }}
      // Clicking empty space (the background image) clears the selection.
      // Fields stop propagation in beginDrag, so this never fires for them.
      onPointerDown={interactive ? () => onSelectField?.(null) : undefined}
    >
      {interactive && (
        <style>{`.evite-editable:hover{outline:1px dashed rgba(156,176,146,0.55);outline-offset:3px;}`}</style>
      )}
      <img
        src={template.realImage || template.previewImage}
        alt={template.name}
        draggable={false}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
        }}
      />
      {fieldNodes}
      {eventListNodes}
      {photoOverlay && (
        <img
          src={photoOverlay.src}
          alt="Your photo"
          draggable={false}
          className={interactive ? 'evite-editable' : undefined}
          style={
            interactive
              ? {
                  ...photoOverlayStyle(photoOverlay, layout.naturalWidth, layout.naturalHeight),
                  pointerEvents: 'auto',
                  cursor: 'grab',
                  touchAction: 'none',
                }
              : photoOverlayStyle(photoOverlay, layout.naturalWidth, layout.naturalHeight)
          }
          onPointerDown={
            interactive
              ? (e) => beginDrag(e, '__photo__', 'photo', photoOverlay.x, photoOverlay.y)
              : undefined
          }
          onPointerMove={interactive ? onDragMove : undefined}
          onPointerUp={interactive ? endDrag : undefined}
        />
      )}
    </div>
  );
}
