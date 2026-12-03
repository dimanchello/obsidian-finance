import { App, Notice, Platform, normalizePath } from 'obsidian';
import { CSS_CLASS, HTML_EXPORT_SECTIONS, HtmlExportSection, MONTHS_IN_YEAR, STRING_SEPARATOR } from '../constants';
import { getLocaleFromApp, t, type Locale, type Translations } from '../i18n';
import { OVERVIEW_PRESET_MONTHS_6, type CreditRecord, type CurrencyExchange, type DebtRecord, type DepositRecord, type FinanceRecord } from '../types';
import { getTodayStr, shiftMonths } from '../utils';
import { FinanceBaseModal } from '../ui/FinanceBaseModal';
import {
  analyzeBrokenLinks,
  buildHtmlExportTranslations,
  DEFAULT_HTML_EXPORT_PAGE_SIZE,
  DEFAULT_TIME_END,
  DEFAULT_TIME_START,
  generateHtmlExportFiles,
  HTML_EXPORT_PAGE_SIZES,
  HtmlExportTheme,
  type HtmlExportAttachment,
  type HtmlExportFile,
} from '../domain/htmlExport';

export interface HtmlExportModalOptions {
  noteName: string;
  currency: string;
  records: FinanceRecord[];
  debts?: DebtRecord[] | undefined;
  credits?: CreditRecord[] | undefined;
  deposits?: DepositRecord[] | undefined;
  exchanges?: CurrencyExchange[] | undefined;
}

interface ElectronDialogResult {
  canceled: boolean;
  filePaths?: string[];
}

interface ElectronDialog {
  showOpenDialog(opts: { properties: string[] }): Promise<ElectronDialogResult>;
}

interface NodeFsPromises {
  mkdir(path: string, opts: { recursive: boolean }): Promise<unknown>;
  writeFile(path: string, data: string | Uint8Array): Promise<void>;
}

interface NodePath {
  join(...parts: string[]): string;
  dirname(p: string): string;
}

type WindowRequire = (id: string) => unknown;

function getWindowRequire(): WindowRequire | null {
  const w = window as unknown as { require?: WindowRequire };
  return typeof w.require === 'function' ? w.require : null;
}

function getElectronDialog(): ElectronDialog | null {
  const req = getWindowRequire();
  if (!req) return null;

  try {
    const electron = req('electron') as { remote?: { dialog?: ElectronDialog } } | undefined;
    if (electron?.remote?.dialog) return electron.remote.dialog;
  } catch {
    // Fallback to @electron/remote below
  }

  try {
    const remote = req('@electron/remote') as { dialog?: ElectronDialog } | undefined;
    if (remote?.dialog) return remote.dialog;
  } catch {
    // Electron remote not available
  }

  return null;
}

function getNodeFsAndPath(): { fsPromises: NodeFsPromises; nodePath: NodePath } | null {
  const req = getWindowRequire();
  if (!req) return null;
  try {
    const fsMod = req('fs') as { promises?: NodeFsPromises } | undefined;
    const pathMod = req('path') as NodePath | undefined;
    if (fsMod?.promises && pathMod) {
      return { fsPromises: fsMod.promises, nodePath: pathMod };
    }
  } catch {
    // Not in Node/Electron environment
  }
  return null;
}

function isAbsoluteOsPath(dir: string): boolean {
  return dir.startsWith('/') || dir.startsWith('\\') || /^[a-zA-Z]:[\\/]/.test(dir);
}

function sanitizeFolderSegment(name: string): string {
  const clean = name.trim().replace(/[^a-zA-Z0-9._\-\u0400-\u04FF]/g, '-').replace(/-+/g, '-');
  return clean.replace(/^-|-$/g, '') || 'account';
}

interface SectionMeta {
  section: HtmlExportSection;
  titleKey: keyof Translations;
  descKey: keyof Translations;
}

const SECTION_META_LIST: readonly SectionMeta[] = [
  { section: HtmlExportSection.OVERVIEW, titleKey: 'htmlExportSectionOverview', descKey: 'htmlExportSectionOverviewDesc' },
  { section: HtmlExportSection.RECORDS, titleKey: 'htmlExportSectionRecords', descKey: 'htmlExportSectionRecordsDesc' },
  { section: HtmlExportSection.DEBTS, titleKey: 'htmlExportSectionDebts', descKey: 'htmlExportSectionDebtsDesc' },
  { section: HtmlExportSection.CREDITS, titleKey: 'htmlExportSectionCredits', descKey: 'htmlExportSectionCreditsDesc' },
  { section: HtmlExportSection.DEPOSITS, titleKey: 'htmlExportSectionDeposits', descKey: 'htmlExportSectionDepositsDesc' },
  { section: HtmlExportSection.CURRENCY, titleKey: 'htmlExportSectionCurrency', descKey: 'htmlExportSectionCurrencyDesc' },
] as const;

