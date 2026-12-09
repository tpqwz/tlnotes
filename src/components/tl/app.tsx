import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ClipboardEvent, type ReactNode, type Ref } from "react";
import { Eye, EyeOff, Filter, Home, ListTodo, Paperclip, Search, Settings, X } from "lucide-react";
import { toast, Toaster } from "sonner";
import { TIMELINE_TYPES, cleanMediaFacts, collectTags, isPageType, linkFromText, noteMatches, parseImport, quotationFromText, typeLabel, type Filters, type MediaFacts, type Note } from "@/lib/tl/model";
import { compressImage, compressVideo } from "@/lib/tl/media";
import { ingestAddress } from "@/lib/tl/watch";
import { t, tLine, subscribeLanguage, languageStamp, loadLanguage } from "@/lib/tl/i18n";
import { uiNumeral, currentLanguage } from "@/lib/tl/language";
import { calendarNotes, notesToIcs, parseIcs } from "@/lib/tl/ics";
import { readPhoneCalendar } from "@/lib/tl/phone-calendar";
import { sampleNotes } from "@/lib/tl/sample";
import { ageNotes, listedAgeSets, parseAgeId, replaceAgeSet, type AgeSet } from "@/lib/tl/ages";
import { withUpdates } from "@/lib/tl/updates";
import { finishIncomingShare, listenNativeShare, noteFromShare, peekIncomingShare, pullShare, shareAsTyped } from "@/lib/tl/share";
import {
  acceptUnlocked,
  applyType,
  downloadJson,
  downloadText,
  exportFilename,
  exportPayload,
  onPersistError,
  openJournal,
  journalRemoved,
  savePersisted,
  whenSaved,
  type Face,
  type Persisted,
  type Scheme,
  type Theme,
  NATIVE_SCHEME,
  type TypeSize,
} from "@/lib/tl/storage";
import { rememberJournal, startSync, syncDoorMode } from "@/lib/tl/sync";
import { keepsFiles, nativeAndroid, notePictures, siteInstalled } from "@/lib/tl/native-sync";
import { materializeNotes } from "@/lib/tl/file-media";
import {
  changePassphrase,
  enrollPasskey,
  hasPasskey,
  isVaultOn,
  lockVault,
  removePasskey,
  replaceRecovery,
  sealJournal,
  unlockWithPasskey,
  unlockWithSecret,
  unsealJournal,
} from "@/lib/tl/vault";
import { UnlockScreen } from "@/components/tl/vault";
import { startPwa } from "@/lib/tl/pwa";
import { Timeline } from "@/components/tl/timeline";
import { ConfirmDialog, EditorDialog, FilterDialog, JumpDialog } from "@/components/tl/dialogs";
import { SettingsView, SyncDoor } from "@/components/tl/settings";
import { TrashView } from "@/components/tl/trash";
import { TaskList, type TaskSort } from "@/components/tl/tasks";
import { fillShelf, retryPreview } from "@/lib/tl/pictures";
import { blendNotes, rankNotes } from "@/lib/tl/search";
import { chooseModel, embedStatus, scoreMeaning, subscribeEmbed, watchNotes, type SearchModel } from "@/lib/tl/embed";
import { Modal, btnPrimary, cn } from "@/components/tl/ui";

type View = "timeline" | "settings" | "trash";
const noMeaning = new Map<string, number>();
type Trail = { scroll: number; view: View; taskMode: boolean };

type ConfirmState = {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
};

const defaultFilters = (): Filters => ({ types: [...TIMELINE_TYPES], tags: [], search: "" });

function filtersAreDefault(filters: Filters) {
  return (
    filters.tags.length === 0 &&
    filters.search.trim() === "" &&
    filters.types.length === TIMELINE_TYPES.length &&
    TIMELINE_TYPES.every((type) => filters.types.includes(type))
  );
}

