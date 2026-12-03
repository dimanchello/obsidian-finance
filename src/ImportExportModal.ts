import { App, Notice } from 'obsidian';
import { CSS_CLASS } from './constants';
import { getLocaleFromApp, t, Translations } from './i18n';
import { CreditRecord, CurrencyExchange, DebtRecord, DepositRecord, FinanceRecord, RecordType } from './types';
import { csvToObjects, resolveRecordType, TypeMap, TypeMode } from './domain/csv';
import { normalizeDateStr, normalizeTimeStr } from './utils';
import { FinanceBaseModal } from './ui/FinanceBaseModal';
import { HtmlExportModal } from './modals/HtmlExportModal';

type FileFormat = 'csv' | 'json' | 'html';

interface OurFieldDef { key: string; labelKey: keyof Translations; }

export interface ImportExportOptions {
  noteName: string;
  currency: string;
  records:  FinanceRecord[];
  debts?:     DebtRecord[] | undefined;
  credits?:   CreditRecord[] | undefined;
  deposits?:  DepositRecord[] | undefined;
  exchanges?: CurrencyExchange[] | undefined;
  onImport: (records: FinanceRecord[]) => void | Promise<void>;
  mode:     'export' | 'import';
}

export class ImportExportModal extends FinanceBaseModal {
  protected tr: Translations;
  private o:      ImportExportOptions;
  private body!:  HTMLElement;

  constructor(app: App, opts: ImportExportOptions) {
    super(app);this.tr = t(getLocaleFromApp(app));
    this.o   = opts;
    this.modalEl.addClass('finance-ie-modal');
  }

  private getOurFields(): OurFieldDef[] {
    return [
      { key: 'date',     labelKey: 'importFieldDate' },
      { key: 'time',     labelKey: 'importFieldTime' },
      { key: 'type',     labelKey: 'importFieldType' },
      { key: 'amount',   labelKey: 'importFieldAmount' },
      { key: 'category', labelKey: 'importFieldCategory' },
      { key: 'tag',      labelKey: 'importFieldTag' },
      { key: 'payer',    labelKey: 'importFieldPayer' },
      { key: 'note',     labelKey: 'importFieldNote' },
      { key: 'exchangeRate', labelKey: 'importFieldExchangeRate' },
      { key: '_skip',    labelKey: 'importNotImport' },
    ];
  }