export class HtmlExportModal extends FinanceBaseModal {
  protected tr: Translations;
  private exportLocale: Locale;
  private opts: HtmlExportModalOptions;
  private pageSize: number = DEFAULT_HTML_EXPORT_PAGE_SIZE;
  private theme: HtmlExportTheme = HtmlExportTheme.AUTO;
  private exportAttachments = false;
  private selectedSections = new Set<HtmlExportSection>(HTML_EXPORT_SECTIONS);
  private dateFrom = '';
  private dateTo = '';
  private pageSelect!: HTMLSelectElement;
  private attachCb!: HTMLInputElement;
  private brokenLinksWarningEl!: HTMLElement;
  private folderInput!: HTMLInputElement;
  private exportBtn!: HTMLButtonElement;

  constructor(app: App, opts: HtmlExportModalOptions) {
    super(app);
    this.exportLocale = getLocaleFromApp(app);
    this.tr = t(this.exportLocale);
    this.opts = opts;
    this.modalEl.addClass('finance-html-export-modal');
  }

  override onOpen(): void {
    this.openHeader(this.tr.htmlExportTitle);
    const { contentEl } = this;

    // Period (from - to) with datetime-local
    const periodGroup = contentEl.createDiv('finance-field-group finance-html-export-field');
    periodGroup.createEl('label', { text: this.tr.htmlExportPeriod, cls: CSS_CLASS.FINANCE_FIELD_LABEL });
    const periodRow = periodGroup.createDiv('finance-html-export-period-row');

    const fromWrap = periodRow.createDiv('finance-html-export-period-col');
    fromWrap.createEl('span', { text: this.tr.htmlExportDateFrom, cls: 'finance-html-export-sublabel' });
    const fromInput = fromWrap.createEl('input', { type: 'datetime-local', cls: CSS_CLASS.FINANCE_INPUT });
    fromInput.value = this.dateFrom;
    fromInput.addEventListener('change', () => {
      this.dateFrom = fromInput.value;
      this.updateDynamicState();
    });

    const toWrap = periodRow.createDiv('finance-html-export-period-col');
    toWrap.createEl('span', { text: this.tr.htmlExportDateTo, cls: 'finance-html-export-sublabel' });
    const toInput = toWrap.createEl('input', { type: 'datetime-local', cls: CSS_CLASS.FINANCE_INPUT });
    toInput.value = this.dateTo;
    toInput.addEventListener('change', () => {
      this.dateTo = toInput.value;
      updatePresetActive();
      this.updateDynamicState();
    });

    // Period presets (month, half-year, year, all time)
    const presetsRow = periodGroup.createDiv('finance-html-export-presets');
    const presetDefs: { label: string; months: number | null }[] = [
      { label: this.tr.htmlExportPresetMonth, months: 1 },
      { label: this.tr.htmlExportPresetHalfYear, months: OVERVIEW_PRESET_MONTHS_6 },
      { label: this.tr.htmlExportPresetYear, months: MONTHS_IN_YEAR },
      { label: this.tr.htmlExportPeriodAll, months: null },
    ];
    const presetButtons: { btn: HTMLButtonElement; months: number | null }[] = [];

    const updatePresetActive = (): void => {
      const today = getTodayStr();
      const expectedTo = `${today}${STRING_SEPARATOR.DATETIME}${DEFAULT_TIME_END}`;
      for (const item of presetButtons) {
        const isAll = item.months === null && !this.dateFrom && !this.dateTo;
        const isMatch =
          item.months !== null &&
          this.dateFrom === `${shiftMonths(today, -item.months)}${STRING_SEPARATOR.DATETIME}${DEFAULT_TIME_START}` &&
          this.dateTo === expectedTo;
        item.btn.toggleClass('is-active', isAll || isMatch);
      }
    };

    fromInput.addEventListener('change', () => {
      updatePresetActive();
    });

    for (const preset of presetDefs) {
      const btn = presetsRow.createEl('button', {
        text: preset.label,
        cls: 'finance-html-export-preset-btn',
        type: 'button',
      });
      btn.addEventListener('click', () => {
        if (preset.months === null) {
          this.dateFrom = '';
          this.dateTo = '';
        } else {
          const today = getTodayStr();
          this.dateFrom = `${shiftMonths(today, -preset.months)}${STRING_SEPARATOR.DATETIME}${DEFAULT_TIME_START}`;
          this.dateTo = `${today}${STRING_SEPARATOR.DATETIME}${DEFAULT_TIME_END}`;
        }
        fromInput.value = this.dateFrom;
        toInput.value = this.dateTo;
        updatePresetActive();
        this.updateDynamicState();
      });
      presetButtons.push({ btn, months: preset.months });
    }
    updatePresetActive();

    // Sections checklist
    const sectionsGroup = contentEl.createDiv('finance-field-group finance-html-export-field');
    sectionsGroup.createEl('label', { text: this.tr.htmlExportSections, cls: CSS_CLASS.FINANCE_FIELD_LABEL });
    const sectionsList = sectionsGroup.createDiv('finance-html-export-sections-list');

    for (const meta of SECTION_META_LIST) {
      const itemLabel = sectionsList.createEl('label', { cls: 'finance-html-export-section-item' });
      const cb = itemLabel.createEl('input', { type: 'checkbox', cls: CSS_CLASS.FINANCE_CHECKBOX });
      cb.checked = this.selectedSections.has(meta.section);
      cb.addEventListener('change', () => {
        if (cb.checked) {
          this.selectedSections.add(meta.section);
        } else {
          this.selectedSections.delete(meta.section);
        }
        this.updateDynamicState();
      });

      const textWrap = itemLabel.createDiv('finance-html-export-section-text');
      textWrap.createDiv({ text: this.tr[meta.titleKey], cls: 'finance-html-export-section-title' });
      textWrap.createDiv({ text: this.tr[meta.descKey], cls: 'finance-html-export-section-desc' });
    }

    // Broken links warning
    this.brokenLinksWarningEl = contentEl.createDiv('finance-html-export-warning');

    // Records per page + export theme (two columns)
    const optionsRow = contentEl.createDiv('finance-html-export-row');

    const pageGroup = optionsRow.createDiv('finance-field-group finance-html-export-field');
    pageGroup.createEl('label', { text: this.tr.htmlExportPageSize, cls: CSS_CLASS.FINANCE_FIELD_LABEL });
    this.pageSelect = pageGroup.createEl('select', { cls: CSS_CLASS.FINANCE_INPUT });
    for (const size of HTML_EXPORT_PAGE_SIZES) {
      const optEl = this.pageSelect.createEl('option', {
        text: String(size),
        value: String(size),
      });
      if (size === this.pageSize) {
        optEl.selected = true;
      }
    }
    this.pageSelect.addEventListener('change', () => {
      this.pageSize = Number(this.pageSelect.value) || DEFAULT_HTML_EXPORT_PAGE_SIZE;
    });

    // Export theme
    const themeGroup = optionsRow.createDiv('finance-field-group finance-html-export-field');
    themeGroup.createEl('label', { text: this.tr.htmlExportTheme, cls: CSS_CLASS.FINANCE_FIELD_LABEL });
    const themeSelect = themeGroup.createEl('select', { cls: CSS_CLASS.FINANCE_INPUT });
    const themeOptions: { value: HtmlExportTheme; label: string }[] = [
      { value: HtmlExportTheme.AUTO, label: this.tr.htmlExportThemeAuto },
      { value: HtmlExportTheme.LIGHT, label: this.tr.htmlExportThemeLight },
      { value: HtmlExportTheme.DARK, label: this.tr.htmlExportThemeDark },
    ];
    for (const opt of themeOptions) {
      const optEl = themeSelect.createEl('option', {
        text: opt.label,
        value: opt.value,
      });
      if (opt.value === this.theme) {
        optEl.selected = true;
      }
    }
    themeSelect.addEventListener('change', () => {
      const val = themeSelect.value;
      if (val === HtmlExportTheme.LIGHT || val === HtmlExportTheme.DARK || val === HtmlExportTheme.AUTO) {
        this.theme = val;
      }
    });

    // Export attachments toggle
    const attachGroup = contentEl.createDiv('finance-html-export-check-row');
    const attachLabel = attachGroup.createEl('label', { cls: 'finance-html-export-check-label' });
    this.attachCb = attachLabel.createEl('input', { type: 'checkbox', cls: CSS_CLASS.FINANCE_CHECKBOX });
    this.attachCb.checked = this.exportAttachments;
    this.attachCb.addEventListener('change', () => {
      this.exportAttachments = this.attachCb.checked;
    });
    attachLabel.createSpan({ text: this.tr.htmlExportAttachments });

    // Destination folder
    const folderGroup = contentEl.createDiv('finance-field-group finance-html-export-field');
    folderGroup.createEl('label', { text: this.tr.htmlExportFolder, cls: CSS_CLASS.FINANCE_FIELD_LABEL });
    const folderRow = folderGroup.createDiv('finance-html-export-folder-row');

    const defaultFolder = `finance-export-${sanitizeFolderSegment(this.opts.noteName)}`;
    this.folderInput = folderRow.createEl('input', {
      type: 'text',
      cls: `${CSS_CLASS.FINANCE_INPUT} finance-input-grow`,
      placeholder: this.tr.htmlExportFolderPlaceholder,
      value: defaultFolder,
    });

    if (Platform.isDesktopApp) {
      const browseBtn = folderRow.createEl('button', {
        text: this.tr.htmlExportBrowse,
        cls: `${CSS_CLASS.FINANCE_BTN_SECONDARY} finance-html-export-browse-btn`,
        type: 'button',
      });
      browseBtn.addEventListener('click', () => {
        void this.handleBrowse();
      });
    }

    // Buttons
    const btnRow = contentEl.createDiv('finance-modal-btns');
    const cancelBtn = btnRow.createEl('button', {
      text: this.tr.cancel,
      cls: CSS_CLASS.FINANCE_BTN_CANCEL,
      type: 'button',
    });
    cancelBtn.addEventListener('click', () => this.close());

    this.exportBtn = btnRow.createEl('button', {
      text: this.tr.htmlExportBtn,
      cls: CSS_CLASS.FINANCE_BTN_SAVE,
      type: 'button',
    });
    this.exportBtn.addEventListener('click', () => {
      void this.handleExport();
    });

    this.updateDynamicState();
  }

