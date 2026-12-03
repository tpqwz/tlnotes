import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { Download, Trash2, Upload } from "lucide-react";
import { formatBytes, typeLabel, type Note } from "@/lib/tl/model";
import { FACE_FAMILY, FACE_LABEL, FACES, NATIVE_SCHEME, RULE_LABEL, RULES, SCHEMES, THEME_LABEL, THEME_SWATCH, THEMES, TYPE_SIZE_LABEL, TYPE_SIZES, type Face, type Rule, type Scheme, type Settings, type Theme, type TypeSize } from "@/lib/tl/storage";
import { currentLanguage, formatUiDate, languageChoices, languageName, parseRoman, romanNumeral, speaksLanguage, systemLanguage, uiNumber } from "@/lib/tl/language";
import { lifeYears, listedAgeSets, newAgeSetId, type AgeSet } from "@/lib/tl/ages";
import { t, tLine } from "@/lib/tl/i18n";
import { chooseModel, embedStatus, subscribeEmbed, type EmbedStatus, type SearchModel } from "@/lib/tl/embed";
import { SealSection } from "@/components/tl/vault";
import { applyUpdate, checkForUpdate, getPwaSnapshot, promptInstall, subscribePwa } from "@/lib/tl/pwa";
import { chooseSyncFile, forgetSyncFile, subscribeSync, syncSnapshot } from "@/lib/tl/sync";
import { nativeAndroid, nativeApp, nativeSync } from "@/lib/tl/native-sync";
import { checkPagePackage } from "@/lib/tl/android-update";
import { btnGhost, btnInk, btnPrimary, btnSurface, InfoButton } from "@/components/tl/ui";