  override onOpen(): void {
    this.openHeader(this.o.mode === 'export' ? this.tr.export : this.tr.import);

    this.body = this.contentEl.createDiv('finance-ie-body');
    if (this.o.mode === 'export') this.renderExport();
    else this.renderImport();
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // EXPORT
  // ═══════════════════════════════════════════════════════════════════════════

  private renderExport(): void {
    const b = this.body;
    b.createEl('p', { text: `${this.tr.exported}: ${this.o.records.length}`, cls: 'finance-ie-desc' });

    const fmts: { fmt: FileFormat; labelKey: keyof Translations; icon: string }[] = [
      { fmt: 'csv',  labelKey: 'exportFormatCsv',  icon: '📊' },
      { fmt: 'json', labelKey: 'exportFormatJson', icon: '{ }' },
      { fmt: 'html', labelKey: 'exportFormatHtml', icon: '🌐' },
    ];

    const grid = b.createDiv('finance-export-grid');
    fmts.forEach(({ fmt, labelKey, icon }) => {
      const card = grid.createDiv('finance-export-card');
      card.createDiv({ text: icon,  cls: 'finance-export-icon' });
      card.createEl('strong', { text: this.tr[labelKey] });
      const btn  = card.createEl('button', { text: this.tr.download, cls: 'finance-btn-save finance-export-btn' });
      btn.addEventListener('click', () => this.doExport(fmt));
    });
  }

  private doExport(fmt: FileFormat): void {
    if (fmt === 'html') {
      this.close();
      new HtmlExportModal(this.app, {
        noteName: this.o.noteName,
        currency: this.o.currency,
        records: this.o.records,
        debts: this.o.debts,
        credits: this.o.credits,
        deposits: this.o.deposits,
        exchanges: this.o.exchanges,
      }).open();
      return;
    }

    const recs = this.o.records;
    let content = '';
    let mime    = 'text/plain';
    let ext     = fmt;

    if (fmt === 'csv') {
      const headers = ['id','createdAt','date','time','type','amount','category','tag','payer','note','exchangeRate','attachmentPath','isInternal','linkedId'];
      const escape  = (v: unknown) => { const s = v == null ? '' : typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : ''; return `"${s.replace(/"/g, '""')}"`; };
      content = [headers.join(','), ...recs.map(r => headers.map(h => escape(r[h as keyof FinanceRecord])).join(','))].join('\n');
      mime    = 'text/csv;charset=utf-8;';

    } else if (fmt === 'json') {
      content = JSON.stringify({ account: this.o.noteName, currency: this.o.currency, records: recs }, null, 2);
      mime    = 'application/json';

    }

    const blob = new Blob([content], { type: mime });
    const url  = URL.createObjectURL(blob);
    const a    = createEl('a');
    a.href     = url;
    a.download = `${this.o.noteName.replace(/[^\w\s-]/g, '')}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
    new Notice(`${this.tr.exportSuccess} — ${recs.length} ${this.tr.exported}`);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // IMPORT
  // ═══════════════════════════════════════════════════════════════════════════

  // import state
  private rawData:    Record<string, string>[] = [];
  private srcFields:  string[] = [];
  private mapping:    Record<string, string> = {};  // ourField → srcField
  private typeMap:    TypeMap = { incomeVal: RecordType.INCOME, expenseVal: RecordType.EXPENSE };
  private typeMode:   TypeMode = 'field';
  private typeField = '';

  private tpl(s: string, params: Record<string, string | number>): string {
    let r = s;
    for (const [k, v] of Object.entries(params)) r = r.replace(`{${k}}`, String(v));
    return r;
  }

  private renderImport(): void {
    const b = this.body;

    // ── Step 1: File picker ────────────────────────────────────────────────
    const step1 = b.createDiv('finance-import-step');
    step1.createDiv({ text: this.tr.importStep1, cls: 'finance-step-title' });

    const pickWrap = step1.createDiv('finance-attach-wrapper');
    const fi       = pickWrap.createEl('input', { type: 'file', cls: 'finance-file-input' });
    fi.accept      = '.csv,.json';
    const uid      = `ft-import-${Date.now()}`;
    fi.id          = uid;

    const nameEl   = pickWrap.createSpan({ text: this.tr.importNoFile, cls: 'finance-attach-name' });

    const openBtn  = pickWrap.createEl('label', { cls: 'finance-attach-label' });
    openBtn.setAttribute('for', uid);
    openBtn.createSpan({ text: '📂' });
    openBtn.createSpan({ text: this.tr.importOpenFile });

    // Steps 2+ appear here after file load
    const stepsContainer = b.createDiv('finance-import-steps');

    fi.addEventListener('change', () => {
      const file = fi.files?.[0];
      if (!file) return;

      const fileName = file.name;
      nameEl.textContent = fileName;

      const reader = new FileReader();
      reader.onload = (e) => {
        const text = e.target?.result as string;
        const fmt = fileName.endsWith('.csv') ? 'csv' : 'json';

        this.rawData   = [];
        this.srcFields = [];
        this.mapping   = {};
        stepsContainer.empty();

        try {
          if (fmt === 'csv')  this.parseCSV(text);
          if (fmt === 'json') this.parseJSON(text, stepsContainer);

          if (fmt !== 'json') {
            this.renderMappingStep(stepsContainer);
          }
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : String(err);
          stepsContainer.createEl('p', {
            text: this.tpl(this.tr.importParseError, { error: errMsg }),
            cls: 'finance-error',
          });
        }
      };
      reader.onerror = () => {
        new Notice(this.tr.importError);
      };
      reader.readAsText(file, 'utf-8');
    });
  }

  // ── parsers ───────────────────────────────────────────────────────────────

  private parseCSV(text: string): void {
    const { headers, rows } = csvToObjects(text);
    if (!headers.length) throw new Error(this.tr.importEmptyFile);
    this.srcFields = headers;
    this.rawData   = rows;
  }

  private parseJSON(text: string, container: HTMLElement): void {
    const parsed: unknown = JSON.parse(text);

    const tryArr = (obj: unknown): Record<string, unknown>[] | null => {
      if (Array.isArray(obj) && obj.length > 0 && typeof obj[0] === 'object' && obj[0] !== null) {
        return obj as Record<string, unknown>[];
      }
      return null;
    };

    const directArr = tryArr(parsed);
    if (directArr) {
      this.setRawData(directArr);
      this.renderMappingStep(container);
      return;
    }

    // Object — need to pick path
    const step = container.createDiv('finance-import-step');
    step.createDiv({ text: this.tr.importStep1b, cls: 'finance-step-title' });
    step.createEl('small', { text: this.tr.importJsonPathHint, cls: 'finance-hint-text' });

    const row  = step.createDiv('finance-filters-row');
    const inp  = row.createEl('input', { type: 'text', cls: CSS_CLASS.FINANCE_INPUT, placeholder: 'records' });
    inp.addClass('finance-input-grow');
    const btn  = row.createEl('button', { text: this.tr.importNext, cls: CSS_CLASS.FINANCE_BTN_SAVE });
    btn.addClass('finance-btn-bottom');

    btn.addEventListener('click', () => {
      const path  = inp.value.trim();
      let   node: unknown = parsed;
      if (path) {
        path.split('.').forEach(k => {
          if (node && typeof node === 'object' && k in node) {
            node = (node as Record<string, unknown>)[k];
          } else {
            node = undefined;
          }
        });
      }
      const arr = tryArr(node);
      if (!arr) { new Notice(this.tr.arrayNotFound); return; }
      this.setRawData(arr);
      container.empty();
      this.renderMappingStep(container);
    });
  }

  private setRawData(rows: Record<string, unknown>[]): void {
    this.rawData   = rows.map(r => {
      const out: Record<string, string> = {};
      Object.entries(r).forEach(([k, v]) => { out[k] = v == null ? '' : typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : ''; });
      return out;
    });
    this.srcFields = Object.keys(this.rawData[0] ?? {});
  }

  // ── mapping step ──────────────────────────────────────────────────────────

  private renderMappingStep(container: HTMLElement): void {
    if (!this.rawData.length) { container.createEl('p', { text: this.tr.noRecords, cls: 'finance-error' }); return; }

    const step = container.createDiv('finance-import-step');
    step.createDiv({
      text: this.tpl(this.tr.importStep2, { count: this.rawData.length }),
      cls: 'finance-step-title',
    });

    const sample = this.rawData[0] ?? {};
    step.createEl('p', { text: this.tr.importFirstRecord, cls: 'finance-hint-text' });
    const sampleBox = step.createEl('pre', { cls: 'finance-sample-box' });
    sampleBox.textContent = JSON.stringify(sample, null, 2).slice(0, 600);

    // Mapping table
    step.createEl('p', { text: this.tr.importFieldMapping, cls: 'finance-hint-text' });
    const tbl  = step.createDiv('finance-mapping-table');

    // header row
    const hRow = tbl.createDiv('finance-mapping-row finance-mapping-header');
    hRow.createDiv({ text: this.tr.importAccountField, cls: 'finance-mapping-cell' });
    hRow.createDiv({ text: this.tr.importFileField,    cls: 'finance-mapping-cell' });
    hRow.createDiv({ text: this.tr.importSampleValue,  cls: 'finance-mapping-cell' });

    const notImport = this.tr.importNotImport;
    const srcOptions = [notImport, ...this.srcFields];

    // Auto-guess mapping by name similarity
    const guess = (ourKey: string): string => {
      const aliases: Record<string, string[]> = {
        date:     ['date','дата','dt','datetime'],
        time:     ['time','время','tm'],
        type:     ['type','тип','kind'],
        amount:   ['amount','сумма','sum','total','value'],
        category: ['category','категория','cat'],
        tag:      ['tag','тег','label'],
        payer:    ['payer','плательщик','from','who','sender'],
        note:     ['note','примечание','desc','description','comment'],
        exchangeRate: ['exchangerate','курс','rate','exchange_rate','fx'],
      };
      const lc = (this.srcFields.map(f => f.toLowerCase()));
      const alts = aliases[ourKey] ?? [ourKey];
      for (const a of alts) {
        const idx = lc.indexOf(a);
        if (idx !== -1) return this.srcFields[idx] ?? '';
      }
      return '';
    };

    this.getOurFields().filter(f => f.key !== '_skip').forEach(f => {
      const row = tbl.createDiv('finance-mapping-row');

      row.createDiv({ text: this.tr[f.labelKey], cls: 'finance-mapping-cell finance-mapping-label' });

      const selWrapper = row.createDiv('finance-mapping-cell');
      const sel        = selWrapper.createEl('select', { cls: CSS_CLASS.FINANCE_FILTER_SELECT });
      srcOptions.forEach(opt => {
        const o = sel.createEl('option', { text: opt });
        o.value = opt === notImport ? '' : opt;
      });
      const guessed = guess(f.key);
      sel.value = guessed || '';
      this.mapping[f.key] = guessed;
      sel.addEventListener('change', () => { this.mapping[f.key] = sel.value; this.updatePreviewCell(previewEl, f.key, sel.value, sample); });

      const previewEl = row.createDiv('finance-mapping-cell finance-mapping-preview');
      this.updatePreviewCell(previewEl, f.key, guessed, sample);
    });

    // Type interpretation
    step.createEl('p', { text: this.tr.importTypeDetection, cls: 'finance-step-title finance-step-title-sm' });
    const typeSec = step.createDiv('finance-type-mode-section');

    const mkRadio = (value: string, label: string) => {
      const wrap = typeSec.createEl('label', { cls: 'finance-radio-wrap' });
      const inp  = wrap.createEl('input', { type: 'radio', cls: 'finance-radio' });
      inp.name   = 'ftTypeMode';
      inp.value  = value;
      inp.checked= value === 'field';
      wrap.createSpan({ text: label });
      return inp;
    };

    const extraContainer = typeSec.createDiv('finance-type-extra');

    const renderExtra = (mode: string) => {
      extraContainer.empty();
      if (mode === 'field') {
        const row  = extraContainer.createDiv('finance-filters-row');
        const selG = row.createDiv('finance-filter-group');
        selG.createEl('label', { text: this.tr.importTypeField, cls: 'finance-filter-label-sm' });
        const sel  = selG.createEl('select', { cls: CSS_CLASS.FINANCE_FILTER_SELECT });
        this.srcFields.forEach(f => { const o = sel.createEl('option',{text:f}); o.value=f; });
        sel.value      = this.mapping.type ?? this.srcFields[0] ?? '';
        this.typeField = sel.value;
        sel.addEventListener('change', () => { this.typeField = sel.value; });

        const incG = row.createDiv('finance-filter-group');
        incG.createEl('label', { text: this.tr.importIncomeValue, cls: 'finance-filter-label-sm' });
        const incI = incG.createEl('input', { type: 'text', cls: CSS_CLASS.FINANCE_INPUT, placeholder: RecordType.INCOME });
        incI.value = RecordType.INCOME;
        incI.addEventListener('input', () => { this.typeMap.incomeVal = incI.value; });

        const expG = row.createDiv('finance-filter-group');
        expG.createEl('label', { text: this.tr.importExpenseValue, cls: 'finance-filter-label-sm' });
        const expI = expG.createEl('input', { type: 'text', cls: CSS_CLASS.FINANCE_INPUT, placeholder: RecordType.EXPENSE });
        expI.value = RecordType.EXPENSE;
        expI.addEventListener('input', () => { this.typeMap.expenseVal = expI.value; });
      }
    };

    mkRadio('field',       this.tr.importByFieldValue).addEventListener('change', () => { this.typeMode='field';       renderExtra('field'); });
    mkRadio('sign',        this.tr.importByAmountSign).addEventListener('change', () => { this.typeMode='sign';        extraContainer.empty(); });
    mkRadio('all_income',  this.tr.importAllIncome).addEventListener('change',  () => { this.typeMode='all_income';  extraContainer.empty(); });
    mkRadio('all_expense', this.tr.importAllExpense).addEventListener('change', () => { this.typeMode='all_expense'; extraContainer.empty(); });
    renderExtra('field');

    // Import button
    const btnRow = step.createDiv('finance-modal-btns');
    const impBtn = btnRow.createEl('button', {
      text: `${this.tr.importBtn} ${this.rawData.length} ${this.tr.imported}`,
      cls:  'finance-btn-save',
    });
    impBtn.addEventListener('click', () => this.doImport());
  }

  private updatePreviewCell(el: HTMLElement, _field: string, srcField: string, sample: Record<string, string>): void {
    el.textContent = srcField ? (sample[srcField] ?? '—') : '—';
  }

  // ── do import ─────────────────────────────────────────────────────────────

  private doImport(): void {
    const m   = this.mapping;
    const now = Date.now();
    let skipped = 0;

    const records: FinanceRecord[] = [];
    this.rawData.forEach((row, i) => {
      const get = (key: string) => (m[key] ? row[m[key]] ?? '' : '');

      const rawAmt = get('amount').replace(',', '.').replace(/[^\d.-]/g, '');
      const amount = parseFloat(rawAmt) || 0;

      const typeValue = (this.typeField ? row[this.typeField] : get('type')) ?? '';
      const type = resolveRecordType(this.typeMode, typeValue, amount, this.typeMap);
      if (type === null) { skipped++; return; }

      const rawEr  = get('exchangeRate').replace(',', '.').replace(/[^\d.]/g, '');
      const er     = parseFloat(rawEr);

      const isInternalVal = row['isInternal'] ?? get('isInternal');
      const isInternal = isInternalVal === 'true' || isInternalVal === '1';

      records.push({
        id:             crypto.randomUUID(),
        createdAt:      now + i,
        date:           normalizeDateStr(get('date')),
        time:           normalizeTimeStr(get('time')),
        type,
        amount:         Math.abs(amount),
        category:       get('category'),
        tag:            get('tag'),
        payer:          get('payer'),
        note:           get('note'),
        exchangeRate:   er > 0 && er !== 1 ? er : undefined,
        attachmentPath: '',
        linkedId:       '',
        isInternal,
      });
    });

    const valid = records.filter(r => r.amount > 0);
    skipped += records.length - valid.length;

    void this.o.onImport(valid);
    const skipNote = skipped ? ` — ${this.tpl(this.tr.importSkipped, { count: skipped })}` : '';
    new Notice(`${this.tr.importSuccess} — ${valid.length} ${this.tr.imported}${skipNote}`);
    this.close();
  }
}