  private getSectionTitle(section: HtmlExportSection): string {
    const meta = SECTION_META_LIST.find((m) => m.section === section);
    return meta ? this.tr[meta.titleKey] : section;
  }

  private updateDynamicState(): void {
    const hasRecords = this.selectedSections.has(HtmlExportSection.RECORDS);
    this.pageSelect.disabled = !hasRecords;
    this.attachCb.disabled = !hasRecords;

    const analysis = analyzeBrokenLinks({
      records: this.opts.records,
      debts: this.opts.debts ?? [],
      credits: this.opts.credits ?? [],
      deposits: this.opts.deposits ?? [],
      exchanges: this.opts.exchanges ?? [],
      selectedSections: this.selectedSections,
      dateFrom: this.dateFrom,
      dateTo: this.dateTo,
    });

    if (analysis.brokenCount > 0 || analysis.danglingCount > 0) {
      const messages: string[] = [];
      if (analysis.danglingCount > 0) {
        messages.push(
          this.tr.htmlExportBrokenLinksDangling.replace('{count}', String(analysis.danglingCount)),
        );
      }
      if (analysis.brokenCount > 0) {
        const sectionNames = analysis.missingSections
          .map((s) => this.getSectionTitle(s))
          .join(', ');
        messages.push(
          this.tr.htmlExportBrokenLinksWarning
            .replace('{count}', String(analysis.brokenCount))
            .replace('{sections}', sectionNames),
        );
      }
      this.brokenLinksWarningEl.textContent = messages.join(' ');
      this.brokenLinksWarningEl.removeClass('is-hidden');
    } else {
      this.brokenLinksWarningEl.textContent = '';
      this.brokenLinksWarningEl.addClass('is-hidden');
    }
  }