export function SettingsView({
  notes,
  trash,
  ageSets,
  rightHanded,
  onExport,
  onExportCalendar,
  onImport,
  onClear,
  onViewTrash,
  onRestoreAll,
  onEmptyTrash,
  onToggleHand,
  toolbar,
  onToggleToolbar,
  rule,
  onRule,
  face,
  typeSize,
  theme,
  scheme,
  language,
  onLanguage,
  onFace,
  onTheme,
  onScheme,
  onTypeSize,
  searchModel,
  onSearchModel,
  shareEdit,
  onShareEdit,
  linkPreviews,
  onLinkPreviews,
  picturesBrowser,
  picturesSite,
  onPictures,
  enterSends,
  onEnterSends,
  windowList,
  onWindowList,
  cardWrap,
  onCardWrap,
  pagePackage,
  onPagePackage,
  onPhoneCalendar,
  onSample,
  onAges,
  onRemoveAge,
  sealed,
  passkey,
  onSeal,
  onUnseal,
  onChangePassphrase,
  onNewRecovery,
  onEnrollDevice,
  onRemoveDevice,
  onLock,
}: {
  notes: Note[];
  trash: Note[];
  ageSets: AgeSet[];
  rightHanded: boolean;
  onExport: () => void;
  onExportCalendar: () => void;
  onImport: () => void;
  onClear: () => void;
  onViewTrash: () => void;
  onRestoreAll: () => void;
  onEmptyTrash: () => void;
  onToggleHand: () => void;
  toolbar: "float" | "strip";
  onToggleToolbar: () => void;
  rule: Rule;
  onRule: (rule: Rule) => void;
  face: Face;
  typeSize: TypeSize;
  theme: Theme;
  scheme: Scheme;
  language: string;
  onLanguage: (language: string) => void;
  onFace: (face: Face) => void;
  onTheme: (theme: Theme) => void;
  onScheme: (scheme: Scheme) => void;
  onTypeSize: (size: TypeSize) => void;
  searchModel: Settings["searchModel"];
  onSearchModel: (model: SearchModel) => void;
  shareEdit: boolean;
  onShareEdit: (shareEdit: boolean) => void;
  linkPreviews: boolean;
  onLinkPreviews: (linkPreviews: boolean) => void;
  picturesBrowser: boolean;
  picturesSite: boolean;
  onPictures: (which: "browser" | "site", on: boolean) => void;
  enterSends: boolean;
  onEnterSends: (enterSends: boolean) => void;
  windowList: boolean;
  onWindowList: (windowList: boolean) => void;
  cardWrap: boolean;
  onCardWrap: (cardWrap: boolean) => void;
  pagePackage: boolean;
  onPagePackage: (pagePackage: boolean) => void;
  onPhoneCalendar: () => void;
  onSample: () => void;
  onAges: (set: AgeSet) => void;
  onRemoveAge: (id: string, name: string) => void;
  sealed: boolean;
  passkey: boolean;
  onSeal: (passphrase: string) => Promise<string>;
  onUnseal: () => Promise<void>;
  onChangePassphrase: (passphrase: string) => Promise<void>;
  onNewRecovery: () => Promise<string>;
  onEnrollDevice: () => Promise<void>;
  onRemoveDevice: () => Promise<void>;
  onLock: () => Promise<void>;
}) {
  const pwa = useSyncExternalStore(subscribePwa, getPwaSnapshot, getPwaSnapshot);
  const sync = useSyncExternalStore(subscribeSync, syncSnapshot, syncSnapshot);
  const embed = useSyncExternalStore(subscribeEmbed, embedStatus, embedStatus);
  const showSync = nativeAndroid();
  const showShare = nativeApp();
  const showPictures = !nativeApp();
  const android = nativeAndroid();
  const phone = nativeSync();
  const [pageApk, setPageApk] = useState<"idle" | "checking" | "newer" | "current" | "unconfirmed">("idle");
  const [pageUrl, setPageUrl] = useState("");
  const sections = CONTENTS.filter((item) => (item.id !== "settings-sync" || showSync) && (item.id !== "settings-sharing" || showShare) && (item.id !== "settings-pictures" || showPictures));
  const bytes = new Blob([JSON.stringify({ notes, trash })]).size;
  const media = pictureStats([...notes, ...trash]);
  const room = useAllowance();
  const byType = notes.reduce<Record<string, number>>((counts, note) => {
    counts[note.type] = (counts[note.type] ?? 0) + 1;
    return counts;
  }, {});

  return (
    <div className={`settings-page pb-8${toolbar === "float" ? (rightHanded ? " settings-clear-right" : " settings-clear-left") : ""}`}>
      <nav aria-label={t("On this page")} className="sticky top-0 z-10 flex gap-x-3 overflow-x-auto border-b border-border bg-bg py-2 text-sm whitespace-nowrap">
        {sections.map((item) => (
          <button key={item.id} type="button" className="text-fg hover:text-primary" onClick={() => openSection(item.id)}>
            {t(item.title)}
          </button>
        ))}
      </nav>
      <Section
        id="settings-data"
        title="Data"
        about="JSON is a full backup, including the trash and any picture kept with a note. A calendar file is the iCalendar standard: events, dated tasks, and periods."
      >
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btnPrimary} onClick={onExport}>
            <Download className="size-4" />
            {t("Export JSON")}
          </button>
          <button type="button" className={btnSurface} onClick={onExportCalendar}>
            <Download className="size-4" />
            {t("Export calendar")}
          </button>
          <button type="button" className={btnSurface} onClick={onImport}>
            <Upload className="size-4" />
            {t("Import")}
          </button>
          <button type="button" className={btnInk} onClick={onClear}>
            {t("Clear all")}
          </button>
        </div>
      </Section>

      {showSync ? (
      <Section
        id="settings-sync"
        title="Sync"
        about="Choose a file this app can keep open, including one in a folder that already syncs, such as Syncthing. The permission stays, so the file is read and written on its own. The newer note is kept. A deletion travels too. The layout stays on this device. A sealed journal is not written there. Unseal on both devices, then seal again after."
      >
        <p className="text-sm text-pretty text-muted">{tLine(sync.detail)}</p>
        {sync.supported ? (
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={btnPrimary} onClick={() => void chooseSyncFile(false)}>
              {t("Use a sync file")}
            </button>
            <button type="button" className={btnSurface} onClick={() => void chooseSyncFile(true)}>
              {t("New sync file")}
            </button>
            {sync.name ? (
              <button type="button" className={btnInk} onClick={() => void forgetSyncFile()}>
                {t("Stop syncing")}
              </button>
            ) : null}
          </div>
        ) : null}
      </Section>
      ) : null}

      <Section id="settings-app" title="App" about={appStatus(pwa)}>
        <div className="flex flex-wrap gap-2">
          {pwa.canInstall && (
            <button type="button" className={btnPrimary} onClick={() => void promptInstall()}>
              {t("Install TLNotes")}
            </button>
          )}
          {pwa.update === "ready" ? (
            <button type="button" className={btnPrimary} onClick={() => void applyUpdate()}>
              {t("Update now")}
            </button>
          ) : (
            pwa.update !== "unsupported" && (
              <button type="button" className={btnSurface} disabled={pwa.update === "checking"} onClick={() => void checkForUpdate()}>
                {t("Check for updates")}
              </button>
            )
          )}
        </div>
        {android ? (
          <div className="mt-3 flex flex-col gap-2">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                aria-pressed={pagePackage}
                className={pagePackage ? `${btnPrimary} justify-center px-2` : `${btnSurface} justify-center px-2`}
                onClick={() => {
                  if (!pagePackage) onPagePackage(true);
                }}
              >
                {t("Website package")}
              </button>
              <button
                type="button"
                aria-pressed={!pagePackage}
                className={!pagePackage ? `${btnPrimary} justify-center px-2` : `${btnSurface} justify-center px-2`}
                onClick={() => {
                  if (pagePackage) onPagePackage(false);
                }}
              >
                {t("This package only")}
              </button>
              {pagePackage ? (
                <button
                  type="button"
                  className={btnSurface}
                  disabled={pageApk === "checking"}
                  onClick={() => {
                    setPageApk("checking");
                    void checkPagePackage().then((result) => {
                      setPageApk(result.state);
                      setPageUrl(result.url);
                    });
                  }}
                >
                  {t("Check the website")}
                </button>
              ) : null}
              {pagePackage && pageApk === "newer" && pageUrl ? (
                <a className={btnPrimary} href={pageUrl} target="_blank" rel="noreferrer">
                  {t("Download the Android update")}
                </a>
              ) : null}
            </div>
            {pagePackage ? <p className="text-sm text-pretty text-muted">{pagePackageStatus(pageApk)}</p> : null}
          </div>
        ) : null}
        {phone ? (
          <div className="mt-3">
            <button type="button" className={btnSurface} onClick={onPhoneCalendar}>
              {t("Import the phone calendar")}
            </button>
          </div>
        ) : null}
      </Section>

      {showShare ? (
      <Section
        id="settings-sharing"
        title="Sharing"
        about="A share can open in the editor, or be added the same way as a line typed in the box. A bare address becomes a link. A line in quotation marks becomes a quotation. Anything else is a draft."
      >
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={shareEdit}
            className={shareEdit ? `${btnPrimary} justify-center px-2` : `${btnSurface} justify-center px-2`}
            onClick={() => {
              if (!shareEdit) onShareEdit(true);
            }}
          >
            {t("Open editor")}
          </button>
          <button
            type="button"
            aria-pressed={!shareEdit}
            className={!shareEdit ? `${btnPrimary} justify-center px-2` : `${btnSurface} justify-center px-2`}
            onClick={() => {
              if (shareEdit) onShareEdit(false);
            }}
          >
            {t("Add it")}
          </button>
        </div>
      </Section>
      ) : null}

      <Section id="settings-trash" title="Trash" about="Removed notes stay here until you restore them or empty the trash.">
        <p className="text-sm text-muted tabular-nums">{trash.length === 1 ? t("1 note") : t("{n} notes", { n: trash.length })}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={btnSurface} onClick={onViewTrash}>
            <Trash2 className="size-4" />
            {t("View trash")}
          </button>
          <button type="button" className={btnGhost} onClick={onRestoreAll}>
            {t("Restore all")}
          </button>
          <button type="button" className={btnInk} onClick={onEmptyTrash}>
            {t("Empty trash")}
          </button>
        </div>
      </Section>

      <SealSection
        sealed={sealed}
        passkey={passkey}
        onSeal={onSeal}
        onUnseal={onUnseal}
        onChange={onChangePassphrase}
        onRecovery={onNewRecovery}
        onEnroll={onEnrollDevice}
        onRemoveDevice={onRemoveDevice}
        onLock={onLock}
      />

      <Section
        id="settings-language"
        title="Language"
        about="The app uses this language: the settings, the buttons, and these notes. Quotations lead in it when that wording is here. This device is the default. Latin and every language the app speaks are always listed. A language brought in only by a note changes the leading quotation, not the buttons."
      >
        <label className="flex flex-col gap-1.5 text-sm font-medium text-fg">
          {t("App language")}
          <select className="field" value={language} onChange={(event) => onLanguage(event.target.value)}>
            {languageChoices(notes, language).map((choice) => (
              <option key={choice.id} value={choice.id}>
                {choice.id === "system"
                  ? `${t("This device")} · ${languageName(systemLanguage())}`
                  : speaksLanguage(choice.id)
                    ? choice.label
                    : `${choice.label} · ${t("quotations")}`}
              </option>
            ))}
          </select>
        </label>
        {!speaksLanguage(currentLanguage()) ? (
          <p className="mt-2 text-sm text-muted">{t("This language leads the quotations. The buttons stay as they are.")}</p>
        ) : null}
      </Section>

      <Section
        id="settings-theme"
        title="Theme"
        about="The theme is the frame. Choosing one also lays down its own paper and ink. The scheme can be changed after that."
      >
        <div className="flex flex-wrap gap-2">
          {THEMES.map((item) => {
            const swatch = THEME_SWATCH[NATIVE_SCHEME[item]];
            return (
              <button
                key={item}
                type="button"
                aria-pressed={theme === item}
                className="theme-chip"
                data-sample={item}
                style={{
                  ["--s-bg" as string]: swatch.bg,
                  ["--s-fg" as string]: swatch.fg,
                  ["--s-primary" as string]: swatch.primary,
                  ["--s-border" as string]: swatch.border,
                }}
                onClick={() => onTheme(item)}
              >
                {t(THEME_LABEL[item])}
              </button>
            );
          })}
        </div>
      </Section>

      <Section
        id="settings-scheme"
        title="Colour scheme"
        about="The colour scheme is the ink and the paper. It pairs with any theme. Choosing a theme sets the matching scheme, and this choice overrides that."
      >
        <div className="flex flex-wrap gap-2">
          {SCHEMES.map((item) => {
            const swatch = THEME_SWATCH[item];
            return (
              <button
                key={item}
                type="button"
                aria-pressed={scheme === item}
                aria-label={t(THEME_LABEL[item])}
                title={t(THEME_LABEL[item])}
                className="scheme-pick"
                onClick={() => onScheme(item)}
              >
                <span className="scheme-dot" aria-hidden="true">
                  <span style={{ background: swatch.bg }} />
                  <span style={{ background: swatch.primary }} />
                </span>
              </button>
            );
          })}
        </div>
      </Section>

      <Section
        id="settings-type"
        title="Type"
        about="The faces are kept in the app. Nothing is fetched when you switch. Size scales the whole page."
      >
        <div className="flex flex-wrap gap-2">
          {FACES.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={face === item}
              className={face === item ? `${btnPrimary} justify-center` : `${btnSurface} justify-center`}
              style={{ fontFamily: FACE_FAMILY[item] }}
              onClick={() => onFace(item)}
            >
              {FACE_LABEL[item]}
            </button>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {TYPE_SIZES.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={typeSize === item}
              className={typeSize === item ? `${btnPrimary} justify-center px-2` : `${btnSurface} justify-center px-2`}
              onClick={() => onTypeSize(item)}
            >
              {t(TYPE_SIZE_LABEL[item])}
            </button>
          ))}
        </div>
      </Section>

      <Section id="settings-search" title="Search" about={searchAbout(searchModel, embed)}>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["off", t("Off")],
              ["e5", "E5"],
              ["gemma", "Gemma"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={searchModel === id}
              className={searchModel === id ? `${btnPrimary} justify-center px-2` : `${btnSurface} justify-center px-2`}
              onClick={() => {
                onSearchModel(id);
                chooseModel(id);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </Section>

      <Section
        id="settings-links"
        title="Link previews"
        about="This turns link previews on and off. On keeps a small picture and the page title with the address. Off shows only the address. A picture already kept stays on the note."
      >
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={linkPreviews}
            className={linkPreviews ? `${btnPrimary} justify-center px-2` : `${btnSurface} justify-center px-2`}
            onClick={() => {
              if (!linkPreviews) onLinkPreviews(true);
            }}
          >
            {t("On")}
          </button>
          <button
            type="button"
            aria-pressed={!linkPreviews}
            className={!linkPreviews ? `${btnPrimary} justify-center px-2` : `${btnSurface} justify-center px-2`}
            onClick={() => {
              if (linkPreviews) onLinkPreviews(false);
            }}
          >
            {t("Off")}
          </button>
        </div>
      </Section>

      {showPictures && (
        <Section
          id="settings-pictures"
          title="Pictures"
          about="The browser is a tab. The installed site is the home screen copy. Each can keep pictures, including link previews, or not. They share one store. If that space fills, a new note may not be saved."
        >
          <p className="mb-2 text-sm text-muted">{t("Browser")}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={picturesBrowser}
              className={picturesBrowser ? `${btnPrimary} justify-center px-2` : `${btnSurface} justify-center px-2`}
              onClick={() => {
                if (!picturesBrowser) onPictures("browser", true);
              }}
            >
              {t("On")}
            </button>
            <button
              type="button"
              aria-pressed={!picturesBrowser}
              className={!picturesBrowser ? `${btnPrimary} justify-center px-2` : `${btnSurface} justify-center px-2`}
              onClick={() => {
                if (picturesBrowser) onPictures("browser", false);
              }}
            >
              {t("Off")}
            </button>
          </div>
          <p className="mt-3 mb-2 text-sm text-muted">{t("Installed site")}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={picturesSite}
              className={picturesSite ? `${btnPrimary} justify-center px-2` : `${btnSurface} justify-center px-2`}
              onClick={() => {
                if (!picturesSite) onPictures("site", true);
              }}
            >
              {t("On")}
            </button>
            <button
              type="button"
              aria-pressed={!picturesSite}
              className={!picturesSite ? `${btnPrimary} justify-center px-2` : `${btnSurface} justify-center px-2`}
              onClick={() => {
                if (picturesSite) onPictures("site", false);
              }}
            >
              {t("Off")}
            </button>
          </div>
        </Section>
      )}

      <Section
        id="settings-layout"
        title="Layout"
        about="Right-handed puts the scope rail and the buttons on the right, and left-handed puts them on the left. Floating is a vertical stack over the lower tail of the timeline. Strip is a transparent row, so the page stays clear. Scope lines, period rules, and the Now line share the line weight."
      >
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={rightHanded}
            className={rightHanded ? `${btnPrimary} justify-center px-2` : `${btnSurface} justify-center px-2`}
            onClick={() => {
              if (!rightHanded) onToggleHand();
            }}
          >
            {t("Right")}
          </button>
          <button
            type="button"
            aria-pressed={!rightHanded}
            className={!rightHanded ? `${btnPrimary} justify-center px-2` : `${btnSurface} justify-center px-2`}
            onClick={() => {
              if (rightHanded) onToggleHand();
            }}
          >
            {t("Left")}
          </button>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={toolbar === "float"}
            className={toolbar === "float" ? `${btnPrimary} justify-center px-2` : `${btnSurface} justify-center px-2`}
            onClick={() => {
              if (toolbar !== "float") onToggleToolbar();
            }}
          >
            {t("Floating")}
          </button>
          <button
            type="button"
            aria-pressed={toolbar === "strip"}
            className={toolbar === "strip" ? `${btnPrimary} justify-center px-2` : `${btnSurface} justify-center px-2`}
            onClick={() => {
              if (toolbar !== "strip") onToggleToolbar();
            }}
          >
            {t("Strip")}
          </button>
        </div>
        <p className="mt-3 text-sm text-muted">{t("Card wrap")}</p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={!cardWrap}
            className={!cardWrap ? `${btnPrimary} justify-center px-2` : `${btnSurface} justify-center px-2`}
            onClick={() => {
              if (cardWrap) onCardWrap(false);
            }}
          >
            {t("Off")}
          </button>
          <button
            type="button"
            aria-pressed={cardWrap}
            className={cardWrap ? `${btnPrimary} justify-center px-2` : `${btnSurface} justify-center px-2`}
            onClick={() => {
              if (!cardWrap) onCardWrap(true);
            }}
          >
            {t("On")}
          </button>
        </div>
        <p className="mt-2 text-sm text-pretty text-muted">{t("When the bar floats and the scope is hidden, a card steps around the bar before the two meet, and they do not touch. The step is square. The card is a rectangle again once it is clear, or fully beside the bar. Off keeps the whole list clear of the bar.")}</p>
        <p className="mt-3 text-sm text-muted">{t("Composer")}</p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={enterSends}
            className={enterSends ? `${btnPrimary} justify-center px-2` : `${btnSurface} justify-center px-2`}
            onClick={() => {
              if (!enterSends) onEnterSends(true);
            }}
          >
            {t("Return adds")}
          </button>
          <button
            type="button"
            aria-pressed={!enterSends}
            className={!enterSends ? `${btnPrimary} justify-center px-2` : `${btnSurface} justify-center px-2`}
            onClick={() => {
              if (enterSends) onEnterSends(false);
            }}
          >
            {t("Shift+Return adds")}
          </button>
        </div>
        <p className="mt-3 text-sm text-muted">{t("The list")}</p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={!windowList}
            className={!windowList ? `${btnPrimary} justify-center px-2` : `${btnSurface} justify-center px-2`}
            onClick={() => {
              if (windowList) onWindowList(false);
            }}
          >
            {t("All cards")}
          </button>
          <button
            type="button"
            aria-pressed={windowList}
            className={windowList ? `${btnPrimary} justify-center px-2` : `${btnSurface} justify-center px-2`}
            onClick={() => {
              if (!windowList) onWindowList(true);
            }}
          >
            {t("Window")}
          </button>
        </div>
        <p className="mt-2 text-sm text-pretty text-muted">{t("A window builds only the cards near the view. The years, the now-line, and the period rules stay.")}</p>
        <p className="mt-3 text-sm text-muted">{t("Line weight")}</p>
        <div className="flex flex-wrap gap-2">
          {RULES.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={rule === item}
              className={rule === item ? `${btnPrimary} justify-center px-2` : `${btnSurface} justify-center px-2`}
              onClick={() => onRule(item)}
            >
              {t(RULE_LABEL[item])}
            </button>
          ))}
        </div>
      </Section>

      <Section id="settings-statistics" title="Statistics" about="Notes is everything kept. Media counts pictures and clips saved in the journal, not an address that still points elsewhere. Size is the whole backup. In media is how much of that backup those files take. Allowance is what this browser will give the site. Used is everything the site has stored. Remaining is the rest.">
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-xl bg-surface px-3 py-3 lift">
            <dt className="text-muted">{t("Notes")}</dt>
            <dd className="font-display text-3xl text-fg tabular-nums">{uiNumber(notes.length)}</dd>
          </div>
          <div className="rounded-xl bg-surface px-3 py-3 lift">
            <dt className="text-muted">{t("Media")}</dt>
            <dd className="font-display text-3xl text-fg tabular-nums">{uiNumber(media.count)}</dd>
          </div>
          <div className="rounded-xl bg-surface px-3 py-3 lift">
            <dt className="text-muted">{t("Size")}</dt>
            <dd className="font-display text-3xl text-fg tabular-nums">{formatBytes(bytes)}</dd>
          </div>
          <div className="rounded-xl bg-surface px-3 py-3 lift">
            <dt className="text-muted">{t("In media")}</dt>
            <dd className="font-display text-3xl text-fg tabular-nums">{formatBytes(media.bytes)}</dd>
          </div>
          {room ? (
            <>
              <div className="rounded-xl bg-surface px-3 py-3 lift">
                <dt className="text-muted">{t("Allowance")}</dt>
                <dd className="font-display text-3xl text-fg tabular-nums">{formatBytes(room.quota)}</dd>
              </div>
              <div className="rounded-xl bg-surface px-3 py-3 lift">
                <dt className="text-muted">{t("Used")}</dt>
                <dd className="font-display text-3xl text-fg tabular-nums">{formatBytes(room.usage)}</dd>
              </div>
              <div className="rounded-xl bg-surface px-3 py-3 lift">
                <dt className="text-muted">{t("Remaining")}</dt>
                <dd className="font-display text-3xl text-fg tabular-nums">{formatBytes(Math.max(0, room.quota - room.usage))}</dd>
              </div>
            </>
          ) : null}
        </dl>
        {Object.keys(byType).length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-2 text-sm text-muted">
            {Object.entries(byType)
              .sort((a, b) => a[0].localeCompare(b[0]))
              .map(([type, count]) => (
                <li key={type} className="rounded-full bg-bg px-2.5 py-1">
                  {typeLabel(type)} <span className="tabular-nums text-fg">{uiNumber(count)}</span>
                </li>
              ))}
          </ul>
        )}
      </Section>

      <AgesSection notes={notes} saved={ageSets} onAges={onAges} onRemove={onRemoveAge} />

      <Section
        id="settings-sample"
        title="Sample"
        about="A life, with the ordinary notes outnumbering the quotations. It can be removed."
      >
        <button type="button" className={btnSurface} onClick={onSample}>
          {t("Load a sample timeline")}
        </button>
      </Section>
    </div>
  );
}

