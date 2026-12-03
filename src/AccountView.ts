import { App, MarkdownRenderChild, Notice, Platform } from 'obsidian';
import { CSS_CLASS } from './constants';
import { FinanceStorage } from './storage';
import { 
  AccountData, PluginSettings, MOBILE_BREAKPOINT, RecordType, AccountMode,
} from './types';
import { getTodayStr, getTodayTime } from './utils';
import { applyAutoTransactions, type AutoTxDeps } from './domain/autoTransactions';
import { reconcileAllDebts, type DebtRecordLabels } from './domain/debtReconciliation';
import { RecordModal } from './RecordModal';
import { AccountSettingsModal } from './modals/AccountSettingsModal';
import { ViewContext } from './context';
import { AccountHeader } from './AccountHeader';
import { AutoTxScheduler } from './AutoTxScheduler';
import { OverviewTab } from './tabs/OverviewTab';
import { RecordsTab } from './tabs/RecordsTab';
import { DebtsTab } from './tabs/DebtsTab';
import { CreditsTab } from './tabs/CreditsTab';
import { DepositsTab } from './tabs/DepositsTab';
import { CurrencyTab } from './tabs/CurrencyTab';

export class AccountView extends MarkdownRenderChild {
  private app:      App;
  private root:     HTMLElement;
  private accountId: string;
  private storage:  FinanceStorage;
  private pluginId: string;
  private ctx:      ViewContext;
  private header:   AccountHeader;
  private scheduler: AutoTxScheduler;

  private mode: AccountMode = AccountMode.RECORDS;
  private isMobile = false;
  private isCheckingAutoTransactions = false;

  constructor(
    app: App, root: HTMLElement, accountId: string, notePath: string,
    storage: FinanceStorage, settings: PluginSettings, pluginId: string,
  ) {
    super(root);
    this.app = app; this.root = root; this.accountId = accountId;
    this.storage = storage; this.pluginId = pluginId;
    this.ctx = new ViewContext(app, storage, accountId, pluginId, settings, root);

    this.scheduler = new AutoTxScheduler(() => { void this.refreshAndRender(); });

    this.header = new AccountHeader(root, {
      ctx: this.ctx,
      notePath,
      getMode: () => this.mode,
      onModeChange: mode => {
        this.mode = mode;
        this.header.updateButtons();
        this.renderBodyContent();
      },
      onRename: async name => {
        await this.storage.updateMeta(this.accountId, { name });
        if (this.data) this.data.name = name;
      },
      onCurrencyChange: async currency => {
        if (!this.data) return;
        this.data.currency = currency;
        await this.storage.updateMeta(this.accountId, { currency });
      },
      registerDomEvent: (el, type, cb) => {
        this.registerDomEvent(el, type, cb);
      },
    });
  }

  private get data(): AccountData | null {
    return this.ctx.data;
  }

  async render(): Promise<void> {
    this.root.empty();
    this.root.addClass('finance-manager');
    this.applyAncestorClasses();

    this.isMobile = Platform.isMobile || window.innerWidth <= MOBILE_BREAKPOINT;
    this.ctx.isMobile = this.isMobile;
    if (this.isMobile) {
      this.root.addClass('finance-manager--mobile');
    }

    this.ctx.data = await this.storage.load(this.accountId);

    await this.ctx.loadStateFromFile();
    delete this.ctx.state.creditExpandedId;
    delete this.ctx.state.debtExpandedId;
    delete this.ctx.state.depositExpandedId;

    this.header.render();

    this.root.createDiv('finance-body');

    if (this.data?.accentColor) {
      this.applyAccentColor(this.data.accentColor);
    }

    // Advancing schedules is an event, not part of drawing: once on open, then hourly.
    await this.checkAutoTransactions();
    this.scheduler.start();

    this.renderBodyContent();
  }