  private async handleBrowse(): Promise<void> {
    const dialog = getElectronDialog();
    if (!dialog) return;

    const result = await dialog.showOpenDialog({
      properties: ['openDirectory', 'createDirectory'],
    });
    const picked = result.filePaths?.[0];
    if (!result.canceled && picked) {
      this.folderInput.value = picked;
    }
  }

  private async handleExport(): Promise<void> {
    if (this.selectedSections.size === 0) {
      new Notice(this.tr.htmlExportSectionsRequired);
      return;
    }
    if (this.dateFrom && this.dateTo && this.dateFrom > this.dateTo) {
      new Notice(this.tr.htmlExportPeriodInvalid);
      return;
    }

    const targetDir = this.folderInput.value.trim();
    if (!targetDir) {
      new Notice(this.tr.htmlExportFolderRequired);
      return;
    }

    const isOsPath = isAbsoluteOsPath(targetDir);
    const nodeEnv = isOsPath ? getNodeFsAndPath() : null;
    if (isOsPath && !nodeEnv) {
      // Without Node an absolute OS path would silently become a vault-relative
      // folder, while the success notice would still show the OS path.
      new Notice(this.tr.htmlExportAbsolutePathUnsupported);
      return;
    }

    this.exportBtn.disabled = true;

    try {
      const { files, attachmentPaths, exportedRecordCount } = generateHtmlExportFiles({
        accountName: this.opts.noteName,
        currency: this.opts.currency,
        records: this.opts.records,
        debts: this.opts.debts,
        credits: this.opts.credits,
        deposits: this.opts.deposits,
        exchanges: this.opts.exchanges,
        sections: Array.from(this.selectedSections),
        dateFrom: this.dateFrom,
        dateTo: this.dateTo,
        pageSize: this.pageSize,
        exportAttachments: this.exportAttachments,
        locale: this.exportLocale,
        theme: this.theme,
        translations: buildHtmlExportTranslations(t(this.exportLocale)),
      });

      if (nodeEnv) {
        await this.writeToOsFolder(targetDir, files, attachmentPaths, nodeEnv);
      } else {
        await this.writeToVaultFolder(targetDir, files, attachmentPaths);
      }

      const msg = exportedRecordCount > 0
        ? this.tr.htmlExportSuccess
            .replace('{count}', String(exportedRecordCount))
            .replace('{folder}', targetDir)
        : this.tr.htmlExportSuccessNoRecords.replace('{folder}', targetDir);
      new Notice(msg);
      this.close();
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      new Notice(this.tr.htmlExportError.replace('{error}', errMsg));
      this.exportBtn.disabled = false;
    }
  }

