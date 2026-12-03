import { App, Notice, setIcon } from 'obsidian';
import { CSS_CLASS } from '../constants';
import { DEFAULT_ACCENT_COLOR, PAGE_SIZE_OPTIONS } from '../types';
import type { Translations } from '../i18n';
import { noteFilename } from '../utils';
import { ViewContext } from '../context';
import { FinanceBaseModal } from '../ui/FinanceBaseModal';
import { ImportExportModal } from '../ImportExportModal';
import { ConfirmModal } from '../ConfirmModal';
import { countCurrencyUsage } from '../domain/currencyBalance';
import { ensureAccountCurrency } from '../domain/accountCurrencies';

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const SHORT_HEX_COLOR_RE = /^#[0-9a-fA-F]{3}$/;
const SHORT_HEX_EXPAND_RE = /^#(.)(.)(.)$/;

/**
 * Accepts hex codes with or without a leading `#` in full (`#a1b2c3`) or
 * short (`#abc`) form and returns a canonical `#rrggbb` value, or null.
 */
function normalizeHexColor(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withHash = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
  if (HEX_COLOR_RE.test(withHash)) return withHash;
  if (SHORT_HEX_COLOR_RE.test(withHash)) {
    return withHash.replace(SHORT_HEX_EXPAND_RE, '#$1$1$2$2$3$3');
  }
  return null;
}

export interface AccountSettingsModalOptions {
  ctx: ViewContext;
  onRefresh: () => Promise<void>;
  onAccentColorChange: (color: string) => void;
  onCurrenciesChange: () => void;
}

/**
 * Modal for per-account settings: pagination, accent color, currency management,
 * import/export, and data reset.
 */
export class AccountSettingsModal extends FinanceBaseModal {
  protected tr: Translations;
  private opts: AccountSettingsModalOptions;

  constructor(app: App, opts: AccountSettingsModalOptions) {
    super(app);
    this.opts = opts;
    this.tr = opts.ctx.tr;
    this.modalEl.addClass('finance-settings-modal');
  }

  private get ctx(): ViewContext {
    return this.opts.ctx;
  }

  override onOpen(): void {
    this.openHeader(this.tr.settings);
    const { contentEl } = this;
    if (this.ctx.data?.accentColor) {
      contentEl.style.setProperty('--ft-accent', this.ctx.data.accentColor);
    }

    const body = contentEl.createDiv('finance-settings-modal-body');
    const topGrid = body.createDiv('finance-settings-top-grid');
    this.renderPageSizeSection(topGrid);
    this.renderAccentColorSection(topGrid);
    this.renderCurrencySection(body);
    this.renderImportExportSection(body);
    this.renderDangerZone(body);
  }

  private renderPageSizeSection(parent: HTMLElement): void {
    const item = parent.createDiv('finance-settings-grid-item');
    item.createEl('label', { text: this.tr.pageSizeLabel, cls: CSS_CLASS.FINANCE_FILTER_LABEL });

    const sel = item.createEl('select', { cls: CSS_CLASS.FINANCE_FILTER_SELECT });
    PAGE_SIZE_OPTIONS.forEach(n => {
      const opt = sel.createEl('option', { text: String(n) });
      opt.value = String(n);
      opt.selected = n === this.ctx.state.pageSize;
    });
    sel.addEventListener('change', () => {
      this.ctx.state.pageSize = parseInt(sel.value, 10);
      this.ctx.state.page = 0;
      this.ctx.saveState();
      void this.opts.onRefresh();
    });
  }