function AgesSection({
  notes,
  saved,
  onAges,
  onRemove,
}: {
  notes: Note[];
  saved: AgeSet[];
  onAges: (set: AgeSet) => void;
  onRemove: (id: string, name: string) => void;
}) {
  const lives = listedAgeSets(notes, saved);
  const [draft, setDraft] = useState<null | { id: string; fresh: boolean; name: string; year: string; month: string; day: string }>(
    lives.length === 0 ? { id: "", fresh: true, name: "", year: "", month: "", day: "" } : null,
  );
  const [editing, setEditing] = useState<"year" | "day" | null>(null);
  const [fault, setFault] = useState("");
  const label = t("Born");
  const shown = (kind: "year" | "day", value: string) => {
    if (editing === kind || currentLanguage() !== "la" || !/^\d+$/.test(value)) return value;
    const n = Number(value);
    return n >= 1 ? romanNumeral(n) : value;
  };
  const commit = (raw: string) => {
    const trimmed = raw.trim();
    if (currentLanguage() !== "la") return trimmed;
    if (/^\d+$/.test(trimmed)) return trimmed;
    const parsed = parseRoman(trimmed);
    return parsed != null && parsed >= 1 && parsed <= 9999 ? String(parsed) : trimmed;
  };
  function openNew() {
    setFault("");
    setDraft({ id: "", fresh: true, name: "", year: "", month: "", day: "" });
  }
  function openEdit(life: (typeof lives)[number]) {
    setFault("");
    setDraft({
      id: life.id,
      fresh: false,
      name: life.name,
      year: life.birth ? String(life.birth.year) : "",
      month: life.birth ? String(life.birth.month) : "",
      day: life.birth ? String(life.birth.day) : "",
    });
  }
  function lay() {
    if (!draft) return;
    const birth = { year: Number(draft.year), month: Number(draft.month), day: Number(draft.day) };
    const life = lifeYears(birth, Date.now());
    if (!life.ok) {
      setFault(
        life.reason === "ahead"
          ? t("That day has not come.")
          : life.reason === "long"
            ? t("That span is longer than the journal will keep.")
            : t("That is not a day."),
      );
      return;
    }
    setFault("");
    onAges({ id: draft.fresh ? newAgeSetId() : draft.id, name: draft.name.trim(), birth });
    setDraft(null);
  }
  const birth = draft ? { year: Number(draft.year), month: Number(draft.month), day: Number(draft.day) } : null;
  const preview = birth ? lifeYears(birth, Date.now()) : null;
  const editingLife = draft && !draft.fresh ? lives.find((life) => life.id === draft.id) : null;
  const sameDay =
    editingLife?.birth != null &&
    birth != null &&
    editingLife.birth.year === birth.year &&
    editingLife.birth.month === birth.month &&
    editingLife.birth.day === birth.day;
  return (
    <Section
      id="settings-ages"
      title="Ages"
      about="Each name is one life. A birthday lays one period for each year, from birth through the year now under way. That year stays open. Laying the same life again replaces only its years."
    >
      {lives.length > 0 && (
        <ul className="flex flex-col gap-2">
          {lives.map((life) => (
            <li key={life.id || "plain"} className="flex items-center justify-between gap-3 rounded-xl bg-surface px-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-fg">{life.name || t("Ages")}</p>
                <p className="text-sm text-muted">
                  {life.birth ? formatUiDate(new Date(life.birth.year, life.birth.month - 1, life.birth.day), { year: "numeric", month: "long", day: "numeric" }) : t("No birthday")}
                  {" · "}
                  {t("{n} years", { n: life.count })}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <button type="button" className={btnSurface} onClick={() => openEdit(life)}>
                  {t("Edit")}
                </button>
                <button
                  type="button"
                  className={btnSurface}
                  onClick={() => {
                    if (draft && !draft.fresh && draft.id === life.id) setDraft(null);
                    onRemove(life.id, life.name);
                  }}
                >
                  {t("Remove")}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {draft ? (
        <div className={lives.length > 0 ? "mt-3" : ""}>
          <label className="text-sm font-medium text-fg" htmlFor="age-name">
            {t("Name")}
          </label>
          <input
            id="age-name"
            className="field mt-1.5"
            placeholder={t("A person")}
            value={draft.name}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
          />
          <fieldset className="mt-3">
            <legend className="text-sm font-medium text-fg">{label}</legend>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              <input
                className="field"
                inputMode="numeric"
                placeholder={t("Year")}
                aria-label={t("{label} year", { label })}
                value={shown("year", draft.year)}
                onFocus={() => setEditing("year")}
                onBlur={(event) => {
                  setEditing(null);
                  const next = commit(event.target.value);
                  if (next !== draft.year) setDraft({ ...draft, year: next });
                }}
                onChange={(event) => setDraft({ ...draft, year: event.target.value })}
              />
              <select className="field" aria-label={t("{label} month", { label })} value={draft.month} onChange={(event) => setDraft({ ...draft, month: event.target.value })}>
                <option value="">{t("Month")}</option>
                {Array.from({ length: 12 }, (_, index) => (
                  <option key={index + 1} value={String(index + 1)}>
                    {formatUiDate(new Date(2000, index, 1), { month: "long" })}
                  </option>
                ))}
              </select>
              <input
                className="field"
                inputMode="numeric"
                placeholder={t("Day")}
                aria-label={t("{label} day", { label })}
                value={shown("day", draft.day)}
                onFocus={() => setEditing("day")}
                onBlur={(event) => {
                  setEditing(null);
                  const next = commit(event.target.value);
                  if (next !== draft.day) setDraft({ ...draft, day: next });
                }}
                onChange={(event) => setDraft({ ...draft, day: event.target.value })}
              />
            </div>
          </fieldset>
          {preview?.ok && !sameDay ? (
            <p className="mt-2 text-sm text-pretty text-muted">
              {t("{n} years, from birth through the year now under way. Years already in this life are replaced.", { n: preview.years.length })}
            </p>
          ) : null}
          {preview?.ok && sameDay ? <p className="mt-2 text-sm text-pretty text-muted">{t("The years stay. Only the name is saved.")}</p> : null}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={btnSurface} onClick={lay}>
              {sameDay ? t("Save the name") : t("Lay the years")}
            </button>
            {lives.length > 0 && (
              <button
                type="button"
                className={btnSurface}
                onClick={() => {
                  setDraft(null);
                  setFault("");
                }}
              >
                {t("Cancel")}
              </button>
            )}
          </div>
          {fault ? <p className="mt-2 text-sm text-muted">{fault}</p> : null}
        </div>
      ) : (
        <button type="button" className={`${btnSurface} mt-3`} onClick={openNew}>
          {t("Add a life")}
        </button>
      )}
    </Section>
  );
}

function useAllowance() {
  const [room, setRoom] = useState<{ quota: number; usage: number } | null>(null);
  useEffect(() => {
    const estimate = navigator.storage?.estimate?.bind(navigator.storage);
    if (!estimate) return;
    let stop = false;
    void estimate()
      .then((result) => {
        if (stop || typeof result.quota !== "number" || typeof result.usage !== "number") return;
        setRoom({ quota: result.quota, usage: result.usage });
      })
      .catch(() => undefined);
    return () => {
      stop = true;
    };
  }, []);
  return room;
}

function pictureStats(notes: Note[]) {
  let count = 0;
  let bytes = 0;
  for (const note of notes) {
    for (const file of [note.image, note.preview?.image, note.video]) {
      if (!file?.startsWith("data:") && !file?.startsWith("tlfile:")) continue;
      count += 1;
      bytes += file.length;
    }
  }
  return { count, bytes };
}

function pagePackageStatus(state: "idle" | "checking" | "newer" | "current" | "unconfirmed") {
  if (state === "checking") return t("Checking the published package.");
  if (state === "newer") return t("A newer Android package is on the website. Download it, then install it. Export from Data first if you want a copy.");
  if (state === "current") return t("This package matches the one on the website.");
  if (state === "unconfirmed") return t("The website package could not be read. Nothing was downloaded.");
  return t("When this is on, a check can see the Android package published with the website. Nothing downloads until you ask.");
}

function appStatus(pwa: ReturnType<typeof getPwaSnapshot>) {
  if (pwa.update === "unsupported") return t("This browser cannot install TLNotes, and updates are not available here.");
  if (pwa.update === "ready") {
    return pwa.installed
      ? t("An update is ready and waits until you apply it. Export from Data first if you want a copy.")
      : t("An update is ready. This copy stays until you apply it. Export from Data first if you want a copy.");
  }
  if (pwa.update === "checking") return t("Checking the published copy.");
  if (pwa.update === "unconfirmed") return t("This check could not see the published copy, so nothing was called current and nothing was applied.");
  if (pwa.installed) return t("This is an installed PWA.");
  if (pwa.iosHint) return t("In Safari, use Share, then Add to Home Screen.");
  if (pwa.update === "current") return t("This copy matches the published one. A newer one will wait until you apply it.");
  return t("Check compares this copy with the published one. Nothing changes until you apply an update.");
}

function searchAbout(model: SearchModel, embed: EmbedStatus) {
  const choice =
    model === "e5"
      ? t("Multilingual E5 is a smaller model made for search across languages.")
      : model === "gemma"
        ? t("EmbeddingGemma is a larger multilingual model. The copy used here is reduced so it can stay on the device.")
        : t("No meaning model is on. Text search still works.");
  const progress =
    embed.model !== "off" && embed.detail
      ? ` ${tLine(embed.detail)}`
      : "";
  const read = embed.state === "ready" && embed.total > 0 ? ` ${t("{done} of {total} read.", { done: embed.indexed, total: embed.total })}` : "";
  return `${t("A search is BM25 over the view that is open. Stem and Fuzzy sit on the search itself. A meaning model is optional, fetched once, and kept in this browser. It is not part of the backup.")} ${choice}${progress}${read}`;
}

function Section({ id, title, about, children }: { id: string; title: string; about?: string; children: ReactNode }) {
  const heading = t(title);
  const note = about ? t(about) : "";
  return (
    <section id={id} className="mt-5 scroll-mt-28 border-t border-border pt-5">
      <div className="flex items-center gap-1">
        <h2 className="font-display text-2xl text-fg">{heading}</h2>
        {note ? <InfoButton title={heading} text={note} /> : null}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

const CONTENTS = [
  { id: "settings-data", title: "Data" },
  { id: "settings-sync", title: "Sync" },
  { id: "settings-app", title: "App" },
  { id: "settings-sharing", title: "Sharing" },
  { id: "settings-trash", title: "Trash" },
  { id: "settings-seal", title: "Seal" },
  { id: "settings-language", title: "Language" },
  { id: "settings-theme", title: "Theme" },
  { id: "settings-scheme", title: "Colour scheme" },
  { id: "settings-type", title: "Type" },
  { id: "settings-search", title: "Search" },
  { id: "settings-links", title: "Link previews" },
  { id: "settings-pictures", title: "Pictures" },
  { id: "settings-layout", title: "Layout" },
  { id: "settings-statistics", title: "Statistics" },
  { id: "settings-ages", title: "Ages" },
  { id: "settings-sample", title: "Sample" },
];

function openSection(id: string) {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.getElementById(id)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
}

export function SyncDoor({ create }: { create: boolean }) {
  const sync = useSyncExternalStore(subscribeSync, syncSnapshot, syncSnapshot);
  const detail = sync.detail === "No sync file yet." ? t("Choose the file both devices share.") : tLine(sync.detail);
  return (
    <div className="flex h-dvh items-center justify-center bg-bg px-6 text-fg">
      <div className="w-full max-w-sm">
        <h1 className="font-display text-2xl">{t("Sync file")}</h1>
        <p className="mt-3 text-sm text-pretty text-muted">{t(detail)}</p>
        <button type="button" className={`${btnPrimary} mt-4`} onClick={() => void chooseSyncFile(create)}>
          {create ? t("New sync file") : t("Use a sync file")}
        </button>
      </div>
    </div>
  );
}
