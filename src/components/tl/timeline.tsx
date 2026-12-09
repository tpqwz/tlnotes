import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import {
  buildRows,
  getEndDate,
  periodLineLabel,
  safeColor,
  type Note,
  type TimelineRow,
} from "@/lib/tl/model";
import { cn, Highlight } from "@/components/tl/ui";
import { t } from "@/lib/tl/i18n";
import { uiNumeral } from "@/lib/tl/language";
import { NoteCard } from "@/components/tl/note-card";

type Span = {
  id: string;
  top: number;
  height: number;
  rule: number;
  color: string;
  label: string;
  ended: boolean;
  lane: number;
};

export function Timeline({
  notes,
  query,
  flashId,
  scopeCollapsed,
  rightHanded,
  showPeriodHint,
  onEdit,
  onTrash,
  onToggleTag,
  onToggleDone,
  onHold,
  onSweep,
  onClear,
  picked,
  picking,
  flat,
  windowList,
  awaitPreview,
}: {
  notes: Note[];
  query: string;
  flashId: string | null;
  scopeCollapsed: boolean;
  rightHanded: boolean;
  showPeriodHint: boolean;
  onEdit: (id: string) => void;
  onTrash: (id: string) => void;
  onToggleTag: (tag: string) => void;
  onToggleDone: (id: string) => void;
  onHold?: (id: string) => void;
  onSweep?: (id: string) => void;
  onClear?: () => void;
  picked?: string[];
  picking?: boolean;
  flat?: boolean;
  windowList?: boolean;
  awaitPreview?: boolean;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const held = useRef(false);
  const swept = useRef(false);
  const pickedNow = useRef(picked);
  pickedNow.current = picked;
  const pickedSet = useMemo(() => new Set(picked ?? []), [picked]);
  const [layout, setLayout] = useState<{ spans: Span[]; nowTop: number | null }>({ spans: [], nowTop: null });
  function arm(id: string, event: ReactPointerEvent<HTMLButtonElement>) {
    if (!onHold || event.button !== 0 || picking) return;
    held.current = false;
    const node = event.currentTarget;
    const pointerId = event.pointerId;
    const move = (ev: PointerEvent) => {
      if (!held.current || !onSweep) return;
      const hit = document.elementFromPoint(ev.clientX, ev.clientY)?.closest("[data-pick-id]")?.getAttribute("data-pick-id");
      if (!hit) return;
      swept.current = true;
      onSweep(hit);
    };
    const timer = window.setTimeout(() => {
      held.current = true;
      onHold(id);
      try {
        node.setPointerCapture(pointerId);
      } catch {
        /* the press already ended */
      }
      node.addEventListener("pointermove", move);
    }, 500);
    const clear = () => {
      window.clearTimeout(timer);
      node.removeEventListener("pointermove", move);
    };
    event.currentTarget.addEventListener("pointerup", clear, { once: true });
    event.currentTarget.addEventListener("pointercancel", clear, { once: true });
  }

  function openNote(id: string) {
    if (held.current || swept.current) {
      held.current = false;
      swept.current = false;
      return;
    }
    if (picking) {
      if (pickedSet.has(id)) onHold?.(id);
      else onSweep?.(id);
      return;
    }
    onEdit(id);
  }

  useEffect(() => {
    if (!picking || !onSweep) return;
    let gesture: { id: number; x: number; y: number; at: number; timer: number; armed: boolean } | null = null;

    function pickAt(x: number, y: number) {
      const id = document.elementFromPoint(x, y)?.closest("[data-pick-id]")?.getAttribute("data-pick-id");
      if (id) onSweep?.(id);
    }

    function armGesture(gestureId: number, card: Element, pointerId: number) {
      if (!gesture || gesture.id !== gestureId) return;
      window.clearTimeout(gesture.timer);
      gesture.armed = true;
      try {
        (card as HTMLElement).setPointerCapture(pointerId);
      } catch {
        /* the press already ended */
      }
    }

    function onDown(event: PointerEvent) {
      if (event.button !== 0) return;
      const target = event.target instanceof Element ? event.target : null;
      if (!target || target.closest(".pick-bar, #tl-composer")) return;
      const card = target.closest("[data-pick-id]");
      const gestureId = event.pointerId;
      gesture = {
        id: gestureId,
        x: event.clientX,
        y: event.clientY,
        at: Date.now(),
        armed: false,
        timer: window.setTimeout(() => {
          if (!card) return;
          armGesture(gestureId, card, event.pointerId);
        }, 120),
      };
    }

    function onMove(event: PointerEvent) {
      if (!gesture || gesture.id !== event.pointerId) return;
      const dist = Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y);
      if (!gesture.armed) {
        const elapsed = Math.max(Date.now() - gesture.at, 16);
        const flung = dist > 14 && dist / elapsed > 0.7;
        if (flung) {
          window.clearTimeout(gesture.timer);
          gesture = null;
          return;
        }
        const card = (event.target instanceof Element ? event.target : null)?.closest("[data-pick-id]");
        if (dist > 8 && elapsed >= 90 && card) armGesture(gesture.id, card, event.pointerId);
        else return;
      }
      if (!gesture?.armed || dist < 6) return;
      swept.current = true;
      pickAt(gesture.x, gesture.y);
      pickAt(event.clientX, event.clientY);
    }

    function onUp(event: PointerEvent) {
      if (!gesture || gesture.id !== event.pointerId) return;
      window.clearTimeout(gesture.timer);
      const didSweep = swept.current;
      const target = event.target instanceof Element ? event.target : null;
      gesture = null;
      if (didSweep) {
        window.setTimeout(() => {
          swept.current = false;
        }, 0);
        return;
      }
      if (!target || target.closest(".pick-bar, #tl-composer")) return;
      const card = target.closest("[data-pick-id]");
      if (card) {
        const id = card.getAttribute("data-pick-id");
        if (id && !pickedNow.current?.includes(id)) onSweep?.(id);
        return;
      }
      onClear?.();
    }

    window.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      if (gesture) window.clearTimeout(gesture.timer);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [onClear, onSweep, picking]);

  const rows = buildRows(notes);
  const layoutKey = rows
    .map((row) => (row.kind === "note" ? `${row.note.id}:${row.note.edited}:${row.note.type}` : row.key))
    .join("|");

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;

    const measure = () => {
      const listRect = list.getBoundingClientRect();
      const positions = new Map<string, { top: number; bottom: number; rule: number }>();
      list.querySelectorAll<HTMLElement>("[data-note-id]").forEach((element) => {
        const id = element.dataset.noteId;
        if (!id) return;
        const rect = element.getBoundingClientRect();
        positions.set(id, {
          top: Math.round(rect.top - listRect.top),
          bottom: Math.round(rect.bottom - listRect.top),
          rule: Math.round(rect.top - listRect.top + rect.height / 2),
        });
      });

      const ends = new Map<string, number>();
      list.querySelectorAll<HTMLElement>("[data-period-end]").forEach((element) => {
        const id = element.dataset.periodEnd;
        if (!id) return;
        const rect = element.getBoundingClientRect();
        ends.set(id, Math.round(rect.top - listRect.top + rect.height / 2));
      });

      const nowEl = list.querySelector<HTMLElement>("[data-now]");
      const nowTop = nowEl
        ? Math.round(nowEl.getBoundingClientRect().top - listRect.top + nowEl.offsetHeight / 2)
        : null;

      const periods = notes.filter((note) => note.type === "period" && positions.has(note.id));
      const drafts: Omit<Span, "lane">[] = [];
      for (const period of periods) {
        const pos = positions.get(period.id);
        if (!pos) continue;
        const end = getEndDate(period) ?? Number.POSITIVE_INFINITY;
        const endRule = ends.get(period.id);
        const ended = end !== Number.POSITIVE_INFINITY && endRule != null;
        const bottom = ended ? endRule : Math.max(pos.bottom + 88, list.offsetHeight - 12);
        const content = period.content.replace(/\s+/g, " ").trim();
        drafts.push({
          id: period.id,
          top: pos.rule,
          height: Math.max(bottom - pos.rule, 12),
          rule: pos.rule,
          color: safeColor(period.color),
          label: content.length > 80 ? `${content.slice(0, 80)}…` : content,
          ended,
        });
      }

      drafts.sort((a, b) => a.top - b.top || a.height - b.height);
      const laneEnds: number[] = [];
      const next: Span[] = drafts.map((span) => {
        let lane = laneEnds.findIndex((end) => end <= span.top + 2);
        const bottom = span.top + span.height;
        if (lane === -1) {
          lane = laneEnds.length;
          laneEnds.push(bottom);
        } else {
          laneEnds[lane] = bottom;
        }
        return { ...span, lane };
      });

      setLayout((current) =>
        sameSpans(current.spans, next) && current.nowTop === nowTop ? current : { spans: next, nowTop },
      );
    };

    measure();
    const observer = new ResizeObserver(() => measure());
    observer.observe(list);
    return () => observer.disconnect();
  }, [layoutKey, notes, scopeCollapsed, rightHanded]);

  const spans = layout.spans;
  const nowTop = layout.nowTop;
  const laneCount = spans.reduce((max, span) => Math.max(max, span.lane + 1), 1);
  const laneShare = 100 / laneCount;

  if (flat) {
    return (
      <div className="flex flex-col gap-3 pt-2">
        {notes.length === 0 ? (
          <p className="pt-8 text-sm text-pretty text-muted">{t("Nothing in this view matches.")}</p>
        ) : (
          notes.map((note) => (
            <NoteCard
              key={note.id}
              note={note}
              query={query}
              flash={flashId === note.id}
              onEdit={onEdit}
              onTrash={onTrash}
              onToggleTag={onToggleTag}
              onToggleDone={onToggleDone}
              onHold={onHold}
              onSweep={onSweep}
              selected={pickedSet.has(note.id)}
              picking={picking}
              awaitPreview={awaitPreview}
            />
          ))
        )}
      </div>
    );
  }

  const folded = new Set<number>();

  return (
    <div>
      {showPeriodHint && (
        <p className="mb-4 text-sm text-pretty text-muted">
          {t("None of these are periods yet. Edit a note and set its type to Period to draw a line beside the days it covers.")}
        </p>
      )}
      <div className={cn("relative flex items-stretch", !rightHanded && "flex-row-reverse")}>
        <div ref={listRef} data-gutter={!scopeCollapsed ? (rightHanded ? "right" : "left") : undefined} className="relative z-1 flex min-w-0 flex-1 flex-col pb-28">
          {rows.map((row, index) => {
            if (folded.has(index)) return null;
            if (row.kind === "year" || row.kind === "month" || row.kind === "day") {
              const group: Array<Extract<TimelineRow, { kind: "year" | "month" | "day" }>> = [row];
              let look = index + 1;
              while (look < rows.length) {
                const next = rows[look];
                if (next.kind !== "year" && next.kind !== "month" && next.kind !== "day") break;
                group.push(next);
                folded.add(look);
                look += 1;
              }
              if (group.length > 1) {
                return (
                  <p
                    key={group.map((item) => item.key).join("-")}
                    className={cn("mb-2 text-sm leading-tight", index > 0 && "mt-4")}
                  >
                    {group.map((item, part) => (
                      <span
                        key={item.key}
                        data-mark={item.kind}
                        data-label={item.kind === "day" ? undefined : item.label}
                        data-day={item.kind === "day" ? item.day : undefined}
                        className={item.kind === "day" ? "font-medium text-muted" : "font-display text-lg text-fg"}
                      >
                        {part > 0 ? " " : ""}
                        {item.kind === "year" ? uiNumeral(item.label) : item.label}
                      </span>
                    ))}
                  </p>
                );
              }
            }
            if (row.kind === "year") {
              return (
                <h2
                  key={row.key}
                  data-mark="year"
                  data-label={row.label}
                  className={cn("mb-1 font-display text-4xl leading-none text-fg", index > 0 && "mt-8")}
                >
                  {uiNumeral(row.label)}
                </h2>
              );
            }
            if (row.kind === "month") {
              return (
                <h3
                  key={row.key}
                  data-mark="month"
                  data-label={row.label}
                  className="mt-3 mb-1 font-display text-xl leading-none text-fg"
                >
                  {row.label}
                </h3>
              );
            }
            if (row.kind === "day") {
              return (
                <p
                  key={row.key}
                  data-mark="day"
                  data-day={row.day}
                  className="mt-2 mb-1 text-sm font-medium text-muted"
                >
                  {row.label}
                </p>
              );
            }
            if (row.kind === "now") {
              return (
                <div key={row.key} data-now className="mb-3 flex items-center gap-3">
                  <span className="rule flex-1 bg-primary" />
                  <span className="text-xs font-semibold tracking-widest text-primary uppercase">{t("Now")}</span>
                </div>
              );
            }
            if (row.kind === "periodEnd") {
              const color = safeColor(row.note.color);
              return (
                <div key={row.key} data-period-end={row.note.id} className="mb-3">
                  <button
                    type="button"
                    aria-label={`Edit the end of ${row.note.content}`}
                    className={cn("relative flex h-6 w-full items-center", pickedSet.has(row.note.id) && "note-picked")}
                    data-pick-id={row.note.id}
                    onPointerDown={(event) => arm(row.note.id, event)}
                    onClick={() => openNote(row.note.id)}
                  >
                    <span className="rule absolute inset-x-0 top-1/2 -translate-y-1/2" style={{ background: color }} />
                  </button>
                </div>
              );
            }
            if (row.note.type === "period") {
              const color = safeColor(row.note.color);
              const label = periodLineLabel(row.note);
              return (
                <div key={row.key} data-note-id={row.note.id} className={cn("mb-3", flashId === row.note.id && "note-flash")}>
                  <button
                    type="button"
                    title={row.note.content}
                    aria-label={`Edit period: ${label}`}
                    className={cn("relative flex h-6 w-full items-center", pickedSet.has(row.note.id) && "note-picked")}
                    data-pick-id={row.note.id}
                    onPointerDown={(event) => arm(row.note.id, event)}
                    onClick={() => openNote(row.note.id)}
                  >
                    <span className="rule absolute inset-x-0 top-1/2 -translate-y-1/2" style={{ background: color }} />
                    <span className="relative mx-auto max-w-[75%] truncate bg-bg px-3 text-xs font-semibold tracking-wide" style={{ color }}>
                      <Highlight text={label} query={query} />
                    </span>
                  </button>
                </div>
              );
            }
            return windowList ? (
              <WindowedNote
                key={row.key}
                noteId={row.note.id}
                flash={flashId === row.note.id}
                rightHanded={rightHanded}
                measureKey={`${row.note.edited}:${row.note.content.length}:${row.note.tags.length}:${row.note.done ? 1 : 0}:${row.note.imageFacts?.width ?? 0}x${row.note.imageFacts?.height ?? 0}:${row.note.preview?.kept ? 1 : 0}:${row.note.preview?.image ? 1 : 0}:${row.note.preview?.line ? 1 : 0}`}
              >
                <NoteCard
                  note={row.note}
                  query={query}
                  flash={flashId === row.note.id}
                  onEdit={onEdit}
                  onTrash={onTrash}
                  onToggleTag={onToggleTag}
                  onToggleDone={onToggleDone}
                  onHold={onHold}
                  onSweep={onSweep}
                  selected={pickedSet.has(row.note.id)}
                  picking={picking}
                  awaitPreview={awaitPreview}
                />
              </WindowedNote>
            ) : (
              <div key={row.key} data-card="" className={cn("mb-3", rightHanded ? "mr-3" : "ml-3")}>
                <NoteCard
                  note={row.note}
                  query={query}
                  flash={flashId === row.note.id}
                  onEdit={onEdit}
                  onTrash={onTrash}
                  onToggleTag={onToggleTag}
                  onToggleDone={onToggleDone}
                  onHold={onHold}
                  onSweep={onSweep}
                  selected={pickedSet.has(row.note.id)}
                  picking={picking}
                  awaitPreview={awaitPreview}
                />
              </div>
            );
          })}
        </div>
        {!scopeCollapsed && (
          <div
            className={cn(
              "scope-rail relative z-1 shrink-0 bg-rail",
              rightHanded ? "border-l border-border" : "border-r border-border",
            )}
            aria-label={t("Scope")}
          >
            {nowTop != null && (
              <span className="rule pointer-events-none absolute inset-x-0 z-2 -translate-y-1/2 bg-primary" style={{ top: nowTop }} />
            )}
            {spans.map((span) => (
              <span key={`${span.id}-rail`} className="pointer-events-none">
                <i
                  className="rule absolute inset-x-0 z-2 -translate-y-1/2"
                  style={{ top: span.rule, background: span.color }}
                />
                {span.ended && (
                  <i
                    className="rule absolute inset-x-0 z-2 -translate-y-1/2"
                    style={{ top: span.top + span.height, background: span.color }}
                  />
                )}
              </span>
            ))}
            {spans.map((span) => (
              <button
                key={span.id}
                type="button"
                className="group absolute"
                style={{ top: span.top, height: span.height, width: `${laneShare}%`, left: `${span.lane * laneShare}%` }}
                title={span.ended ? span.label : `${span.label} · ${t("ongoing")}`}
                aria-label={`Edit period: ${span.label}`}
                onClick={() => onEdit(span.id)}
              >
                <span
                  className="rule-y absolute inset-y-0 left-1/2 -translate-x-1/2 rounded-full"
                  style={{ background: span.color }}
                />
                <span
                  className="absolute top-0 left-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface"
                  style={{ background: span.color }}
                />
                {span.ended && (
                  <span
                    className="absolute bottom-0 left-1/2 size-2.5 -translate-x-1/2 translate-y-1/2 rounded-full ring-2 ring-surface"
                    style={{ background: span.color }}
                  />
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const keptHeight = new Map<string, number>();
const windowWatch = {
  observer: null as IntersectionObserver | null,
  root: null as Element | null,
  listeners: new Map<Element, (open: boolean) => void>(),
};

function bindWindow(root: Element) {
  if (windowWatch.root === root && windowWatch.observer) return;
  windowWatch.observer?.disconnect();
  windowWatch.root = root;
  windowWatch.observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const node = entry.target as HTMLElement;
        if (!entry.isIntersecting && node.dataset.stepping === "1" && entry.rootBounds) {
          const box = entry.boundingClientRect;
          const bounds = entry.rootBounds;
          if (box.bottom > bounds.top - 160 && box.top < bounds.bottom + 160) continue;
        }
        windowWatch.listeners.get(entry.target)?.(entry.isIntersecting);
      }
    },
    { root, rootMargin: "1000px 0px" },
  );
  for (const node of windowWatch.listeners.keys()) windowWatch.observer.observe(node);
}

function WindowedNote({
  noteId,
  flash,
  rightHanded,
  measureKey,
  children,
}: {
  noteId: string;
  flash: boolean;
  rightHanded: boolean;
  measureKey: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(flash);
  const height = keptHeight.get(noteId) ?? 132;

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const root = node.closest("[data-timeline-scroll]");
    if (root instanceof Element) bindWindow(root);
    windowWatch.listeners.set(node, setOpen);
    windowWatch.observer?.observe(node);
    return () => {
      windowWatch.listeners.delete(node);
      windowWatch.observer?.unobserve(node);
    };
  }, []);

  useEffect(() => {
    if (flash) setOpen(true);
  }, [flash]);

  useLayoutEffect(() => {
    if (!open || !ref.current) return;
    const next = ref.current.offsetHeight;
    if (next > 0) keptHeight.set(noteId, next);
  }, [open, noteId, measureKey]);

  return (
    <div
      ref={ref}
      data-note-id={noteId}
      data-pick-id={noteId}
      data-card=""
      className={cn("mb-3", rightHanded ? "mr-3" : "ml-3", flash && "note-flash")}
      style={open ? undefined : { height }}
    >
      {open ? children : null}
    </div>
  );
}

function sameSpans(current: Span[], next: Span[]) {
  if (current.length !== next.length) return false;
  return current.every((span, index) => {
    const other = next[index];
    return (
      other &&
      span.id === other.id &&
      span.top === other.top &&
      span.height === other.height &&
      span.rule === other.rule &&
      span.lane === other.lane &&
      span.color === other.color &&
      span.ended === other.ended
    );
  });
}