  private renderAccentColorSection(parent: HTMLElement): void {
    const item = parent.createDiv('finance-settings-grid-item');
    item.createEl('label', { text: this.tr.accentColor, cls: CSS_CLASS.FINANCE_FILTER_LABEL });

    const colorRow = item.createDiv('finance-settings-color-row');
    const field = colorRow.createDiv('finance-settings-color-field');
    const savedAccent = this.ctx.data?.accentColor;
    const initialColor = savedAccent !== undefined && savedAccent !== '' ? savedAccent : DEFAULT_ACCENT_COLOR;

    const colorInput = field.createEl('input', {
      type: 'color',
      cls: 'finance-settings-color-swatch',
      attr: { 'aria-label': this.tr.accentColor },
    });
    colorInput.value = initialColor;

    const textInput = field.createEl('input', {
      type: 'text',
      cls: 'finance-settings-color-text',
      attr: { 'aria-label': this.tr.accentColor, spellcheck: 'false' },
    });
    textInput.value = initialColor;
    textInput.placeholder = DEFAULT_ACCENT_COLOR;

    const applyAccentColor = async (color: string): Promise<void> => {
      await this.ctx.storage.updateMeta(this.ctx.accountId, { accentColor: color });
      this.ctx.data = await this.ctx.storage.load(this.ctx.accountId);
      if (color) {
        this.contentEl.style.setProperty('--ft-accent', color);
      } else {
        this.contentEl.style.removeProperty('--ft-accent');
      }
      this.opts.onAccentColorChange(color);
    };

    colorInput.addEventListener('input', () => {
      textInput.value = colorInput.value;
      void applyAccentColor(colorInput.value);
    });

    textInput.addEventListener('input', () => {
      const val = textInput.value.trim();
      const withHash = val.startsWith('#') ? val : `#${val}`;
      if (!HEX_COLOR_RE.test(withHash)) return;
      colorInput.value = withHash;
      void applyAccentColor(withHash);
    });

    // Short form (`#abc`, `abc`) is normalized and applied on blur so the
    // swatch does not flash while a full code is still being typed.
    textInput.addEventListener('blur', () => {
      const normalized = normalizeHexColor(textInput.value);
      if (!normalized) return;
      textInput.value = normalized;
      colorInput.value = normalized;
      const current = this.ctx.data?.accentColor ?? '';
      if (normalized.toLowerCase() === current.toLowerCase()) return;
      void applyAccentColor(normalized);
    });

    const resetBtn = colorRow.createEl('button', {
      cls: 'finance-settings-color-reset',
      attr: {
        type: 'button',
        'aria-label': this.tr.resetColor,
        title: this.tr.resetColor,
      },
    });
    setIcon(resetBtn, 'rotate-ccw');
    resetBtn.addEventListener('click', () => {
      textInput.value = DEFAULT_ACCENT_COLOR;
      colorInput.value = DEFAULT_ACCENT_COLOR;
      void applyAccentColor('');
    });
  }

  private renderCurrencySection(parent: HTMLElement): void {
    const section = parent.createDiv('finance-settings-section finance-settings-sep');
    section.createDiv({ text: this.tr.currencyManagement, cls: 'finance-settings-section-title' });
    section.createDiv({ text: this.tr.addCurrencyDesc, cls: 'finance-settings-section-desc' });

    const listEl = section.createDiv('finance-currency-list');
    let currencies = [...this.ctx.currencies];

    const saveCurrencies = async (next: string[], currencyOverride?: string): Promise<void> => {
      // `currencyOverride` is only passed after the user explicitly confirms a
      // currency change. Every other update keeps the account currency intact.
      const ensured = currencyOverride ? next : ensureAccountCurrency(next, this.ctx.currency);
      currencies = ensured;
      const updates: { currencies: string[]; currency?: string } = { currencies: ensured };
      if (currencyOverride) updates.currency = currencyOverride;
      await this.ctx.storage.updateMeta(this.ctx.accountId, updates);
      this.ctx.data = await this.ctx.storage.load(this.ctx.accountId);
      this.opts.onCurrenciesChange();
      renderList();
    };

    const renderList = (): void => {
      listEl.empty();
      currencies.forEach((cur, idx) => {
        const chip = listEl.createDiv('finance-currency-row');
        chip.draggable = true;
        chip.setAttribute('data-index', String(idx));

        chip.createSpan({ text: '⠿', cls: 'finance-currency-grip' });
        chip.createSpan({ text: cur, cls: 'finance-currency-name' });

        if (currencies.length > 1) {
          const rmBtn = chip.createEl('button', { text: '×', cls: 'finance-currency-remove' });
          rmBtn.addEventListener('click', () => {
            const next = currencies.filter((_, i) => i !== idx);
            // Removing the account currency changes the unit of every amount,
            // so it requires an explicit confirmation and never happens silently.
            if (cur === this.ctx.currency) {
              const nextCurrency = next[0];
              if (!nextCurrency) return;
              const msg = this.tr.confirmChangeAccountCurrency
                .replace('{from}', cur)
                .replace('{to}', nextCurrency);
              new ConfirmModal(this.app, msg, async () => {
                await saveCurrencies(next, nextCurrency);
              }).open();
              return;
            }
            const count = this.ctx.data ? countCurrencyUsage(this.ctx.data, cur) : 0;
            if (count > 0) {
              const msg = this.tr.confirmDeleteCurrencyWithRecords
                .replace('{currency}', cur)
                .replace('{count}', String(count));
              new ConfirmModal(this.app, msg, async () => {
                await saveCurrencies(next);
              }).open();
            } else {
              void saveCurrencies(next);
            }
          });
        }

        chip.addEventListener('dragstart', e => {
          chip.addClass('finance-currency-dragging');
          if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', String(idx));
          }
        });

        chip.addEventListener('dragover', e => {
          e.preventDefault();
          if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
          listEl.querySelectorAll('.finance-currency-row').forEach(el => el.removeClass('finance-currency-drop-target'));
          chip.addClass('finance-currency-drop-target');
        });

        chip.addEventListener('dragleave', () => {
          chip.removeClass('finance-currency-drop-target');
        });

        chip.addEventListener('drop', e => {
          e.preventDefault();
          chip.removeClass('finance-currency-drop-target');
          const rawFrom = e.dataTransfer?.getData('text/plain');
          const fromIdx = rawFrom ? parseInt(rawFrom, 10) : NaN;
          const rawTo = chip.getAttribute('data-index');
          const toIdx = rawTo !== null ? parseInt(rawTo, 10) : NaN;
          if (isNaN(fromIdx) || isNaN(toIdx) || fromIdx === toIdx) return;

          const next = [...currencies];
          const [moved] = next.splice(fromIdx, 1);
          if (!moved) return;
          next.splice(toIdx, 0, moved);
          void saveCurrencies(next);
        });

        chip.addEventListener('dragend', () => {
          listEl.querySelectorAll('.finance-currency-row').forEach(el => {
            el.removeClass('finance-currency-dragging');
            el.removeClass('finance-currency-drop-target');
          });
        });
      });
    };