  private applyAncestorClasses(): void {
    const apply = (): void => {
      const previewDiv = this.root.closest('.markdown-preview-sizer > div');
      if (previewDiv instanceof HTMLElement) {
        previewDiv.addClass('finance-parent-container');
      }
      const previewSection = this.root.closest('.markdown-preview-section');
      if (previewSection instanceof HTMLElement) {
        previewSection.addClass('finance-preview-section');
      }
      if (this.root.parentElement && this.root.parentElement !== document.body) {
        this.root.parentElement.addClass('finance-parent-wrapper');
      }

      const cmDiv = this.root.closest('.cm-content > div');
      if (cmDiv instanceof HTMLElement) {
        cmDiv.addClass('finance-parent-container');
      }
      const embedBlock = this.root.closest('.cm-embed-block');
      if (embedBlock instanceof HTMLElement) {
        embedBlock.addClass('finance-embed-block');
      }
      const tableWidget = this.root.closest('.cm-table-widget');
      if (tableWidget instanceof HTMLElement) {
        tableWidget.addClass('finance-embed-block');
      }
      const cmContent = this.root.closest('.cm-content');
      if (cmContent instanceof HTMLElement) {
        cmContent.addClass('finance-cm-content');
      }
    };

    apply();
    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(apply);
    }
  }

  override onunload(): void {
    this.scheduler.stop();
  }

  private renderBodyContent(): void {
    document.querySelectorAll('.finance-bar-tooltip').forEach(el => el.classList.remove(CSS_CLASS.IS_VISIBLE));
    const body = this.root.querySelector<HTMLElement>('.finance-body');
    if (!body) return;
    body.empty();
    this.header.actionsContainer?.empty();

    if (this.mode === AccountMode.OVERVIEW) {
      this.renderOverviewTab(body);
    } else if (this.mode === AccountMode.DEBTS) {
      this.renderDebtsTab(body);
    } else if (this.mode === AccountMode.CREDITS) {
      this.renderCreditsTab(body);
    } else if (this.mode === AccountMode.DEPOSITS) {
      this.renderDepositsTab(body);
    } else if (this.mode === AccountMode.CURRENCY) {
      this.renderCurrencyTab(body);
    } else {
      this.renderRecordsTab(body);
    }
  }

  private renderOverviewTab(body: HTMLElement): void {
    const tab = new OverviewTab(body, this.ctx);
    tab.onNavigate = targetMode => {
      this.mode = targetMode;
      this.header.updateButtons();
      this.renderBodyContent();
    };
    tab.onUpdate = () => { void this.refreshAndRender(); };
    tab.render();
  }

  private renderRecordsTab(body: HTMLElement): void {
    const actions = this.header.actionsContainer;

    const incBtn = actions.createEl('button', { cls: 'finance-add-btn finance-income-btn' });
    incBtn.createSpan({ text: '↑', cls: CSS_CLASS.BTN_ICON });
    incBtn.createSpan({ text: this.ctx.tr.typeIncome });

    const expBtn = actions.createEl('button', { cls: 'finance-add-btn finance-expense-btn' });
    expBtn.createSpan({ text: '↓', cls: CSS_CLASS.BTN_ICON });
    expBtn.createSpan({ text: this.ctx.tr.typeExpense });

    incBtn.addEventListener('click', () => { this.mode = AccountMode.RECORDS; this.renderBodyContent(); this.openAddModal(RecordType.INCOME); });
    expBtn.addEventListener('click', () => { this.mode = AccountMode.RECORDS; this.renderBodyContent(); this.openAddModal(RecordType.EXPENSE); });

    const tab = new RecordsTab(this.ctx, body);
    tab.onOpenSettings = () => this.openSettingsModal();
    tab.render();
  }

  private renderDebtsTab(body: HTMLElement): void {
    const tab = new DebtsTab(this.ctx, body);
    tab.onUpdate = () => { void this.refreshAndRender(); };
    tab.renderHeaderActions?.(this.header.actionsContainer);
    tab.render();
  }

  private renderCreditsTab(body: HTMLElement): void {
    const tab = new CreditsTab(this.ctx, body);
    tab.renderHeaderActions?.(this.header.actionsContainer);
    tab.render();
  }

  private renderDepositsTab(body: HTMLElement): void {
    const tab = new DepositsTab(this.ctx, body);
    tab.onUpdate = () => { void this.refreshAndRender(); };
    tab.renderHeaderActions?.(this.header.actionsContainer);
    tab.render();
  }

  private renderCurrencyTab(body: HTMLElement): void {
    const tab = new CurrencyTab(this.ctx, body);
    tab.onUpdate = () => { void this.refreshAndRender(); };
    tab.renderHeaderActions?.(this.header.actionsContainer);
    tab.render();
  }

  private async refreshAndRender(): Promise<void> {
    this.ctx.data = await this.storage.load(this.accountId);
    await this.checkAutoTransactions();
    this.renderBodyContent();
  }

  private openSettingsModal(): void {
    new AccountSettingsModal(this.app, {
      ctx: this.ctx,
      onRefresh: async () => {
        this.ctx.data = await this.storage.load(this.accountId);
        this.renderBodyContent();
      },
      onAccentColorChange: color => {
        this.applyAccentColor(color);
      },
      onCurrenciesChange: () => {
        this.header.refreshCurrencyBadge();
        this.renderBodyContent();
      },
    }).open();
  }

  private applyAccentColor(color: string): void {
    // Empty string would set the property to "" rather than falling back to the theme
    if (color) this.root.style.setProperty('--ft-accent', color);
    else this.root.style.removeProperty('--ft-accent');
  }

  private openAddModal(type: RecordType): void {
    if (!this.data) return;
    new RecordModal(this.app, {
      initial: { type },
      records: this.data.records,
      categories: this.data.categories,
      tags: this.data.tags,
      payers: this.data.payers,
      currency: this.ctx.currency,
      pluginId: this.pluginId,
      onSave: async rec => {
        await this.storage.addRecord(this.accountId, rec);
        this.ctx.data = await this.storage.load(this.accountId);
        this.renderBodyContent();
        new Notice(this.ctx.tr.recordAdded);
      },
    }).open();
  }

  private async checkAutoTransactions(): Promise<void> {
    const data = this.data;
    if (!data || this.isCheckingAutoTransactions) return;
    this.isCheckingAutoTransactions = true;

    try {
      const deps: AutoTxDeps = {
        today: getTodayStr(),
        now: Date.now(),
        nowTime: getTodayTime(),
        newId: () => crypto.randomUUID(),
        labels: {
          depositInterestCat: this.ctx.tr.depositInterestCat,
          depositInterestNote: this.ctx.tr.depositInterestNote,
          depositRefundCat: this.ctx.tr.depositRefundCat,
          depositRefundNote: this.ctx.tr.depositRefundNote,
          depositOpeningCat: this.ctx.tr.depositOpeningCat,
          depositOpenNote: this.ctx.tr.depositOpenNote,
          creditDefaultCat: this.ctx.tr.creditDefaultCat,
          creditPaymentNote: this.ctx.tr.creditPaymentNote,
        },
      };

      const result = applyAutoTransactions(data, deps);
      const debtLabels: DebtRecordLabels = {
        debtDefaultCat: this.ctx.tr.debtDefaultCat,
        debtRepayNote: this.ctx.tr.debtRepayNote,
        debtInterestNote: this.ctx.tr.debtInterestNote,
        debtInterestCategory: this.ctx.tr.debtInterestCategory,
      };
      const debtResult = reconcileAllDebts(
        data.debts,
        result.records,
        debtLabels,
        { newId: deps.newId, now: deps.now }
      );

      const recordsChanged = result.changed.records || debtResult.changed.records;
      const debtsChanged = debtResult.changed.debts;
      if (!recordsChanged && !result.changed.deposits && !result.changed.credits && !debtsChanged) return;

      this.ctx.data = {
        ...data,
        records: debtResult.records,
        debts: debtResult.debts,
        deposits: result.deposits,
        credits: result.credits,
      };

      if (recordsChanged) await this.storage.saveAllRecords(this.accountId, debtResult.records);
      if (debtsChanged) await this.storage.saveAllDebts(this.accountId, debtResult.debts);
      if (result.changed.deposits) await this.storage.saveAllDeposits(this.accountId, result.deposits);
      if (result.changed.credits) await this.storage.saveAllCredits(this.accountId, result.credits);
    } finally {
      this.isCheckingAutoTransactions = false;
    }
  }
}