  private async writeToOsFolder(
    targetDir: string,
    files: HtmlExportFile[],
    attachmentPaths: HtmlExportAttachment[],
    nodeEnv: { fsPromises: NodeFsPromises; nodePath: NodePath },
  ): Promise<void> {
    const { fsPromises, nodePath } = nodeEnv;
    await fsPromises.mkdir(targetDir, { recursive: true });

    for (const file of files) {
      const fullPath = nodePath.join(targetDir, file.relativePath);
      await fsPromises.mkdir(nodePath.dirname(fullPath), { recursive: true });
      await fsPromises.writeFile(fullPath, file.content);
    }

    for (const att of attachmentPaths) {
      try {
        const binary = await this.app.vault.adapter.readBinary(att.vaultPath);
        const fullPath = nodePath.join(targetDir, att.relativePath);
        await fsPromises.mkdir(nodePath.dirname(fullPath), { recursive: true });
        await fsPromises.writeFile(fullPath, new Uint8Array(binary));
      } catch {
        // Skip missing or unreadable attachment
      }
    }
  }

  private async writeToVaultFolder(
    targetDir: string,
    files: HtmlExportFile[],
    attachmentPaths: HtmlExportAttachment[],
  ): Promise<void> {
    const adapter = this.app.vault.adapter;
    const baseDir = normalizePath(targetDir);
    await this.ensureVaultDir(baseDir);

    for (const file of files) {
      const destPath = normalizePath(`${baseDir}/${file.relativePath}`);
      const parentDir = destPath.split('/').slice(0, -1).join('/');
      if (parentDir) {
        await this.ensureVaultDir(parentDir);
      }
      await adapter.write(destPath, file.content);
    }

    for (const att of attachmentPaths) {
      try {
        const binary = await adapter.readBinary(att.vaultPath);
        const destPath = normalizePath(`${baseDir}/${att.relativePath}`);
        const parentDir = destPath.split('/').slice(0, -1).join('/');
        if (parentDir) {
          await this.ensureVaultDir(parentDir);
        }
        await adapter.writeBinary(destPath, binary);
      } catch {
        // Skip missing or unreadable attachment
      }
    }
  }

  private async ensureVaultDir(dirPath: string): Promise<void> {
    const parts = normalizePath(dirPath).split('/').filter(Boolean);
    let current = '';
    for (const part of parts) {
      current = current ? `${current}/${part}` : part;
      const exists = await this.app.vault.adapter.exists(current);
      if (!exists) {
        await this.app.vault.adapter.mkdir(current);
      }
    }
  }
}