export function TimelineApp() {
  const [data, setData] = useState<Persisted | null>(null);
  const dataRef = useRef<Persisted | null>(null);
  const [view, setView] = useState<View>("timeline");
  const [syncDoor, setSyncDoor] = useState<"open" | "new" | null>(null);
  const [meaningScores, setMeaningScores] = useState<Map<string, number>>(new Map());
  const embed = useSyncExternalStore(subscribeEmbed, embedStatus, embedStatus);
  useSyncExternalStore(subscribeLanguage, languageStamp, languageStamp);
  useEffect(() => {
    void loadLanguage(currentLanguage());
  }, [data?.settings.language]);
  const [compactMark, setCompactMark] = useState(false);
  const trailRef = useRef<HTMLHeadingElement>(null);
  const viewRef = useRef<View>("timeline");
  const [filters, setFilters] = useState<Filters>(defaultFilters);
  const [searchOpen, setSearchOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pickedNotes, setPickedNotes] = useState<string[]>([]);
  const [tagMany, setTagMany] = useState(false);
  const [tagDraft, setTagDraft] = useState("");
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [flashId, setFlashId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const mediaRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const draftRef = useRef("");
  const [hasText, setHasText] = useState(false);
  const [held, setHeld] = useState<{ image: string; video: string; imageFacts?: MediaFacts; videoFacts?: MediaFacts }>({ image: "", video: "" });
  const [shrinking, setShrinking] = useState(false);
  const [taskMode, setTaskMode] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const [taskTags, setTaskTags] = useState<string[]>([]);
  const [taskSort, setTaskSort] = useState<TaskSort>("order");
  const [locked, setLocked] = useState(false);
  const [deviceUnlock, setDeviceUnlock] = useState(false);
  const [jumpPlace, setJumpPlace] = useState("");
  const [jumpOpen, setJumpOpen] = useState(false);
  const [jumpIndex, setJumpIndex] = useState<{ year: number; months: string[] }[]>([]);
  const fitHeader = useRef<() => void>(() => {});
  const requestFit = useCallback(() => fitHeader.current(), []);
  const skipRestore = useRef(false);
  const wantPresent = useRef(false);
  const pushTrail = useRef(false);
  const prevView = useRef<View | null>(null);
  const scrollTimer = useRef<number | null>(null);
  const placeFrame = useRef(0);
  const spotsRef = useRef<Spot[]>([]);
  const taskModeRef = useRef(false);
  const addTypedRef = useRef<(content: string, forcedType?: string | null) => void>(() => {});
  const overlayRef = useRef({ search: false, filter: false, edit: false, jump: false, confirm: false });
  const pickedRef = useRef<string[]>([]);
  pickedRef.current = pickedNotes;
  taskModeRef.current = taskMode;
  overlayRef.current = {
    search: searchOpen,
    filter: filterOpen,
    edit: editingId != null,
    jump: jumpOpen,
    confirm: confirm != null,
  };

  useEffect(() => {
    const root = document.documentElement;
    const probe = document.getElementById("tl-safe-probe");
    if (probe) document.body.appendChild(probe);
    const view = window.visualViewport;
    const keyboard = (navigator as Navigator & { virtualKeyboard?: EventTarget }).virtualKeyboard;

    function screenCss() {
      let height = window.screen.height;
      let avail = window.screen.availHeight;
      let top = (window.screen as Screen & { availTop?: number }).availTop || 0;
      const inner = window.innerHeight;
      if (inner > 0 && height > inner * 1.5) {
        const dpr = window.devicePixelRatio || 1;
        height /= dpr;
        avail /= dpr;
        top /= dpr;
      }
      return { height, avail, top };
    }

    function fit() {
      const next = window.visualViewport;
      const inner = window.innerHeight;
      if (next && inner - next.height > 160) {
        root.style.setProperty("--vv-offset", `${Math.round(next.offsetTop)}px`);
        root.style.setProperty("--vv-height", `${Math.round(next.height)}px`);
      } else {
        root.style.removeProperty("--vv-offset");
        root.style.removeProperty("--vv-height");
      }
      const safe = probe ? probe.getBoundingClientRect().height : 0;
      const { height, avail, top } = screenCss();
      const system = window.matchMedia("(pointer: coarse)").matches ? Math.round(height - top - avail) : 0;
      const usableSystem = system >= 1 && system <= 80 ? system : 0;
      const visibleBottom = (next?.offsetTop ?? 0) + (next?.height ?? inner);
      const visibleReachesWindow = inner - visibleBottom < 1;
      const windowReachesScreen = (window.screenY || 0) + inner >= height - 4;
      const overSystemBar = visibleReachesWindow && windowReachesScreen ? usableSystem : 0;
      const cap = (window as Window & { Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string } }).Capacitor;
      const onAndroid = cap?.isNativePlatform?.() === true && cap.getPlatform?.() === "android";
      if (onAndroid) document.documentElement.dataset.native = "android";
      else delete document.documentElement.dataset.native;
      const injected = Number.parseFloat(getComputedStyle(root).getPropertyValue("--safe-area-inset-bottom")) || 0;
      const inset = Math.max(safe, injected);
      const vvBottom = (next?.offsetTop ?? 0) + (next?.height ?? inner);
      const bottomGap = Math.max(0, Math.round(height - (window.screenY || 0) - vvBottom));
      const want = Math.max(inset, bottomGap < 8 ? usableSystem : 0);
      const covered = Math.max(0, Math.round(want - bottomGap));
      const obstruction = nativeAndroid() ? covered : Math.max(safe, overSystemBar);
      root.style.setProperty("--obstruction", `${obstruction}px`);
      const frame = document.querySelector(".app-frame");
      const header = document.getElementById("tl-header");
      const composer = document.getElementById("tl-composer");
      if (frame instanceof HTMLElement && header instanceof HTMLElement && composer instanceof HTMLElement) {
        const headerBox = header.getBoundingClientRect();
        const composerBox = composer.getBoundingClientRect();
        root.style.setProperty("--info-top", `${Math.round(headerBox.bottom + 12)}px`);
        root.style.setProperty("--info-bottom", `${Math.round(window.innerHeight - composerBox.top + 12)}px`);
      }
    }

    fit();
    view?.addEventListener("resize", fit);
    window.addEventListener("resize", fit);
    window.addEventListener("orientationchange", fit);
    window.screen.orientation?.addEventListener("change", fit);
    keyboard?.addEventListener("geometrychange", fit);
    const observed = new ResizeObserver(fit);
    if (probe) observed.observe(probe);
    const header = document.getElementById("tl-header");
    const composer = document.getElementById("tl-composer");
    if (header) observed.observe(header);
    if (composer) observed.observe(composer);
    return () => {
      view?.removeEventListener("resize", fit);
      window.removeEventListener("resize", fit);
      window.removeEventListener("orientationchange", fit);
      window.screen.orientation?.removeEventListener("change", fit);
      keyboard?.removeEventListener("geometrychange", fit);
      observed.disconnect();
    };
  }, []);

  useEffect(() => {
    const stop = startSync((nextNotes, nextTrash) => {
      const current = dataRef.current;
      if (!current) return;
      commit({ ...current, notes: nextNotes, trash: nextTrash }, true);
    });
    onPersistError((message) => toast.error(tLine(message)));
    let cancel = false;
    void openJournal().then((opened) => {
      if (cancel) return;
      applyType(opened.data.settings);
      setLocked(opened.locked);
      setDeviceUnlock(hasPasskey());
      if (opened.locked) {
        dataRef.current = opened.data;
        setData(opened.data);
        return;
      }
      const loaded = opened.data;
      let changed = false;
      if (opened.missing) {
        toast.error(t("The stored notes did not load. Free some space and open TLNotes again, or restore a backup. Adding a note now starts a new journal."));
      } else if (!opened.hadStore && loaded.notes.length === 0 && loaded.trash.length === 0) {
        loaded.notes = sampleNotes(Date.now()).filter((note) => !isPageType(note.type));
        changed = true;
      } else if (loaded.notes.some((note) => note.id === "sample-college")) {
        const owned = new Set([...loaded.notes, ...loaded.trash].map((note) => note.id));
        const extras = sampleNotes(Date.now()).filter((note) => !owned.has(note.id) && !isPageType(note.type));
        if (extras.length > 0) loaded.notes = [...loaded.notes, ...extras];
        const stamped = loaded.notes.map((note) =>
          note.id === "sample-quote" && !note.originalLanguage ? { ...note, originalLanguage: "English" } : note,
        );
        if (extras.length > 0 || stamped.some((note, index) => note !== loaded.notes[index])) {
          loaded.notes = stamped;
          changed = true;
        }
      }
      if (!opened.missing && !opened.locked) {
        const settled = withUpdates(loaded.notes, loaded.trash);
        if (settled.notes !== loaded.notes || settled.trash !== loaded.trash) {
          loaded.notes = settled.notes;
          loaded.trash = settled.trash;
          changed = true;
        }
      }
      if (changed) savePersisted(loaded, true);
      dataRef.current = loaded;
      setData(loaded);
      rememberJournal(loaded.notes, loaded.trash, journalRemoved());
    });
    return () => {
      cancel = true;
      stop();
    };
  }, []);

  useEffect(() => {
    startPwa();
  }, []);

  useEffect(() => {
    if (!data || locked || data.settings.linkPreviews === false) return;
    let stop = false;
    void fillShelf(
      data.notes,
      (id, partial) => {
        if (stop) return;
        const current = dataRef.current;
        if (!current) return;
        patch({ notes: current.notes.map((item) => (item.id === id ? { ...item, ...partial } : item)) }, true);
      },
      () => stop,
    );
    return () => {
      stop = true;
    };
    // A saved picture does not restart the walk. A new or edited link does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locked, data?.settings.linkPreviews, data?.settings.picturesBrowser, data?.settings.picturesSite, data?.notes.flatMap((note) => (note.type === "link" ? [`${note.id}\t${note.url ?? ""}\t${note.edited}`] : [])).join("|")]);

  useEffect(() => {
    if (!data) return;
    let cancel = false;
    const accept = (incoming: Awaited<ReturnType<typeof pullShare>>) => {
      if (cancel) return;
      finishIncomingShare();
      const current = dataRef.current;
      if (!incoming || !current) return;
      if (current.settings.shareEdit === false) {
        addTypedRef.current(shareAsTyped(incoming));
        return;
      }
      const note = noteFromShare(incoming);
      if (!note || current.notes.some((item) => item.id === note.id)) return;
      patch({ notes: [...current.notes, note] });
      setTaskMode(false);
      setView("timeline");
      setEditingId(note.id);
      toast.success(note.type === "link" ? t("Link shared in") : t("Text shared in. Make it a quotation if these are someone else's words."));
    };
    void peekIncomingShare().then(accept);
    const stopNative = listenNativeShare((incoming) => accept(incoming));
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type !== "tlnotes-share") return;
      void pullShare().then(accept);
    };
    navigator.serviceWorker?.addEventListener("message", onMessage);
    return () => {
      cancel = true;
      stopNative();
      navigator.serviceWorker?.removeEventListener("message", onMessage);
    };
  }, [data]);

  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  useLayoutEffect(() => {
    try {
      if (window.parent !== window) return;
    } catch {
      return;
    }
    function rearm() {
      const landed = history.state as { tlGuard?: boolean; tlFloor?: boolean } | null;
      if (landed?.tlGuard && !landed.tlFloor) return;
      const base = landed && typeof landed === "object" ? landed : {};
      history.pushState({ ...base, tl: trailNow(), tlReady: true, tlFloor: false, tlGuard: true }, "");
    }
    function dismissOverlay() {
      if (pickedRef.current.length > 0) {
        setPickedNotes([]);
        setTagMany(false);
        return true;
      }
      const overlay = overlayRef.current;
      if (overlay.confirm) {
        setConfirm(null);
        return true;
      }
      if (overlay.edit) {
        setEditingId(null);
        return true;
      }
      if (overlay.jump) {
        setJumpOpen(false);
        return true;
      }
      if (overlay.filter) {
        setFilterOpen(false);
        return true;
      }
      if (overlay.search) {
        setSearchOpen(false);
        return true;
      }
      return false;
    }
    function hold() {
      writeTrail("push", trailNow());
    }
    function onPop(event: PopStateEvent) {
      const state = event.state as { tl?: Trail; tlFloor?: boolean } | null;
      const now = history.state as { tlGuard?: boolean; tlFloor?: boolean } | null;
      const rearmed = Boolean(now && now !== state && now.tlGuard && !now.tlFloor);
      if (dismissOverlay()) {
        if (!rearmed) hold();
        return;
      }
      if (viewRef.current !== "timeline" || taskModeRef.current) {
        taskModeRef.current = false;
        viewRef.current = "timeline";
        setTaskMode(false);
        setView("timeline");
        if (!rearmed) hold();
        return;
      }
      if (state?.tl && !state.tlFloor) {
        skipRestore.current = true;
        wantPresent.current = false;
        setTaskMode(state.tl.taskMode);
        setView(state.tl.view === "settings" || state.tl.view === "trash" ? state.tl.view : "timeline");
        requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: state.tl?.scroll ?? 0, behavior: "auto" }));
        rearm();
        return;
      }
      if (!rearmed) hold();
      rearm();
    }
    window.addEventListener("popstate", onPop);
    if (window.history.scrollRestoration) window.history.scrollRestoration = "manual";
    const state = history.state as { tlReady?: boolean; tlGuard?: boolean } | null;
    if (!state?.tlReady && !state?.tlGuard) {
      const floor = { ...(history.state && typeof history.state === "object" ? history.state : {}), tl: trailNow(), tlReady: true, tlFloor: true, tlGuard: true };
      history.replaceState(floor, "");
      history.pushState({ ...floor, tlFloor: false }, "");
    }
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (!nativeAndroid()) return;
    let handle: { remove: () => Promise<void> } | undefined;
    let stop = false;
    void import("@capacitor/app").then(async ({ App }) => {
      const next = await App.addListener("backButton", () => {
        window.history.back();
      });
      if (stop) void next.remove();
      else handle = next;
    });
    return () => {
      stop = true;
      void handle?.remove();
    };
  }, []);

  useEffect(() => {
    if (!flashId) return;
    const timer = window.setTimeout(() => setFlashId(null), 2000);
    return () => window.clearTimeout(timer);
  }, [flashId]);

  useEffect(() => {
    if (view === "settings") setSearchOpen(false);
    if (view !== "timeline") setFilterOpen(false);
  }, [view]);

  useEffect(() => {
    if (searchOpen) searchRef.current?.focus();
  }, [searchOpen]);

  useLayoutEffect(() => {
    if (view === "settings" || view === "trash") scrollRef.current?.scrollTo({ top: 0 });
  }, [view]);

  useEffect(() => {
    if (!data) return;
    if (prevView.current === view) return;
    const from = prevView.current;
    prevView.current = view;
    if (view !== "timeline") return;
    if (skipRestore.current) {
      skipRestore.current = false;
      return;
    }
    if (from === null || from !== "timeline") {
      const top = dataRef.current?.settings.scrollTop ?? 0;
      requestAnimationFrame(() => scrollRef.current?.scrollTo({ top }));
    }
  }, [view, data]);

  useEffect(() => {
    if (!flashId || view !== "timeline") return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(() => {
      if (viewRef.current === "timeline" && !taskModeRef.current) {
        scrollToNow();
        return;
      }
      document.querySelector(`[data-note-id="${CSS.escape(flashId)}"]`)?.scrollIntoView({
        block: "center",
        behavior: reduce ? "auto" : "smooth",
      });
    }, 40);
    return () => window.clearTimeout(timer);
  }, [flashId, view]);

  useEffect(() => {
    if (!wantPresent.current || view !== "timeline" || taskMode || !data) return;
    wantPresent.current = false;
    const frame = window.requestAnimationFrame(() => {
      const root = scrollRef.current;
      if (!root) return;
      const top = nowOffset(root);
      scrollToNow();
      if (pushTrail.current) {
        pushTrail.current = false;
        writeTrail("push", { scroll: top, view: "timeline", taskMode: false });
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [view, taskMode, data]);

  function trailNow(): Trail {
    return { scroll: scrollRef.current?.scrollTop ?? 0, view: viewRef.current, taskMode: taskModeRef.current };
  }

  function writeTrail(method: "replace" | "push", trail: Trail) {
    const state = history.state && typeof history.state === "object" ? history.state : {};
    const next = { ...state, tl: trail, tlReady: true, tlFloor: false, tlGuard: true };
    if (method === "replace") history.replaceState(next, "");
    else history.pushState(next, "");
  }

  function commit(next: Persisted, quiet = false, replace = false) {
    applyType(next.settings);
    dataRef.current = next;
    setData(next);
    savePersisted(next, quiet, replace);
  }

  function patch(partial: Partial<Persisted>, quiet = false, replace = false) {
    const current = dataRef.current;
    if (!current) return;
    commit({ ...current, ...partial }, quiet, replace);
  }

  function rememberScroll(top: number) {
    const current = dataRef.current;
    if (!current) return;
    current.settings.scrollTop = top;
    savePersisted(current, true);
  }

  function scrollToNow() {
    const root = scrollRef.current;
    if (!root) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    root.scrollTo({ top: nowOffset(root), behavior: reduce ? "auto" : "smooth" });
  }

  function goPresent() {
    const onTimeline = viewRef.current === "timeline" && !taskModeRef.current;
    const from = trailNow();
    if (onTimeline) {
      const root = scrollRef.current;
      if (!root) return;
      const top = nowOffset(root);
      if (Math.abs(from.scroll - top) < 32) return;
      writeTrail("replace", from);
      scrollToNow();
      writeTrail("push", { scroll: top, view: "timeline", taskMode: false });
      return;
    }
    writeTrail("replace", from);
    pushTrail.current = true;
    skipRestore.current = true;
    setView("timeline");
    setTaskMode(false);
    wantPresent.current = true;
  }

  useEffect(() => {
    const row = trailRef.current;
    if (!row) return;
    const fit = () => {
      const mark = row.querySelector("[data-mark]");
      if (!(mark instanceof HTMLElement)) return;
      const crumbs = [...row.querySelectorAll<HTMLElement>("[data-crumb]")];
      const held = crumbs.map((item) => item.style.flexShrink);
      const shown = mark.textContent;
      for (const item of crumbs) item.style.flexShrink = "0";
      mark.textContent = "TLNotes";
      const needsCompact = row.scrollWidth > row.clientWidth + 1;
      mark.textContent = shown;
      crumbs.forEach((item, index) => {
        item.style.flexShrink = held[index] ?? "";
      });
      setCompactMark((current) => (current === needsCompact ? current : needsCompact));
    };
    fitHeader.current = fit;
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(row);
    return () => observer.disconnect();
  }, [view, taskMode]);

  function openJump() {
    const root = scrollRef.current;
    if (!root) return;
    setJumpPlace(placeSnapshot());
    setJumpIndex(collectMarks(root));
    setJumpOpen(true);
  }

  function jumpTo(year: string, month: string | null) {
    const root = scrollRef.current;
    if (!root) return;
    let target: HTMLElement | null = null;
    if (month) {
      let inYear = false;
      for (const mark of root.querySelectorAll<HTMLElement>("[data-mark]")) {
        if (mark.dataset.mark === "year") inYear = mark.dataset.label === year;
        else if (inYear && mark.dataset.mark === "month" && mark.dataset.label === month) {
          target = mark;
          break;
        }
      }
    }
    if (!target) target = root.querySelector(`[data-mark="year"][data-label="${CSS.escape(year)}"]`);
    if (!target) return;
    const top = Math.max(0, target.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop - 8);
    const from = trailNow();
    if (from.view === "timeline" && !from.taskMode && Math.abs(from.scroll - top) < 32) {
      setJumpOpen(false);
      return;
    }
    writeTrail("replace", from);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    root.scrollTo({ top, behavior: reduce ? "auto" : "smooth" });
    writeTrail("push", { scroll: top, view: "timeline", taskMode: false });
    setJumpOpen(false);
  }

  function addTyped(content: string, forcedType?: string | null, media?: { image?: string; video?: string; imageFacts?: MediaFacts; videoFacts?: MediaFacts }, notice?: string) {
    const current = dataRef.current;
    const text = content.trim();
    const image = media?.image ?? "";
    const video = media?.video ?? "";
    if ((!text && !image && !video) || !current) return;
    const now = Date.now();
    const asTask = !forcedType && taskModeRef.current && viewRef.current === "timeline";
    const linked = asTask || !text || (forcedType && forcedType !== "link") ? null : linkFromText(text);
    const quoted = asTask || linked || !text || (forcedType && forcedType !== "quotation") ? null : quotationFromText(text);
    const loneVideo = Boolean(video) && !text && !forcedType;
    const loneImage = Boolean(image) && !video && !text && !forcedType;
    const chosen = loneVideo ? "video" : loneImage ? "image" : forcedType || (asTask ? "task" : linked ? "link" : quoted ? "quotation" : "draft");
    const type = chosen === "update" ? "draft" : chosen;
    const note: Note = {
      id: crypto.randomUUID(),
      type,
      content: linked?.content ?? quoted?.text ?? text,
      tags: [],
      created: now,
      edited: now,
      date: null,
    };
    if (linked) {
      note.url = linked.url;
      if (linked.preview) note.preview = linked.preview;
    }
    if (quoted) {
      note.labels = [{ text: quoted.text, language: "" }];
      if (quoted.author) {
        note.sources = [
          {
            id: crypto.randomUUID(),
            author: quoted.author,
            work: quoted.work,
            container: "",
            edition: "",
            locator: "",
            published: "",
            url: "",
          },
        ];
      }
    }
    if ((image.startsWith("data:image/") || image.startsWith("https://")) && image.length < 1_200_000) note.image = image;
    if ((video.startsWith("data:video/") || video.startsWith("data:audio/") || video.startsWith("https://")) && video.length < 1_200_000) note.video = video;
    const imageFacts = cleanMediaFacts(media?.imageFacts);
    const videoFacts = cleanMediaFacts(media?.videoFacts);
    if (note.image && imageFacts) note.imageFacts = imageFacts;
    if (note.video && videoFacts) note.videoFacts = videoFacts;
    patch({ notes: [...current.notes, note] });
    if (!filters.types.includes(note.type)) setFilters((currentFilters) => ({ ...currentFilters, types: [...currentFilters.types, note.type] }));
    const visibleNow = noteMatches(note, {
      ...filters,
      types: filters.types.includes(note.type) ? filters.types : [...filters.types, note.type],
    });
    skipRestore.current = true;
    setView("timeline");
    glow(note.id);
    const added =
      type === "task"
        ? t("Task added")
        : type === "link"
          ? t("Link added")
          : type === "quotation"
            ? t("Quotation added")
            : type === "draft"
              ? t("Draft added")
              : type === "note"
                ? t("Note added")
                : type === "dream"
                  ? t("Dream added")
                  : type === "event"
                    ? t("Event added")
                    : type === "period"
                      ? t("Period added")
                      : type === "image"
                        ? t("Image added")
                        : type === "video"
                          ? t("Video added")
                          : t("Added");
    toast.success(notice ? tLine(notice) : (visibleNow ? added : t("Added. Clear search to see it.")));
  }

  addTypedRef.current = addTyped;

  async function addNote() {
    const content = draftRef.current.trim();
    if (!content && !held.image && !held.video) return;
    const only = !taskMode && view === "timeline" && filters.types.length === 1 ? filters.types[0] : null;
    const forced = only && !isPageType(only) ? only : null;
    if (!held.image && !held.video) {
      setShrinking(true);
      try {
        const taken = await ingestAddress(content);
        if (taken) {
          const type = forced ?? (taken.kind === "video" ? "video" : null);
          const notice = taken.kind === "video" && !taken.keptFile ? "Video added. The file could not be copied, so the address is kept." : undefined;
          addTyped(
            taken.caption,
            type,
            {
              image: taken.poster,
              video: taken.data,
              videoFacts: taken.kind === "video" ? taken.facts : undefined,
              imageFacts: taken.kind === "image" ? taken.facts : undefined,
            },
            notice,
          );
          clearComposer();
          return;
        }
      } catch (caught) {
        toast.error(caught instanceof Error ? tLine(caught.message) : t("Could not fetch that."));
        return;
      } finally {
        setShrinking(false);
      }
    }
    addTyped(content, forced, held);
    setHeld({ image: "", video: "" });
    clearComposer();
  }

  async function attachHeld(file: File | undefined) {
    if (!file) return;
    if (!keepsFiles()) {
      toast(t(siteInstalled() ? "Pictures are off in the installed site. Turn them on in Settings to keep one here." : "Pictures are off in the browser. Turn them on in Settings to keep one here."));
      return;
    }
    const kind = file.type || (/\.(png|jpe?g|gif|webp|bmp|avif|heic|heif)$/i.test(file.name) ? "image/" : /\.(mp4|webm|mov|m4v|mkv)$/i.test(file.name) ? "video/" : "");
    if (!kind.startsWith("image/") && !kind.startsWith("video/")) {
      toast.error(t("Choose a picture or a video."));
      return;
    }
    setShrinking(true);
    try {
      if (kind.startsWith("video/")) {
        const kept = await compressVideo(file, file.name);
        setHeld((current) => ({ ...current, video: kept.data, videoFacts: { ...kept.facts, name: file.name } }));
      } else {
        const kept = await compressImage(file, file.name);
        setHeld((current) => ({ ...current, image: kept.data, imageFacts: { ...kept.facts, name: file.name } }));
      }
    } catch (caught) {
      toast.error(caught instanceof Error ? tLine(caught.message) : t("Could not attach that."));
    } finally {
      setShrinking(false);
    }
  }

  function pastedMedia(data: DataTransfer | null) {
    if (!data) return null;
    const ready = [...data.files].find((file) => file.type.startsWith("image/") || file.type.startsWith("video/"));
    if (ready) return ready;
    for (const item of data.items) {
      if (item.kind !== "file" || (!item.type.startsWith("image/") && !item.type.startsWith("video/"))) continue;
      const file = item.getAsFile();
      if (file) return file;
    }
    return null;
  }

  function pasteMedia(event: ClipboardEvent<HTMLTextAreaElement>) {
    const file = pastedMedia(event.clipboardData);
    if (file) {
      if (!event.clipboardData.getData("text/plain")) event.preventDefault();
      void attachHeld(file);
      return;
    }
    if (event.clipboardData.getData("text/plain") || !navigator.clipboard?.read) return;
    void navigator.clipboard
      .read()
      .then(async (entries) => {
        for (const entry of entries) {
          const type = entry.types.find((item) => item.startsWith("image/") || item.startsWith("video/"));
          if (!type) continue;
          const blob = await entry.getType(type);
          const extension = type.split("/")[1]?.replace(/[^a-z0-9].*$/i, "") || "png";
          await attachHeld(new File([blob], `pasted.${extension}`, { type }));
          return;
        }
      })
      .catch(() => undefined);
  }

  function saveNote(note: Note) {
    const current = dataRef.current;
    if (!current) return;
    if (note.type === "link" && note.url && current.settings.linkPreviews !== false && !note.preview?.kept) retryPreview(note.id, note.url);
    patch({ notes: current.notes.map((item) => (item.id === note.id ? note : item)) });
    setEditingId(null);
    toast.success(t("Note updated"));
  }

  function glow(id: string) {
    setFlashId(null);
    window.setTimeout(() => setFlashId(id), 0);
  }

  function toggleDone(id: string) {
    const current = dataRef.current;
    if (!current) return;
    patch({
      notes: current.notes.map((note) => (note.id === id ? { ...note, done: !note.done, edited: Date.now() } : note)),
    });
  }

  function arrangeTasks(updates: { id: string; parentId: string | null; rank: number }[]) {
    const current = dataRef.current;
    if (!current || updates.length === 0) return;
    const byId = new Map(updates.map((item) => [item.id, item]));
    patch({
      notes: current.notes.map((note) => {
        const next = byId.get(note.id);
        if (!next) return note;
        const copy = { ...note, rank: next.rank };
        if (next.parentId) copy.parentId = next.parentId;
        else delete copy.parentId;
        return copy;
      }),
    });
  }

  function sweepNote(id: string) {
    setPickedNotes((current) => (current.includes(id) ? current : [...current, id]));
  }

  function holdNote(id: string) {
    setPickedNotes((current) => {
      if (current.length === 0) return [id];
      return current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
    });
  }

  async function copyPicked() {
    const current = dataRef.current;
    if (!current || pickedNotes.length === 0) return;
    const ids = new Set(pickedNotes);
    const text = current.notes
      .filter((note) => ids.has(note.id))
      .map((note) => {
        const words = note.content.trim();
        const address = note.url?.trim();
        return address && !words.includes(address) ? [words, address].filter(Boolean).join("\n") : words;
      })
      .filter(Boolean)
      .join("\n\n");
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t("Copied"));
    } catch {
      toast.error(t("Could not copy"));
    }
  }

  function trashPicked() {
    const current = dataRef.current;
    if (!current || pickedNotes.length === 0) return;
    const ids = new Set(pickedNotes);
    const gone = current.notes.filter((note) => ids.has(note.id)).map((note) => ({ ...note, trashedAt: Date.now() }));
    patch({
      notes: current.notes.filter((note) => !ids.has(note.id)),
      trash: [...gone, ...current.trash],
    });
    setPickedNotes([]);
    toast.success(gone.length === 1 ? t("Moved to trash") : t("Moved {n} to trash", { n: gone.length }));
  }

  function tagPicked(tag: string) {
    const next = tag.trim();
    const current = dataRef.current;
    if (!next || !current || pickedNotes.length === 0) return;
    const ids = new Set(pickedNotes);
    patch({
      notes: current.notes.map((note) => (ids.has(note.id) && !note.tags.includes(next) ? { ...note, tags: [...note.tags, next], edited: Date.now() } : note)),
    });
    setTagDraft("");
    setTagMany(false);
    setPickedNotes([]);
    toast.success(t("Tagged"));
  }

  function trashNote(id: string) {
    const current = dataRef.current;
    if (!current) return;
    const note = current.notes.find((item) => item.id === id);
    if (!note) return;
    patch({
      notes: current.notes.filter((item) => item.id !== id),
      trash: [{ ...note, trashedAt: Date.now() }, ...current.trash],
    });
    setEditingId(null);
    toast.success(t("Moved to trash"));
  }

  function restoreNote(id: string) {
    const current = dataRef.current;
    if (!current) return;
    const note = current.trash.find((item) => item.id === id);
    if (!note) return;
    const { trashedAt: _trashed, ...restored } = note;
    patch({ notes: [...current.notes, restored], trash: current.trash.filter((item) => item.id !== id) });
    if (isPageType(restored.type)) toast(t("Restored. It stays off the timeline."));
    else toast.success(t("Note restored"));
  }

  function deleteForever(id: string) {
    if (!dataRef.current) return;
    setConfirm({
      title: t("Delete permanently"),
      message: t("This note will be permanently deleted and cannot be recovered."),
      confirmLabel: t("Delete"),
      onConfirm: () => {
        const current = dataRef.current;
        if (!current) return;
        patch({ trash: current.trash.filter((item) => item.id !== id) });
        setConfirm(null);
        toast.success(t("Note deleted"));
      },
    });
  }

  function removeSample() {
    const current = dataRef.current;
    if (!current) return;
    const notes = current.notes.filter((note) => !note.id.startsWith("sample-"));
    patch({ notes });
    toast.success(notes.length === current.notes.length ? t("No sample notes left") : t("Sample removed"));
  }

  function loadSample() {
    const current = dataRef.current;
    if (!current) return;
    const owned = new Set([...current.notes, ...current.trash].map((note) => note.id));
    const extras = sampleNotes(Date.now()).filter((note) => !owned.has(note.id) && !isPageType(note.type));
    if (extras.length === 0) {
      toast(t("Sample is already in the timeline"));
      return;
    }
    patch({ notes: [...current.notes, ...extras] });
    rememberScroll(0);
    skipRestore.current = true;
    setView("timeline");
    requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: 0 }));
    toast.success(t("Sample timeline added"));
  }

  function saveAgeSet(set: AgeSet) {
    const current = dataRef.current;
    if (!current) return;
    const made = ageNotes(set.birth, Date.now(), 0, set.id);
    if (made.length === 0) return;
    const kept = current.settings.ageSets.find((item) => item.id === set.id);
    const inferred = listedAgeSets(current.notes, []).find((item) => item.id === set.id)?.birth;
    const previous = kept?.birth ?? inferred;
    const sameDay = previous != null && previous.year === set.birth.year && previous.month === set.birth.month && previous.day === set.birth.day;
    const hasYears = current.notes.some((note) => parseAgeId(note.id)?.setId === set.id);
    const ageSets = [...current.settings.ageSets.filter((item) => item.id !== set.id), set];
    if (sameDay && hasYears) {
      patch({ settings: { ...current.settings, ageSets } });
      toast.success(set.name ? t("Name saved") : t("Saved"));
      return;
    }
    const next = replaceAgeSet(current.notes, current.trash, made, set.id);
    patch({ ...next, settings: { ...current.settings, ageSets } });
    toast.success(made.length === 1 ? t("1 age laid.") : t("{n} ages laid.", { n: made.length }));
  }

  function removeAgeSet(id: string, name: string) {
    const label = name.trim();
    setConfirm({
      title: t("Remove this life"),
      message: label
        ? t("Remove {name}? Its years leave the timeline and the trash.", { name: label })
        : t("Remove these years? They leave the timeline and the trash."),
      confirmLabel: t("Remove"),
      onConfirm: () => {
        const current = dataRef.current;
        if (!current) return;
        const next = replaceAgeSet(current.notes, current.trash, [], id);
        patch({ ...next, settings: { ...current.settings, ageSets: current.settings.ageSets.filter((item) => item.id !== id) } });
        setConfirm(null);
        toast.success(t("Years removed"));
      },
    });
  }

  function clearAll() {
    setConfirm({
      title: t("Clear all data"),
      message: t("This permanently deletes every note and everything in the trash. Layout settings stay."),
      confirmLabel: t("Clear all"),
      onConfirm: () => {
        if (!dataRef.current) return;
        patch({ notes: [], trash: [] }, false, true);
        setConfirm(null);
        setView("timeline");
        toast.success(t("All notes cleared"));
      },
    });
  }

  function emptyTrash() {
    const count = dataRef.current?.trash.length ?? 0;
    if (count === 0) {
      toast(t("Trash is already empty"));
      return;
    }
    setConfirm({
      title: "Empty trash",
      message: count === 1 ? t("Permanently delete {n} note? This cannot be undone.", { n: count }) : t("Permanently delete {n} notes? This cannot be undone.", { n: count }),
      confirmLabel: "Empty trash",
      onConfirm: () => {
        patch({ trash: [] });
        setConfirm(null);
        toast.success(t("Trash emptied"));
      },
    });
  }

  function restoreAll() {
    const current = dataRef.current;
    if (!current || current.trash.length === 0) {
      toast(t("Trash is empty"));
      return;
    }
    const count = current.trash.length;
    patch({
      notes: [...current.notes, ...current.trash.map(({ trashedAt: _trashed, ...note }) => note)],
      trash: [],
    });
    toast.success(count === 1 ? t("Restored {n} note", { n: count }) : t("Restored {n} notes", { n: count }));
  }

  async function exportJson() {
    const current = dataRef.current;
    if (!current) return;
    const result = await downloadJson(exportFilename(), exportPayload(await materializeNotes(current.notes), await materializeNotes(current.trash)));
    if (result === "saved") toast.success(t("Exported"));
    else if (result === "blocked") toast.error(t("The browser blocked the save window. Open TLNotes in its own tab and export again."));
  }

  async function exportCalendar() {
    const current = dataRef.current;
    if (!current) return;
    const notes = calendarNotes(current.notes);
    if (notes.length === 0) {
      toast(t("Nothing dated to put on a calendar"));
      return;
    }
    const result = await downloadText("tlnotes.ics", notesToIcs(notes), "text/calendar");
    if (result === "saved") toast.success(t("Calendar exported"));
    else if (result === "blocked") toast.error(t("The browser blocked the save window. Open TLNotes in its own tab and export again."));
  }

  function mergeCalendar(incoming: Note[]) {
    const current = dataRef.current;
    if (!current) return;
    const map = new Map(current.notes.map((note) => [note.id, note]));
    for (const note of incoming) {
      const previous = map.get(note.id);
      map.set(
        note.id,
        previous
          ? { ...previous, ...note, tags: note.tags.length > 0 ? note.tags : previous.tags, done: note.done ?? previous.done }
          : note,
      );
    }
    patch({ notes: [...map.values()] });
  }

  async function importPhoneCalendar() {
    let notes: Note[] = [];
    try {
      notes = await readPhoneCalendar();
    } catch {
      toast.error(t("The phone calendar could not be read. Allow calendar access and try again."));
      return;
    }
    if (notes.length === 0) {
      toast(t("The phone calendar had nothing in the past year or the next two years."));
      return;
    }
    setConfirm({
      title: t("Import the phone calendar"),
      message:
        notes.length === 1
          ? t("Add {n} event from this phone? A matching event is updated, not duplicated.", { n: notes.length })
          : t("Add {n} events from this phone? A matching event is updated, not duplicated.", { n: notes.length }),
      confirmLabel: t("Import"),
      onConfirm: () => {
        mergeCalendar(notes);
        setConfirm(null);
        setView("timeline");
        toast.success(t("Calendar imported"));
      },
    });
  }

  async function onFile(file: File) {
    const text = await file.text();
    if (file.name.toLowerCase().endsWith(".ics") || /BEGIN:VCALENDAR/i.test(text)) {
      const notes = parseIcs(text);
      if (!notes || notes.length === 0) {
        toast.error(t("That calendar file had nothing to add"));
        return;
      }
      setConfirm({
        title: t("Import calendar"),
        message: notes.length === 1 ? t("Add {n} item from the calendar? Matching notes are updated, not duplicated.", { n: notes.length }) : t("Add {n} items from the calendar? Matching notes are updated, not duplicated.", { n: notes.length }),
        confirmLabel: t("Import"),
        onConfirm: () => {
          mergeCalendar(notes);
          setConfirm(null);
          setView("timeline");
          toast.success(t("Calendar imported"));
        },
      });
      return;
    }
    try {
      const parsed = parseImport(JSON.parse(text));
      if (!parsed) {
        toast.error(t("That file is not a TLNotes backup"));
        return;
      }
      setConfirm({
        title: t("Import data"),
        message: t("Replace your timeline with {notes} and {trash} in the trash?", { notes: parsed.notes.length === 1 ? t("{n} note", { n: parsed.notes.length }) : t("{n} notes", { n: parsed.notes.length }), trash: parsed.trash.length }),
        confirmLabel: t("Import"),
        onConfirm: () => {
          if (!dataRef.current) return;
          patch({ notes: parsed.notes, trash: parsed.trash }, false, true);
          setConfirm(null);
          setFilters(defaultFilters());
          rememberScroll(0);
          skipRestore.current = true;
          setView("timeline");
          requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: 0 }));
          toast.success(t("Imported"));
        },
      });
    } catch {
      toast.error(t("Could not read that file"));
    }
  }

  const showingSample = data?.notes.some((note) => note.id.startsWith("sample-")) ?? false;
  const editing = data?.notes.find((note) => note.id === editingId) ?? null;
  const filtersActive = !filtersAreDefault(filters);
  const visible = data ? data.notes.filter((note) => !isPageType(note.type) && noteMatches(note, filters)) : [];
  const taskNotes = data ? data.notes.filter((note) => note.type === "task") : [];
  const corpusKey = `${view}:${taskMode}:${filters.types.join(",")}:${filters.tags.join(",")}:${data?.notes.map((note) => `${note.id}:${note.edited}`).join("|") ?? ""}:${data?.trash.map((note) => note.id).join("|") ?? ""}`;
  const searchCorpus = useMemo(() => {
    if (!data) return [];
    if (view === "trash") return data.trash;
    if (view === "settings") return [];
    return taskMode ? taskNotes : visible;
  }, [corpusKey]);
  const listed = useMemo(() => {
    const query = filters.search.trim();
    if (!query) return searchCorpus;
    return blendNotes(searchCorpus, rankNotes(searchCorpus, query, { stem: data?.settings.searchStem === true, fuzzy: data?.settings.searchFuzzy === true }), meaningScores);
  }, [searchCorpus, filters.search, data?.settings.searchStem, data?.settings.searchFuzzy, meaningScores]);
  useEffect(() => {
    if (!data) return;
    chooseModel(data.settings.searchModel);
  }, [data?.settings.searchModel]);
  useEffect(() => {
    if (!data || data.settings.searchModel === "off") return;
    const model = data.settings.searchModel;
    const notes = data.notes;
    let started = false;
    const run = () => {
      const now = embedStatus();
      if (started || now.state !== "ready" || now.model !== model) return;
      started = true;
      watchNotes(notes);
    };
    run();
    const stop = subscribeEmbed(run);
    return () => {
      stop();
    };
  }, [data?.settings.searchModel, data?.notes]);
  useEffect(() => {
    const query = filters.search.trim();
    if (!data?.settings.searchMeaning || !query || searchCorpus.length === 0) {
      setMeaningScores((current) => (current.size === 0 ? current : new Map()));
      return;
    }
    const corpus = searchCorpus;
    let cancel = false;
    void scoreMeaning(corpus, query).then((scores) => {
      if (!cancel) setMeaningScores(scores);
    });
    return () => {
      cancel = true;
    };
  }, [filters.search, data?.settings.searchMeaning, data?.settings.searchModel, corpusKey, embed.indexed, embed.state]);
  const composerPlaceholder = taskMode ? t("Write a task…") : t("Write a note…");
  const hasPeriod = visible.some((note) => note.type === "period");
  const visibleKey = visible.map((note) => `${note.id}:${note.edited}`).join("|");

  useLayoutEffect(() => {
    const root = scrollRef.current;
    if (!root || view !== "timeline" || taskMode) {
      publishPlace("");
      return;
    }
    spotsRef.current = collectSpots(root);
    publishPlace(placeFromSpots(spotsRef.current, root.scrollTop));
    const observer = new ResizeObserver(() => {
      const current = scrollRef.current;
      if (!current) return;
      spotsRef.current = collectSpots(current);
    });
    observer.observe(root);
    return () => observer.disconnect();
  }, [view, taskMode, visibleKey]);

  function resizeInput(element: HTMLTextAreaElement) {
    const cap = 200;
    const length = element.value.length;
    const shrinking = length < draftRef.current.length;
    if (!shrinking && element.clientHeight >= cap) return;
    if (!shrinking && element.scrollHeight <= element.clientHeight + 1) return;
    if (shrinking) element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, cap)}px`;
  }

  function rememberDraft(value: string) {
    const next = value.trim() !== "";
    setHasText((current) => (current === next ? current : next));
    draftRef.current = value;
  }

  function clearComposer() {
    draftRef.current = "";
    setHasText(false);
    const input = inputRef.current;
    if (!input) return;
    input.value = "";
    input.style.height = "auto";
  }

  useEffect(() => {
    const root = scrollRef.current;
    const nav = navRef.current;
    const active =
      data?.settings.cardWrap === true &&
      data.settings.toolbar === "float" &&
      data.settings.scopeCollapsed &&
      view === "timeline" &&
      !taskMode;
    if (!root) return;
    const cards = () => root.querySelectorAll<HTMLElement>("[data-card]");
    const periodRules = () => root.querySelectorAll<HTMLElement>("[data-period-end] .rule, [data-note-id] .rule");
    const clearRule = (rule: HTMLElement) => {
      rule.style.left = "";
      rule.style.right = "";
      const parent = rule.parentElement;
      if (!parent) return;
      parent.style.paddingLeft = "";
      parent.style.paddingRight = "";
    };
    const offsetShadow = (raw: string) => {
      if (!raw || raw === "none") return null;
      let best: { x: number; y: number; color: string } | null = null;
      for (const layer of raw.split(/,(?![^(]*\))/)) {
        const color = layer.match(/rgba?\([^)]+\)|hsla?\([^)]+\)|#[0-9a-fA-F]{3,8}/)?.[0] ?? "currentColor";
        const nums = layer
          .replace(/rgba?\([^)]+\)|hsla?\([^)]+\)|#[0-9a-fA-F]{3,8}/g, "")
          .trim()
          .split(/\s+/)
          .map((part) => parseFloat(part))
          .filter((part) => !Number.isNaN(part));
        const x = nums[0] ?? 0;
        const y = nums[1] ?? 0;
        const blur = nums[2] ?? 0;
        if (blur < 0.5 && (x > 0.5 || y > 0.5) && (!best || x + y > best.x + best.y)) best = { x, y, color };
      }
      return best;
    };
    type FaceMeasure = {
      look: string;
      cast: { x: number; y: number; color: string } | null;
      padT: number;
      padB: number;
      padL: number;
      padR: number;
      border: number;
      borderStyle: string;
      borderColor: string;
      plain: string;
      ring: number;
      ringColor: string;
    };
    const measured = new WeakMap<HTMLElement, FaceMeasure>();
    const lookNow = () => {
      const root = document.documentElement;
      return `${root.dataset.theme ?? ""}|${root.dataset.scheme ?? ""}|${root.dataset.size ?? ""}|${root.dataset.face ?? ""}`;
    };
    const shadowLayers = (raw: string) => (raw && raw !== "none" ? raw.split(/,(?![^(]*\))/) : []);
    const layerNums = (layer: string) =>
      layer
        .replace(/rgba?\([^)]+\)|hsla?\([^)]+\)|#[0-9a-fA-F]{3,8}/g, "")
        .trim()
        .split(/\s+/)
        .map((part) => parseFloat(part))
        .filter((part) => !Number.isNaN(part));
    const measureFace = (face: HTMLElement): FaceMeasure => {
      const look = lookNow();
      const cached = measured.get(face);
      if (cached && cached.look === look) return cached;
      if (face.style.boxShadow) face.style.boxShadow = "";
      const metrics = getComputedStyle(face);
      const slack = 12;
      const raw = metrics.boxShadow;
      let ring = 0;
      let ringColor = "";
      const plain = shadowLayers(raw).filter((layer) => {
        if (/\binset\b/.test(layer)) return true;
        const nums = layerNums(layer);
        const blur = nums[2] ?? 0;
        const offset = (nums[0] ?? 0) > 0.5 || (nums[1] ?? 0) > 0.5;
        if (!offset && blur < 0.5 && Math.abs(nums[0] ?? 0) < 0.5 && Math.abs(nums[1] ?? 0) < 0.5 && (nums[3] ?? 0) > 0.5) {
          ring = nums[3];
          ringColor = layer.match(/rgba?\([^)]+\)|hsla?\([^)]+\)|#[0-9a-fA-F]{3,8}/)?.[0] ?? "";
        }
        return blur >= 0.5 || !offset;
      });
      const entry: FaceMeasure = {
        look,
        cast: offsetShadow(raw),
        padT: (parseFloat(metrics.marginTop) || 0) + slack,
        padB: (parseFloat(metrics.marginBottom) || 0) + slack,
        padL: (parseFloat(metrics.marginLeft) || 0) + slack,
        padR: (parseFloat(metrics.marginRight) || 0) + slack,
        border: parseFloat(metrics.borderTopWidth) || 1,
        borderStyle: metrics.borderTopStyle,
        borderColor: metrics.borderTopStyle === "none" ? "" : metrics.borderTopColor,
        plain: plain.join(", ") || "none",
        ring,
        ringColor,
      };
      measured.set(face, entry);
      return entry;
    };
    const rest = (card: HTMLElement) => {
      card.style.removeProperty("--card-beside");
      delete card.dataset.stepping;
      const face = card.querySelector<HTMLElement>("[data-kind]");
      if (face) {
        face.style.removeProperty("clip-path");
        face.style.removeProperty("--step-foot");
        face.style.removeProperty("filter");
        face.style.removeProperty("box-shadow");
        face.style.removeProperty("z-index");
      }
      card.querySelectorAll(".card-step-line path").forEach((path) => path.setAttribute("d", ""));
      const shade = card.querySelector<SVGPathElement>(".card-step-shadow path");
      if (shade) shade.setAttribute("d", "");
      const host = card.querySelector<HTMLElement>("article");
      if (host) {
        host.style.height = "";
        delete host.dataset.stepH;
      }
      const prose = card.querySelector<HTMLElement>("[data-prose]");
      if (prose) {
        prose.style.maxHeight = "";
        prose.style.overflow = "";
        delete prose.dataset.stepH;
      }
      const foot = card.querySelector<HTMLElement>(".card-foot");
      if (foot) {
        foot.style.maxHeight = "";
        foot.style.overflow = "";
        delete foot.dataset.stepH;
      }
      const bow = card.querySelector<HTMLElement>(".card-bow");
      if (!bow) return;
      bow.style.width = "0px";
      bow.style.height = "0px";
      bow.style.marginTop = "0px";
      bow.style.shapeOutside = "";
    };
    if (!active || !nav) {
      for (const card of cards()) rest(card);
      for (const rule of periodRules()) clearRule(rule);
      return;
    }
    const near = new Set<HTMLElement>();
    let frame = 0;
    const paint = () => {
      frame = 0;
      const navBox = nav.getBoundingClientRect();
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const gap = 0.75 * rem;
      const lead = 1.75 * rem;
      const side = root.getAttribute("data-card-wrap") === "left" ? "left" : "right";
      const zoneTop = navBox.top - lead;
      const zoneBot = navBox.bottom + lead;
      for (const card of near) {
        const face = card.querySelector<HTMLElement>("[data-kind]");
        if (!face) continue;
        const box = face.getBoundingClientRect();
        const measuredFace = measureFace(face);
        const cast = measuredFace.cast;
        const overlapTop = Math.max(box.top, zoneTop);
        const overlapBot = Math.min(box.bottom, zoneBot);
        const overlap = overlapBot - overlapTop;
        let depth = side === "right" ? box.right - (navBox.left - gap) : navBox.right + gap - box.left;
        if (side === "right" && cast) depth += cast.x;
        depth = Math.min(depth, box.width - 8);
        if (overlap <= 0.5 || depth <= 0.5 || box.height < 1 || box.width < 1) {
          rest(card);
          continue;
        }
        card.dataset.stepping = "1";
        const host = face.closest("article");
        if (host && !host.dataset.stepH) {
          const resting = host.offsetHeight;
          if (resting > 0) {
            host.dataset.stepH = String(resting);
            host.style.height = `${resting}px`;
          }
        }
        const y0 = Math.max(0, overlapTop - box.top);
        const y1 = Math.min(box.height, overlapBot - box.top);
        const { padT, padB, padL, padR } = measuredFace;
        const width = box.width;
        const height = box.height;
        const px = (x: number, y: number) => `${x.toFixed(1)}px ${y.toFixed(1)}px`;
        const inner = side === "right" ? width - depth : depth;
        const far = side === "right" ? width + padR : -padL;
        const near = side === "right" ? -padL : width + padR;
        const pts: string[] = [px(near, -padT)];
        if (y0 <= 0.5) pts.push(px(inner, -padT));
        else {
          pts.push(px(far, -padT));
          pts.push(px(far, y0));
          pts.push(px(inner, y0));
        }
        if (y1 >= height - 0.5) pts.push(px(inner, height + padB));
        else {
          pts.push(px(inner, y1));
          pts.push(px(far, y1));
          pts.push(px(far, height + padB));
        }
        pts.push(px(near, height + padB));
        face.style.clipPath = `polygon(${pts.join(",")})`;
        if (cast) {
          face.style.boxShadow = measuredFace.plain;
          face.style.filter = "";
          face.style.zIndex = "1";
        }
        const shade = host?.querySelector<SVGPathElement>(".card-step-shadow path");
        if (shade && host && cast) {
          const hostBox = host.getBoundingClientRect();
          const ox = box.left - hostBox.left + cast.x;
          const oy = box.top - hostBox.top + cast.y;
          const at = (x: number, y: number) => `${(ox + x).toFixed(1)} ${(oy + y).toFixed(1)}`;
          const edge: string[] = [];
          if (side === "right") {
            edge.push(`M ${at(0, 0)}`);
            if (y0 <= 0.5) edge.push(`L ${at(inner, 0)}`);
            else edge.push(`L ${at(width, 0)}`, `L ${at(width, y0)}`, `L ${at(inner, y0)}`);
            if (y1 >= height - 0.5) edge.push(`L ${at(inner, height)}`);
            else edge.push(`L ${at(inner, y1)}`, `L ${at(width, y1)}`, `L ${at(width, height)}`);
            edge.push(`L ${at(0, height)}`, "Z");
          } else {
            edge.push(`M ${at(width, 0)}`);
            if (y0 <= 0.5) edge.push(`L ${at(inner, 0)}`);
            else edge.push(`L ${at(0, 0)}`, `L ${at(0, y0)}`, `L ${at(inner, y0)}`);
            if (y1 >= height - 0.5) edge.push(`L ${at(inner, height)}`);
            else edge.push(`L ${at(inner, y1)}`, `L ${at(0, y1)}`, `L ${at(0, height)}`);
            edge.push(`L ${at(width, height)}`, "Z");
          }
          shade.setAttribute("fill", cast.color);
          shade.setAttribute("d", edge.join(" "));
        } else if (shade) shade.setAttribute("d", "");
        const ringPath = host?.querySelector<SVGPathElement>(".card-step-line [data-step='ring']");
        const outerPath = host?.querySelector<SVGPathElement>(".card-step-line [data-step='outer']");
        const innerPath = host?.querySelector<SVGPathElement>(".card-step-line [data-step='inner']");
        if (outerPath && host) {
          const hostBox = host.getBoundingClientRect();
          const ox = box.left - hostBox.left;
          const oy = box.top - hostBox.top;
          const border = measuredFace.border;
          const color = measuredFace.borderColor;
          const local: { x: number; y: number }[] = [];
          if (side === "right") {
            if (y0 > 0.5) local.push({ x: width, y: y0 }, { x: inner, y: y0 });
            else local.push({ x: inner, y: 0 });
            if (y1 < height - 0.5) local.push({ x: inner, y: y1 }, { x: width, y: y1 });
            else local.push({ x: inner, y: height });
          } else if (y0 > 0.5) local.push({ x: 0, y: y0 }, { x: inner, y: y0 });
          else local.push({ x: inner, y: 0 });
          if (side === "left") {
            if (y1 < height - 0.5) local.push({ x: inner, y: y1 }, { x: 0, y: y1 });
            else local.push({ x: inner, y: height });
          }
          const shift = (points: { x: number; y: number }[], distance: number) => {
            const normals: { x: number; y: number }[] = [];
            for (let i = 0; i < points.length - 1; i++) {
              const a = points[i];
              const b = points[i + 1];
              const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
              normals.push({ x: -(b.y - a.y) / len, y: (b.x - a.x) / len });
            }
            return points.map((point, index) => {
              const before = normals[Math.max(0, index - 1)];
              const after = normals[Math.min(normals.length - 1, index)];
              const end = index === 0 || index === points.length - 1;
              const nx = end ? (index === 0 ? after.x : before.x) : before.x + after.x;
              const ny = end ? (index === 0 ? after.y : before.y) : before.y + after.y;
              return { x: point.x + nx * distance, y: point.y + ny * distance };
            });
          };
          const draw = (path: SVGPathElement | null | undefined, points: { x: number; y: number }[]) => {
            if (!path) return;
            path.setAttribute(
              "d",
              points.map((point, index) => `${index ? "L" : "M"} ${(ox + point.x).toFixed(1)} ${(oy + point.y).toFixed(1)}`).join(" "),
            );
          };
          if (local.length > 1 && measuredFace.borderStyle === "double") {
            const stripe = Math.max(1, Math.round(border / 3));
            draw(outerPath, shift(local, stripe / 2));
            draw(innerPath, shift(local, border - stripe / 2));
            outerPath.style.stroke = color || "var(--color-border)";
            outerPath.style.strokeWidth = `${stripe}px`;
            if (innerPath) {
              innerPath.style.stroke = color || "var(--color-border)";
              innerPath.style.strokeWidth = `${stripe}px`;
            }
            if (ringPath && measuredFace.ring > 0) {
              draw(ringPath, shift(local, -measuredFace.ring / 2));
              ringPath.style.stroke = measuredFace.ringColor;
              ringPath.style.strokeWidth = `${measuredFace.ring}px`;
            } else ringPath?.setAttribute("d", "");
          } else {
            draw(outerPath, local);
            outerPath.style.stroke = color || "var(--color-border)";
            outerPath.style.strokeWidth = `${Math.max(border, 1)}px`;
            innerPath?.setAttribute("d", "");
            ringPath?.setAttribute("d", "");
          }
        }
        const footBand = 2.75 * rem;
        const foot = face.querySelector<HTMLElement>(".card-foot");
        if (foot && !foot.dataset.stepH) {
          const restingFoot = foot.offsetHeight;
          if (restingFoot > 0) {
            foot.dataset.stepH = String(restingFoot);
            foot.style.maxHeight = `${restingFoot}px`;
            foot.style.overflow = "hidden";
          }
        }
        face.style.setProperty("--step-foot", y1 > height - footBand && y0 < height ? `${depth.toFixed(1)}px` : "0px");
        const prose = face.querySelector<HTMLElement>("[data-prose]");
        const bow = prose?.querySelector<HTMLElement>(".card-bow");
        if (!prose || !bow) continue;
        if (!prose.dataset.stepH) {
          const restingProse = prose.offsetHeight;
          if (restingProse > 0) {
            prose.dataset.stepH = String(restingProse);
            prose.style.maxHeight = `${restingProse}px`;
            prose.style.overflow = "hidden";
          }
        }
        const proseBox = prose.getBoundingClientRect();
        if (proseBox.height < 1) continue;
        const top = Math.max(0, overlapTop - proseBox.top);
        const bot = Math.min(proseBox.height, overlapBot - proseBox.top);
        const band = bot - top;
        if (band < 1) {
          bow.style.width = "0px";
          bow.style.height = "0px";
          bow.style.marginTop = "0px";
          bow.style.shapeOutside = "";
          continue;
        }
        bow.style.width = `${depth.toFixed(1)}px`;
        bow.style.height = `${band.toFixed(1)}px`;
        bow.style.marginTop = `${top.toFixed(1)}px`;
        bow.style.shapeOutside = "inset(0px)";
      }
      for (const rule of periodRules()) {
        const parent = rule.parentElement;
        if (!parent) continue;
        const parentBox = parent.getBoundingClientRect();
        const ruleBox = rule.getBoundingClientRect();
        const beside = Math.min(ruleBox.bottom, zoneBot) - Math.max(ruleBox.top, zoneTop);
        const inset = side === "right" ? parentBox.right - (navBox.left - gap) : navBox.right + gap - parentBox.left;
        if (beside <= 0 || inset <= 0.5) {
          clearRule(rule);
          continue;
        }
        const pull = `${Math.min(inset, parentBox.width - 8).toFixed(1)}px`;
        if (side === "right") {
          rule.style.right = pull;
          rule.style.left = "";
          parent.style.paddingRight = pull;
          parent.style.paddingLeft = "";
        } else {
          rule.style.left = pull;
          rule.style.right = "";
          parent.style.paddingLeft = pull;
          parent.style.paddingRight = "";
        }
      }
    };
    const schedule = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(paint);
    };
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const card = entry.target as HTMLElement;
          if (entry.isIntersecting) near.add(card);
          else {
            near.delete(card);
            rest(card);
          }
        }
        schedule();
      },
      { root, rootMargin: "120px 0px", threshold: 0 },
    );
    for (const card of cards()) observer.observe(card);
    const added = new MutationObserver(() => {
      for (const card of cards()) if (!near.has(card)) observer.observe(card);
    });
    added.observe(root, { childList: true, subtree: true });
    root.addEventListener("scroll", schedule, { passive: true });
    const resize = new ResizeObserver(schedule);
    resize.observe(root);
    resize.observe(nav);
    schedule();
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      added.disconnect();
      resize.disconnect();
      root.removeEventListener("scroll", schedule);
      for (const card of cards()) rest(card);
      for (const rule of periodRules()) clearRule(rule);
    };
  }, [data?.settings.cardWrap, data?.settings.toolbar, data?.settings.scopeCollapsed, view, taskMode]);

  const nav = data && !locked && (
    <Nav
      ref={navRef}
      float={data.settings.toolbar === "float"}
      view={view}
      taskMode={taskMode && view === "timeline"}
      searching={searchOpen || filters.search.trim() !== ""}
      filtering={filterOpen || (taskMode && view === "timeline" ? taskTags.length > 0 || taskSort !== "order" || showDone : filtersActive)}
      scopeCollapsed={data.settings.scopeCollapsed}
      rightHanded={data.settings.rightHanded}
      onTimeline={goPresent}
      onTasks={() => {
        if (view === "timeline" && taskMode) setTaskMode(false);
        else {
          setTaskMode(true);
          setView("timeline");
        }
      }}
      onSearch={() => setSearchOpen((open) => !open)}
      onFilter={() => setFilterOpen(true)}
      onScope={() => {
        const current = dataRef.current;
        if (!current) return;
        commit({ ...current, settings: { ...current.settings, scopeCollapsed: !current.settings.scopeCollapsed } });
      }}
      onSettings={() => setView("settings")}
    />
  );

  async function finishUnlock(notes: Note[]) {
    const settings = dataRef.current?.settings;
    if (!settings) return;
    const next = await acceptUnlocked(notes, settings);
    const settled = withUpdates(next.notes, next.trash);
    if (settled.notes !== next.notes || settled.trash !== next.trash) {
      next.notes = settled.notes;
      next.trash = settled.trash;
      savePersisted(next, true);
    }
    applyType(next.settings);
    dataRef.current = next;
    setData(next);
    setLocked(false);
    setDeviceUnlock(hasPasskey());
    rememberJournal(next.notes, next.trash, journalRemoved());
  }

  useLayoutEffect(() => {
    setSyncDoor(syncDoorMode());
  }, []);

  if (syncDoor) return <SyncDoor create={syncDoor === "new"} />;

  return (
    <div className="app-frame flex w-full flex-col overflow-hidden bg-bg text-fg">
      <div id="tl-safe-probe" />
      <Toaster
        theme="light"
        position="top-center"
        toastOptions={{
          style: {
            background: "var(--color-surface)",
            color: "var(--color-fg)",
            border: "1px solid var(--color-border)",
          },
        }}
      />
      <header id="tl-header" className="top-safe mx-auto flex w-full max-w-[52rem] shrink-0 items-center justify-between gap-3 bg-bg pb-2">
        <h1 ref={trailRef} className="flex min-w-0 items-baseline gap-2 overflow-hidden font-display text-2xl leading-none text-fg">
          <button type="button" data-mark="" aria-label={t("TLNotes")} className="shrink-0 text-xs font-semibold tracking-widest text-muted uppercase hover:text-primary" onClick={goPresent}>
            {compactMark ? "TLN" : "TLNotes"}
          </button>
          {view === "timeline" && !taskMode ? (
            <PlaceCrumb onOpen={openJump} onFit={requestFit} />
          ) : (
            <>
              <span className="shrink-0 text-muted/50">/</span>
              <span data-crumb="" className="truncate">{view === "settings" ? t("Settings") : view === "trash" ? t("Trash") : t("Tasks")}</span>
            </>
          )}
        </h1>
        {view === "timeline" && filtersActive && (
          <button type="button" className="shrink-0 text-sm font-semibold text-primary" onClick={() => setFilters(defaultFilters())}>
            {t("Clear filters")}
          </button>
        )}
      </header>
      {searchOpen && (
        <div className="mx-auto w-full max-w-[52rem] shrink-0 px-4 pb-2">
          <div className="flex items-center gap-2 rounded-full bg-surface px-3 lift">
            <Search className="size-4 shrink-0 text-muted" />
            <input
              ref={searchRef}
              value={filters.search}
              placeholder={
                view === "trash"
                  ? t("Search the trash")
                  : view === "settings"
                    ? t("Search follows the open view")
                    : taskMode
                      ? t("Search tasks")
                      : t("Search the timeline")
              }
              className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
              onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))}
              onKeyDown={(event) => {
                if (event.key === "Escape") setSearchOpen(false);
              }}
            />
            <button
              type="button"
              className="inline-flex size-10 items-center justify-center rounded-full text-muted"
              aria-label={t("Clear search")}
              onClick={() => {
                setFilters((current) => ({ ...current, search: "" }));
                setSearchOpen(false);
              }}
            >
              <X className="size-4" />
            </button>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {(
              [
                ["searchStem", t("Stem")],
                ["searchFuzzy", t("Fuzzy")],
                ["searchMeaning", t("Meaning")],
              ] as const
            ).map(([key, label]) => {
              const on = data?.settings[key] === true;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={on}
                  className={on ? "rounded-full bg-primary/15 px-3 py-1.5 text-sm text-fg" : "rounded-full bg-surface px-3 py-1.5 text-sm text-muted"}
                  onClick={() => {
                    const current = dataRef.current;
                    if (!current) return;
                    if (key !== "searchMeaning") {
                      commit({ ...current, settings: { ...current.settings, [key]: !current.settings[key] } });
                      return;
                    }
                    const searchMeaning = !current.settings.searchMeaning;
                    const searchModel = searchMeaning && current.settings.searchModel === "off" ? "e5" : current.settings.searchModel;
                    commit({ ...current, settings: { ...current.settings, searchMeaning, searchModel } });
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
          {data?.settings.searchMeaning && (
            <p className="mt-2 px-3 text-xs text-muted">
              {embed.state === "error"
                ? tLine(embed.detail) || t("The model did not load.")
                : embed.state !== "ready"
                  ? tLine(embed.detail) || t("Fetching the model…")
                  : embed.total > 0 && embed.indexed < embed.total
                    ? t("Reading the open view") + ` · ${embed.indexed}/${embed.total}`
                    : t("Meaning is included")}
            </p>
          )}
        </div>
      )}
      <div className="relative mx-auto min-h-0 w-full max-w-[52rem] flex-1">
        <div
          ref={scrollRef}
          className={cn(
            "h-full overflow-y-auto overscroll-contain px-4 [overflow-anchor:none]",
            data?.settings.toolbar === "strip" && "pb-12",
            data?.settings.toolbar === "float" &&
              data.settings.scopeCollapsed &&
              !data.settings.cardWrap &&
              view === "timeline" &&
              !taskMode &&
              (data.settings.rightHanded ? "pr-16" : "pl-16"),
          )}
          data-timeline-scroll
          data-card-wrap={
            data?.settings.cardWrap && data.settings.toolbar === "float" && data.settings.scopeCollapsed && view === "timeline" && !taskMode
              ? data.settings.rightHanded
                ? "right"
                : "left"
              : undefined
          }
          onScroll={(event) => {
            if (viewRef.current !== "timeline" || taskModeRef.current) return;
            const root = event.currentTarget;
            const top = root.scrollTop;
            if (scrollTimer.current) window.clearTimeout(scrollTimer.current);
            scrollTimer.current = window.setTimeout(() => rememberScroll(top), 400);
            if (placeFrame.current) return;
            placeFrame.current = window.requestAnimationFrame(() => {
              placeFrame.current = 0;
              publishPlace(placeFromSpots(spotsRef.current, root.scrollTop));
            });
          }}
        >
          {!data ? (
            <p className="pt-8 text-muted">{t("Opening your timeline…")}</p>
          ) : locked ? (
            <UnlockScreen
              passkey={deviceUnlock}
              onPassphrase={async (phrase) => finishUnlock(await unlockWithSecret(phrase, "passphrase"))}
              onRecovery={async (phrase) => finishUnlock(await unlockWithSecret(phrase, "recovery"))}
              onPasskey={async () => finishUnlock(await unlockWithPasskey())}
            />
          ) : view === "settings" ? (
            <div className="pt-2">
              <SettingsView
                notes={data.notes}
                trash={data.trash}
                ageSets={data.settings.ageSets}
                rightHanded={data.settings.rightHanded}
                toolbar={data.settings.toolbar}
                rule={data.settings.rule}
                face={data.settings.face}
                typeSize={data.settings.typeSize}
                theme={data.settings.theme}
                scheme={data.settings.scheme}
                language={data.settings.language}
                searchModel={data.settings.searchModel}
                shareEdit={data.settings.shareEdit}
                linkPreviews={data.settings.linkPreviews}
                picturesBrowser={data.settings.picturesBrowser}
                picturesSite={data.settings.picturesSite}
                enterSends={data.settings.enterSends}
                windowList={data.settings.windowList}
                onWindowList={(windowList) => {
                  const current = dataRef.current;
                  if (!current) return;
                  commit({ ...current, settings: { ...current.settings, windowList } });
                }}
                cardWrap={data.settings.cardWrap}
                onCardWrap={(cardWrap) => {
                  const current = dataRef.current;
                  if (!current) return;
                  commit({ ...current, settings: { ...current.settings, cardWrap } });
                }}
                pagePackage={data.settings.pagePackage}
                onPagePackage={(pagePackage) => {
                  const current = dataRef.current;
                  if (!current) return;
                  commit({ ...current, settings: { ...current.settings, pagePackage } });
                }}
                onPhoneCalendar={() => void importPhoneCalendar()}
                onLinkPreviews={(linkPreviews) => {
                  const current = dataRef.current;
                  if (!current) return;
                  commit({ ...current, settings: { ...current.settings, linkPreviews } });
                }}
                onPictures={(which, on) => {
                  const current = dataRef.current;
                  if (!current) return;
                  const next = {
                    ...current.settings,
                    picturesBrowser: which === "browser" ? on : current.settings.picturesBrowser,
                    picturesSite: which === "site" ? on : current.settings.picturesSite,
                  };
                  if (on) {
                    const agreed = window.confirm(
                      t("Pictures, including link previews, share this site's limited space with your notes. If that space fills, a new note may not be saved."),
                    );
                    if (!agreed) return;
                  } else if (!next.picturesBrowser && !next.picturesSite && [...current.notes, ...current.trash].some((note) => note.image?.startsWith("data:") || note.video?.startsWith("data:") || note.preview?.image?.startsWith("data:"))) {
                    const agreed = window.confirm(t("Pictures kept in this copy will be removed."));
                    if (!agreed) return;
                  }
                  notePictures(next.picturesBrowser, next.picturesSite);
                  commit({ ...current, settings: next });
                }}
                onEnterSends={(enterSends) => {
                  const current = dataRef.current;
                  if (!current) return;
                  commit({ ...current, settings: { ...current.settings, enterSends } });
                }}
                onShareEdit={(shareEdit) => {
                  const current = dataRef.current;
                  if (!current) return;
                  commit({ ...current, settings: { ...current.settings, shareEdit } });
                  toast.success(shareEdit ? t("Shares open in the editor") : t("Shares are added"));
                }}
                onSearchModel={(searchModel: SearchModel) => {
                  const current = dataRef.current;
                  if (!current) return;
                  commit({ ...current, settings: { ...current.settings, searchModel } });
                }}
                onExport={exportJson}
                onExportCalendar={exportCalendar}
                onImport={() => fileRef.current?.click()}
                onClear={clearAll}
                onViewTrash={() => setView("trash")}
                onRestoreAll={restoreAll}
                onEmptyTrash={emptyTrash}
                onToggleHand={() => {
                  const current = dataRef.current;
                  if (!current) return;
                  const rightHanded = !current.settings.rightHanded;
                  commit({ ...current, settings: { ...current.settings, rightHanded } });
                  toast.success(rightHanded ? t("Right-handed layout") : t("Left-handed layout"));
                }}
                onToggleToolbar={() => {
                  const current = dataRef.current;
                  if (!current) return;
                  const toolbar = current.settings.toolbar === "float" ? "strip" : "float";
                  commit({ ...current, settings: { ...current.settings, toolbar } });
                }}
                onRule={(rule) => {
                  const current = dataRef.current;
                  if (!current) return;
                  commit({ ...current, settings: { ...current.settings, rule } });
                }}
                onFace={(face: Face) => {
                  const current = dataRef.current;
                  if (!current) return;
                  commit({ ...current, settings: { ...current.settings, face } });
                }}
                onTheme={(theme: Theme) => {
                  const current = dataRef.current;
                  if (!current) return;
                  const scheme = theme === current.settings.theme ? current.settings.scheme : NATIVE_SCHEME[theme];
                  commit({ ...current, settings: { ...current.settings, theme, scheme } });
                }}
                onScheme={(scheme: Scheme) => {
                  const current = dataRef.current;
                  if (!current) return;
                  commit({ ...current, settings: { ...current.settings, scheme } });
                }}
                onTypeSize={(typeSize: TypeSize) => {
                  const current = dataRef.current;
                  if (!current) return;
                  commit({ ...current, settings: { ...current.settings, typeSize } });
                }}
                onLanguage={(language: string) => {
                  const current = dataRef.current;
                  if (!current) return;
                  commit({ ...current, settings: { ...current.settings, language } });
                }}
                onSample={loadSample}
                onAges={saveAgeSet}
                onRemoveAge={removeAgeSet}
                sealed={isVaultOn()}
                passkey={deviceUnlock}
                onSeal={async (passphrase) => {
                  const current = dataRef.current;
                  if (!current) throw new Error("The journal is not open.");
                  const recovery = await sealJournal(passphrase, current.notes, current.trash, current.settings);
                  setDeviceUnlock(false);
                  return recovery;
                }}
                onUnseal={() => {
                  setConfirm({
                    title: "Remove the seal",
                    message: t("The notes will sit on this device unsealed."),
                    confirmLabel: t("Remove"),
                    onConfirm: () => {
                      const current = dataRef.current;
                      if (!current) return;
                      void unsealJournal(current.notes, current.trash, current.settings)
                        .then(() => {
                          setDeviceUnlock(false);
                          setConfirm(null);
                          toast.success(t("The seal is removed"));
                        })
                        .catch((error: unknown) => {
                          setConfirm(null);
                          toast.error(error instanceof Error ? tLine(error.message) : t("The seal is still there."));
                        });
                    },
                  });
                  return Promise.resolve();
                }}
                onChangePassphrase={async (passphrase) => {
                  await changePassphrase(passphrase);
                  toast.success(t("Passphrase changed"));
                }}
                onNewRecovery={replaceRecovery}
                onEnrollDevice={async () => {
                  await enrollPasskey();
                  setDeviceUnlock(true);
                  toast.success(t("This device can open the journal"));
                }}
                onRemoveDevice={async () => {
                  await removePasskey();
                  setDeviceUnlock(false);
                  toast.success(t("Device unlock removed"));
                }}
                onLock={async () => {
                  const current = dataRef.current;
                  if (!current) return;
                  savePersisted(current);
                  await whenSaved();
                  const settings = current.settings;
                  lockVault();
                  const hidden = { notes: [], trash: [], settings };
                  dataRef.current = hidden;
                  setData(hidden);
                  setLocked(true);
                  setView("timeline");
                }}
              />
            </div>
          ) : view === "trash" ? (
            <div className="pt-2">
              <TrashView
              trash={data.trash}
              query={filters.search}
              stem={data.settings.searchStem}
              fuzzy={data.settings.searchFuzzy}
              meaning={data.settings.searchMeaning ? meaningScores : noMeaning}
              onBack={() => setView("settings")}
              onRestore={restoreNote}
              onDelete={deleteForever}
            />
            </div>
          ) : taskMode ? (
            <div className="pt-2">
              <TaskList
                notes={taskNotes}
                tasksHidden={false}
                query={filters.search}
                flashId={flashId}
                showDone={showDone}
                picked={taskTags}
                sort={taskSort}
                onPicked={setTaskTags}
                onShowDone={setShowDone}
                onEdit={setEditingId}
                onTrash={trashNote}
                onToggleDone={toggleDone}
                onArrange={arrangeTasks}
                onMoved={glow}
                rightHanded={data.settings.rightHanded}
                toolbar={data.settings.toolbar}
                onShowTasks={() => undefined}
              />
            </div>
          ) : data.notes.length === 0 ? (
            <div className="pt-10">
              <h2 className="font-display text-3xl text-balance text-fg">{t("No notes yet")}</h2>
              <p className="mt-2 max-w-md text-pretty text-muted">
                {t("Write below. A draft keeps the time you wrote it. Make it an event to pin a date, or a period to draw a line down the days it covers.")}
              </p>
              <button type="button" className={`${btnPrimary} mt-5`} onClick={loadSample}>
                {t("Load a sample timeline")}
              </button>
            </div>
          ) : visible.length === 0 ? (
            <div className="pt-10">
              <h2 className="font-display text-3xl text-fg">{t("Nothing matches")}</h2>
              <p className="mt-2 text-pretty text-muted">{t("The notes are still here. The filters are hiding them.")}</p>
              <button type="button" className={`${btnPrimary} mt-5`} onClick={() => setFilters(defaultFilters())}>
                {t("Clear filters")}
              </button>
            </div>
          ) : (
            <div className="pt-2">
              {showingSample && (
                <div className="mb-4 flex items-start justify-between gap-3 rounded-xl bg-surface px-3 py-3 lift">
                  <p className="text-sm text-pretty text-muted">
                    {t("A sample life, so the colored lines have eras to hold. Your notes stay on this device.")}
                  </p>
                  <button type="button" className="shrink-0 text-sm font-semibold text-primary" onClick={removeSample}>
                    {t("Remove")}
                  </button>
                </div>
              )}
              <FilterChips
                filters={filters}
                onSearch={() => setFilters((current) => ({ ...current, search: "" }))}
                onTag={(tag) => setFilters((current) => ({ ...current, tags: current.tags.filter((item) => item !== tag) }))}
                onType={(type) => setFilters((current) => ({ ...current, types: current.types.includes(type) ? current.types : [...current.types, type] }))}
              />
              {filters.search.trim() ? (
                <Timeline
                  notes={listed}
                  query={filters.search}
                  flashId={flashId}
                  scopeCollapsed={data.settings.scopeCollapsed}
                  rightHanded={data.settings.rightHanded}
                  showPeriodHint={false}
                  flat
                  onEdit={setEditingId}
                  onHold={holdNote}
                  onSweep={sweepNote}
                  onClear={() => setPickedNotes([])}
                  picked={pickedNotes}
                  picking={pickedNotes.length > 0}
                  onTrash={trashNote}
                  onToggleDone={toggleDone}
                  onToggleTag={(tag) =>
                    setFilters((current) => ({
                      ...current,
                      tags: current.tags.includes(tag) ? current.tags.filter((item) => item !== tag) : [...current.tags, tag],
                    }))
                  }
                  windowList={data.settings.windowList}
                  awaitPreview={data.settings.linkPreviews !== false}
                />
              ) : (
                <Timeline
                  notes={visible}
                  query={filters.search}
                  flashId={flashId}
                  scopeCollapsed={data.settings.scopeCollapsed}
                  rightHanded={data.settings.rightHanded}
                  showPeriodHint={!hasPeriod && !filtersActive}
                  onEdit={setEditingId}
                  onHold={holdNote}
                  onSweep={sweepNote}
                  onClear={() => setPickedNotes([])}
                  picked={pickedNotes}
                  picking={pickedNotes.length > 0}
                  onTrash={trashNote}
                  onToggleDone={toggleDone}
                  onToggleTag={(tag) =>
                    setFilters((current) => ({
                      ...current,
                      tags: current.tags.includes(tag) ? current.tags.filter((item) => item !== tag) : [...current.tags, tag],
                    }))
                  }
                  windowList={data.settings.windowList}
                  awaitPreview={data.settings.linkPreviews !== false}
                />
              )}
            </div>
          )}
        </div>
        {data?.settings.toolbar === "float" && nav}
        {data?.settings.toolbar === "strip" && (
          <div
            className={cn(
              "pointer-events-none absolute inset-x-0 bottom-0 z-20 flex bg-transparent px-2 py-3",
              data.settings.rightHanded ? "justify-end" : "justify-start",
            )}
          >
            {nav}
          </div>
        )}
      </div>
      {!locked && pickedNotes.length > 0 && (
        <div className="pick-bar relative z-10 mx-auto flex w-full max-w-[52rem] items-center justify-between gap-2 bg-surface px-3 py-2">
          <span className="text-sm font-semibold text-fg">{t("{n} selected", { n: pickedNotes.length })}</span>
          <div className="flex gap-2">
            <button type="button" className="text-sm font-semibold text-primary" onClick={() => void copyPicked()}>
              {t("Copy")}
            </button>
            <button type="button" className="text-sm font-semibold text-primary" onClick={() => setTagMany(true)}>
              {t("Tag")}
            </button>
            <button type="button" className="text-sm font-semibold text-fg" onClick={trashPicked}>
              {t("Trash")}
            </button>
            <button type="button" className="text-sm font-semibold text-muted" onClick={() => setPickedNotes([])}>
              {t("Done")}
            </button>
          </div>
        </div>
      )}
      {!locked && (
      <form
        id="tl-composer"
        className="composer relative z-10 mx-auto w-full max-w-[52rem] shrink-0 border-t border-border bg-surface px-3 pt-2"
        onSubmit={(event) => {
          event.preventDefault();
          addNote();
        }}
      >
        <div className="flex items-end gap-2">
          <div className="relative min-w-0 flex-1">
            {(held.image || held.video) && (
              <div className="mb-1 flex items-center gap-2">
                {held.image ? (
                  <span className="relative">
                    <img src={held.image} alt="" className="h-12 w-16 rounded-md object-cover" />
                    <button type="button" className="absolute -top-1 -right-1 inline-flex size-5 items-center justify-center rounded-full bg-fg text-bg" aria-label={t("Remove picture")} onClick={() => setHeld((current) => ({ ...current, image: "" }))}>
                      <X className="size-4" />
                    </button>
                  </span>
                ) : null}
                {held.video ? (
                  <span className="relative">
                    <video src={held.video} muted playsInline className="h-12 w-16 rounded-md bg-bg object-cover" />
                    <button type="button" className="absolute -top-1 -right-1 inline-flex size-5 items-center justify-center rounded-full bg-fg text-bg" aria-label={t("Remove clip")} onClick={() => setHeld((current) => ({ ...current, video: "" }))}>
                      <X className="size-4" />
                    </button>
                  </span>
                ) : null}
              </div>
            )}
            <textarea
              id="noteInput"
              ref={inputRef}
              rows={1}
              placeholder={composerPlaceholder}
              suppressHydrationWarning
              className="max-h-[200px] min-h-11 w-full resize-none bg-transparent py-2.5 pr-11 text-base leading-normal text-fg outline-none placeholder:text-muted"
              onChange={(event) => {
                resizeInput(event.currentTarget);
                rememberDraft(event.target.value);
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                const send = data?.settings.enterSends === true ? !event.shiftKey : event.shiftKey;
                if (!send) return;
                event.preventDefault();
                addNote();
              }}
              onPaste={pasteMedia}
            />
            <button
              type="button"
              className="absolute right-0 bottom-0 inline-flex size-11 items-center justify-center text-muted hover:text-fg disabled:opacity-40"
              aria-label={t("Attach a picture or clip")}
              disabled={shrinking}
              onClick={() => mediaRef.current?.click()}
            >
              <Paperclip className="size-4" />
            </button>
          </div>
          <button id="addButton" type="submit" className={btnPrimary} disabled={shrinking || (!hasText && !held.image && !held.video)}>
            {t("Add")}
          </button>
        </div>
      </form>
      )}
      <input
        ref={mediaRef}
        type="file"
        accept="image/*,video/*"
        className="hidden"
        suppressHydrationWarning
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          void attachHeld(file);
        }}
      />
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json,text/calendar,.ics"
        className="hidden"
        suppressHydrationWarning
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void onFile(file);
        }}
      />
      <EditorDialog note={editing} corpus={data?.notes ?? []} onClose={() => setEditingId(null)} onSave={saveNote} onTrash={trashNote} />
      <FilterDialog
        open={filterOpen}
        notes={data?.notes ?? []}
        filters={filters}
        taskMode={taskMode && view === "timeline"}
        taskTags={taskTags}
        showDone={showDone}
        taskSort={taskSort}
        onClose={() => setFilterOpen(false)}
        onApply={(next) => {
          setFilters(next);
          setFilterOpen(false);
          toast.success(t("Filters applied"));
        }}
        onApplyTasks={(next) => {
          setTaskTags(next.tags);
          setShowDone(next.showDone);
          setTaskSort(next.sort);
          setFilterOpen(false);
          toast.success(t("Tasks filtered"));
        }}
      />
      <JumpDialog open={jumpOpen} place={jumpPlace} index={jumpIndex} onClose={() => setJumpOpen(false)} onJump={jumpTo} />
      <ConfirmDialog state={confirm} onCancel={() => setConfirm(null)} />
      <Modal open={tagMany} onOpenChange={setTagMany} seat="hand" title={t("Tag")} info={t("The tag is added to every selected note. Tags they already have stay.")}>
        <div className="flex gap-2">
          <input
            className="field"
            value={tagDraft}
            placeholder={t("A new tag")}
            onChange={(event) => setTagDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                tagPicked(tagDraft);
              }
            }}
          />
          <button type="button" className={btnPrimary} onClick={() => tagPicked(tagDraft)}>
            {t("Add")}
          </button>
        </div>
        <div className="mt-4 flex flex-wrap gap-1.5">
          {collectTags(data?.notes ?? [])
            .filter((tag) => tagDraft.trim() === "" || tag.toLowerCase().includes(tagDraft.trim().toLowerCase()))
            .map((tag) => (
              <button key={tag} type="button" className="rounded-full border border-border px-2.5 py-1 text-xs text-fg" onClick={() => tagPicked(tag)}>
                {tag}
              </button>
            ))}
        </div>
      </Modal>
    </div>
  );
}

function nowOffset(root: HTMLElement) {
  const mark = root.querySelector<HTMLElement>("[data-now]");
  if (!mark) return root.scrollTop;
  const gap = 12;
  const bottom = mark.getBoundingClientRect().bottom - root.getBoundingClientRect().top + root.scrollTop;
  return Math.max(0, bottom - root.clientHeight + gap);
}

function collectMarks(root: HTMLElement) {
  let year = 0;
  const map = new Map<number, string[]>();
  for (const mark of root.querySelectorAll<HTMLElement>("[data-mark]")) {
    if (mark.dataset.mark === "year") {
      year = Number(mark.dataset.label);
      if (!map.has(year)) map.set(year, []);
    } else if (mark.dataset.mark === "month" && year) {
      const label = mark.dataset.label ?? "";
      const months = map.get(year) ?? [];
      if (label && !months.includes(label)) months.push(label);
      map.set(year, months);
    }
  }
  return [...map.entries()].map(([yearNumber, months]) => ({ year: yearNumber, months }));
}

let placeNow = "";
const placeListeners = new Set<() => void>();

function subscribePlace(listener: () => void) {
  placeListeners.add(listener);
  return () => {
    placeListeners.delete(listener);
  };
}

function placeSnapshot() {
  return placeNow;
}

function publishPlace(next: string) {
  if (next === placeNow) return;
  placeNow = next;
  for (const listener of placeListeners) listener();
}

function PlaceCrumb({ onOpen, onFit }: { onOpen: () => void; onFit: () => void }) {
  const place = useSyncExternalStore(subscribePlace, placeSnapshot, placeSnapshot);
  useLayoutEffect(() => {
    onFit();
  }, [place, onFit]);
  if (!place) return null;
  return (
    <>
      <span className="shrink-0 text-muted/50">/</span>
      <button type="button" data-crumb="" className="min-w-0 shrink truncate text-left hover:text-primary" onClick={onOpen}>
        {place.split(" ").map((part) => uiNumeral(part)).join(" ")}
      </button>
    </>
  );
}

type Spot = { top: number; kind: string; label: string; day: string };

function collectSpots(root: HTMLElement): Spot[] {
  const origin = root.getBoundingClientRect().top - root.scrollTop;
  return [...root.querySelectorAll<HTMLElement>("[data-mark]")].map((mark) => ({
    top: mark.getBoundingClientRect().top - origin,
    kind: mark.dataset.mark ?? "",
    label: mark.dataset.label ?? "",
    day: mark.dataset.day ?? "",
  }));
}

function placeFromSpots(spots: Spot[], scrollTop: number) {
  const edge = scrollTop + 12;
  let year = "";
  let month = "";
  let day = "";
  let seen = false;
  for (const spot of spots) {
    if (spot.top > edge) break;
    seen = true;
    if (spot.kind === "year") {
      year = spot.label;
      month = "";
      day = "";
    } else if (spot.kind === "month") {
      month = spot.label;
      day = "";
    } else if (spot.kind === "day") {
      day = spot.day;
    }
  }
  if (!seen) return spots.find((spot) => spot.kind === "year")?.label ?? "";
  if (!year) return "";
  if (month && day) return `${year} ${month} ${day}`;
  if (month) return `${year} ${month}`;
  return year;
}

function Nav({
  ref,
  float,
  view,
  taskMode,
  searching,
  filtering,
  scopeCollapsed,
  rightHanded,
  onTimeline,
  onTasks,
  onSearch,
  onFilter,
  onScope,
  onSettings,
}: {
  ref?: Ref<HTMLElement>;
  float: boolean;
  view: View;
  taskMode: boolean;
  searching: boolean;
  filtering: boolean;
  scopeCollapsed: boolean;
  rightHanded: boolean;
  onTimeline: () => void;
  onTasks: () => void;
  onSearch: () => void;
  onFilter: () => void;
  onScope: () => void;
  onSettings: () => void;
}) {
  return (
    <nav
      ref={ref}
      className={cn(
        "pointer-events-auto gap-1.5 bg-transparent",
        float ? cn("absolute bottom-3 z-20 flex flex-col", rightHanded ? "nav-float-right" : "nav-float-left") : "flex",
      )}
      aria-label={t("Timeline navigation")}
    >
      <NavButton label="Present" active={view === "timeline" && !taskMode} onClick={onTimeline}>
        <Home className="size-5" />
      </NavButton>
      <NavButton label="Tasks" active={taskMode} onClick={onTasks}>
        <ListTodo className="size-5" />
      </NavButton>
      {view !== "settings" && (
        <NavButton label="Search" active={searching} onClick={onSearch}>
          <Search className="size-5" />
        </NavButton>
      )}
      {view === "timeline" && (
        <NavButton label={taskMode ? "Filter tasks" : "Filter by tags and type"} active={filtering} onClick={onFilter}>
          <Filter className="size-5" />
        </NavButton>
      )}
      {view === "timeline" && !taskMode && (
        <NavButton label={scopeCollapsed ? "Show scope column" : "Hide scope column"} active={false} onClick={onScope}>
          {scopeCollapsed ? <Eye className="size-5" /> : <EyeOff className="size-5" />}
        </NavButton>
      )}
      {view !== "settings" && view !== "trash" && (
        <NavButton label="Settings" active={false} onClick={onSettings}>
          <Settings className="size-5" />
        </NavButton>
      )}
    </nav>
  );
}

function NavButton({
  label,
  active,
  onClick,
  children,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={t(label)}
      aria-label={t(label)}
      aria-pressed={active}
      className={cn(
        "plaque inline-flex size-11 shrink-0 items-center justify-center rounded-full lift",
        active ? "bg-primary text-primary-fg" : "bg-surface text-fg",
      )}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function FilterChips({
  filters,
  onSearch,
  onTag,
  onType,
}: {
  filters: Filters;
  onSearch: () => void;
  onTag: (tag: string) => void;
  onType: (type: string) => void;
}) {
  const hidden = TIMELINE_TYPES.filter((type) => !filters.types.includes(type));
  if (!filters.search.trim() && filters.tags.length === 0 && hidden.length === 0) return null;
  return (
    <div className="mb-3 flex flex-wrap gap-1.5">
      {filters.search.trim() && <Chip onClear={onSearch}>{t("Search")}: {filters.search.trim()}</Chip>}
      {filters.tags.map((tag) => (
        <Chip key={tag} onClear={() => onTag(tag)}>
          {tag}
        </Chip>
      ))}
      {hidden.map((type) => (
        <Chip key={type} onClear={() => onType(type)}>
          {t("Hiding {type}", { type: typeLabel(type) })}
        </Chip>
      ))}
    </div>
  );
}

function Chip({ children, onClear }: { children: ReactNode; onClear: () => void }) {
  return (
    <span className="inline-flex h-8 items-center gap-1 rounded-full bg-primary pr-1 pl-3 text-xs font-medium text-primary-fg">
      {children}
      <button type="button" className="inline-flex size-6 items-center justify-center rounded-full bg-primary-fg/20" aria-label={t("Remove filter")} onClick={onClear}>
        <X className="size-3" />
      </button>
    </span>
  );
}