    renderList();

    const addRow = section.createDiv('finance-currency-add-row');
    const addInput = addRow.createEl('input', {
      type: 'text',
      cls: 'finance-input finance-currency-add-input',
      placeholder: this.tr.currencyPlaceholder,
    });
    const addBtn = addRow.createEl('button', {
      text: '+',
      cls: 'finance-add-btn finance-currency-add-btn',
      attr: { type: 'button', 'aria-label': this.tr.addCurrency },
    });

    const handleAdd = (): void => {
      const val = addInput.value.trim();
      if (!val || currencies.includes(val)) return;
      addInput.value = '';
      void saveCurrencies([...currencies, val]);
    };

    addBtn.addEventListener('click', handleAdd);
    addInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleAdd();
      }
    });
  }

  private renderImportExportSection(parent: HTMLElement): void {
    const row = parent.createDiv('finance-settings-row finance-settings-sep');
    row.createEl('label', { text: this.tr.importExport, cls: CSS_CLASS.FINANCE_FILTER_LABEL });

    const controls = row.createDiv('finance-settings-controls');
    controls.createEl('button', { cls: 'finance-add-btn finance-ie-btn', text: this.tr.export })
      .addEventListener('click', () => this.openIEModal('export'));
    controls.createEl('button', { cls: 'finance-add-btn finance-ie-btn', text: this.tr.import })
      .addEventListener('click', () => this.openIEModal('import'));
  }

  private openIEModal(mode: 'export' | 'import'): void {
    if (!this.ctx.data) {
      new Notice(this.tr.loading);
      return;
    }
    new ImportExportModal(this.app, {
      noteName: this.ctx.data.name || noteFilename(this.ctx.accountId),
      currency: this.ctx.currency,
      records: this.ctx.data.records,
      debts: this.ctx.data.debts,
      credits: this.ctx.data.credits,
      deposits: this.ctx.data.deposits,
      exchanges: this.ctx.data.exchanges,
      onImport: async recs => {
        await this.ctx.storage.importRecords(this.ctx.accountId, recs);
        await this.opts.onRefresh();
      },
      mode,
    }).open();
  }

  private renderDangerZone(parent: HTMLElement): void {
    const section = parent.createDiv('finance-settings-section finance-settings-danger');
    section.createDiv({ text: this.tr.dangerZone, cls: 'finance-danger-label' });
    section.createDiv({ text: this.tr.confirmDeleteAll, cls: 'finance-danger-desc' });

    const cfRow = section.createDiv('finance-settings-cf');
    const cfInput = cfRow.createEl('input', {
      type: 'text',
      cls: 'finance-input finance-input-danger',
      placeholder: this.tr.enterYes,
    });
    const delBtn = cfRow.createEl('button', { text: this.tr.deleteAllData, cls: 'finance-btn-danger' });
    delBtn.addEventListener('click', () => {
      void (async () => {
        if (cfInput.value.trim() !== 'Yes') {
          new Notice(this.tr.enterYes);
          return;
        }
        await this.ctx.storage.resetAllData(this.ctx.accountId);
        await this.opts.onRefresh();
        new Notice(this.tr.allDataDeleted);
        this.close();
      })();
    });
  }
}
