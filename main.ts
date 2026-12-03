import {
  App,
  MarkdownPostProcessorContext,
  Notice,
  Plugin,
  PluginSettingTab,
  Setting,
  SettingDefinitionItem,
  TFile,
} from 'obsidian';
import { FinanceStorage } from './src/storage';
import { AccountView }    from './src/AccountView';
import { PluginSettings, DEFAULT_SETTINGS, MINT_GUARD_MS, CODE_BLOCK_LANGUAGES, PAGE_SIZE_OPTIONS } from './src/types';
import { getLocaleFromApp, t } from './src/i18n';
import { collectAccountIds, insertAccountId, newAccountId, parseAccountId } from './src/domain/accountId';
import { OrphanedAccountsModal } from './src/OrphanedAccountsModal';

type ResolvedAccountId =
  | { kind: 'ok'; id: string }
  | { kind: 'invalid'; raw: string }
  | { kind: 'unwritable' };

export default class FinanceManagerPlugin extends Plugin {
  override settings!: PluginSettings;
  storage!:  FinanceStorage;
  /** Guards against the re-render our own note write triggers. */
  private mintedBlocks = new Set<string>();

  override async onload(): Promise<void> {
    await this.loadSettings();
    this.storage = new FinanceStorage(this.app, this.manifest.id, this.settings.defaultCurrency);

    const processAccountBlock = async (source: string, el: HTMLElement, ctx: MarkdownPostProcessorContext) => {
      const resolved = await this.resolveAccountId(source, el, ctx);
      if (resolved.kind !== 'ok') {
        this.renderBlockError(el, resolved);
        return;
      }
      const view = new AccountView(this.app, el, resolved.id, ctx.sourcePath, this.storage, this.settings, this.manifest.id);
      ctx.addChild(view);
      await view.render();
    };

    CODE_BLOCK_LANGUAGES.forEach(lang => {
      try {
        this.registerMarkdownCodeBlockProcessor(lang, processAccountBlock);
      } catch (err: unknown) {
        console.warn(`[finance] Could not register code block processor for "${lang}":`, err);
      }
    });

    this.addCommand({
      id: 'find-orphaned-accounts',
      name: t(getLocaleFromApp(this.app)).commandFindOrphans,
      icon: 'search',
      callback: () => { void this.reportOrphanedAccounts(); },
    });

    this.addCommand({
      id: 'insert-finance-account-template',
      name: t(getLocaleFromApp(this.app)).commandInsertTemplate,
      icon: 'wallet',
      editorCallback: (editor) => {
        const template = '```finance-account\n\n```';
        editor.replaceSelection(template);
        const cursor = editor.getCursor();
        editor.setCursor(cursor.line - 1, 0);
        const tr = t(getLocaleFromApp(this.app));
        new Notice(tr.templateInserted);
      },
    });

    this.addSettingTab(new FinanceSettingTab(this.app, this));
  }

  override onunload(): void {
    void this.storage.flush();
  }

  /**
   * Resolves the account id from the block source, minting and writing one on first render.
   * Writing into a user's note is the riskiest thing this plugin does, so it only happens
   * when the id is absent, the section bounds are known, and the block has not been served yet.
   */
  private async resolveAccountId(
    source: string, el: HTMLElement, ctx: MarkdownPostProcessorContext,
  ): Promise<ResolvedAccountId> {
    const parsed = parseAccountId(source);
    if (parsed.kind === 'ok') {
      void this.storage.touchSourcePath(parsed.id, ctx.sourcePath);
      return parsed;
    }
    if (parsed.kind === 'invalid') return parsed;

    const section = ctx.getSectionInfo(el);
    const file = this.app.vault.getAbstractFileByPath(ctx.sourcePath);
    // Embedded/exported views give no section info and no writable note. Creating an
    // account here would leave an orphan folder, so refuse rather than guess.
    if (!section || !(file instanceof TFile)) return { kind: 'unwritable' };

    const blockKey = `${ctx.sourcePath}:${section.lineStart}`;
    if (this.mintedBlocks.has(blockKey)) return { kind: 'unwritable' };
    this.mintedBlocks.add(blockKey);
    // Only guards the re-render our own write triggers; a later deliberate removal
    // of the id line must be able to mint a fresh one.
    window.setTimeout(() => this.mintedBlocks.delete(blockKey), MINT_GUARD_MS);

    const id = newAccountId(crypto.randomUUID());
    let written = false;
    await this.app.vault.process(file, (data) => {
      const next = insertAccountId(data, section.lineStart, section.lineEnd, id);
      if (next === null) return data;
      written = true;
      return next;
    });

    if (!written) {
      this.mintedBlocks.delete(blockKey);
      return { kind: 'unwritable' };
    }
    void this.storage.touchSourcePath(id, ctx.sourcePath);
    return { kind: 'ok', id };
  }

  private renderBlockError(el: HTMLElement, resolved: ResolvedAccountId): void {
    const tr = t(getLocaleFromApp(this.app));
    el.empty();
    el.addClass('finance-manager');
    const box = el.createDiv('finance-block-error');
    if (resolved.kind === 'invalid') {
      box.createEl('strong', { text: tr.blockInvalidIdTitle });
      box.createEl('p', { text: tr.blockInvalidIdDesc.replace('{id}', resolved.raw) });
    } else {
      box.createEl('strong', { text: tr.blockReadOnlyTitle });
      box.createEl('p', { text: tr.blockReadOnlyDesc });
    }
  }

  private async reportOrphanedAccounts(): Promise<void> {
    const tr = t(getLocaleFromApp(this.app));
    const liveIds = new Set<string>();
    for (const file of this.app.vault.getMarkdownFiles()) {
      for (const id of collectAccountIds(await this.app.vault.cachedRead(file))) {
        liveIds.add(id);
      }
    }

    const orphans = await this.storage.findOrphanedAccounts(liveIds);
    if (!orphans.length) {
      new Notice(tr.orphansNone);
      return;
    }
    new OrphanedAccountsModal(this.app, orphans, this.storage).open();
  }

  async loadSettings(): Promise<void> {
    const loaded = (await this.loadData()) as Partial<PluginSettings> | null | undefined;
    this.settings = Object.assign({}, DEFAULT_SETTINGS, loaded);
    // Never share the default array with the module-level constant: the settings
    // tab mutates this list in place.
    this.settings.customCurrencies = [...(loaded?.customCurrencies ?? DEFAULT_SETTINGS.customCurrencies)];
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
    this.storage?.setDefaultCurrency(this.settings.defaultCurrency);
  }
}

class FinanceSettingTab extends PluginSettingTab {
  plugin: FinanceManagerPlugin;

  constructor(app: App, plugin: FinanceManagerPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  override getControlValue(key: string): unknown {
    if (key === 'defaultPageSize') {
      return String(this.plugin.settings.defaultPageSize);
    }
    return (this.plugin.settings as unknown as Record<string, unknown>)[key];
  }

  override async setControlValue(key: string, value: unknown): Promise<void> {
    if (key === 'defaultPageSize') {
      this.plugin.settings.defaultPageSize =
        parseInt(value as string, 10) || DEFAULT_SETTINGS.defaultPageSize;
    } else if (key === 'defaultCurrency') {
      this.plugin.settings.defaultCurrency = (value as string) || DEFAULT_SETTINGS.defaultCurrency;
    } else {
      (this.plugin.settings as unknown as Record<string, unknown>)[key] = value;
    }
    await this.plugin.saveSettings();
  }

  override getSettingDefinitions(): SettingDefinitionItem[] {
    const tr = t(getLocaleFromApp(this.app));
    return [
      {
        type: 'group',
        heading: tr.pluginTitle,
        items: [
          {
            name: tr.defaultCurrency,
            desc: tr.defaultCurrencyDesc,
            control: {
              type: 'text',
              key: 'defaultCurrency',
              defaultValue: DEFAULT_SETTINGS.defaultCurrency,
            },
          },
          {
            name: tr.pageSize,
            control: {
              type: 'dropdown',
              key: 'defaultPageSize',
              defaultValue: String(this.plugin.settings.defaultPageSize),
              options: this.pageSizeOptions(),
            },
          },
        ],
      },
      {
        name: tr.currencyManagement,
        render: (setting: Setting) => {
          setting.settingEl.empty();
          setting.settingEl.addClass('finance-settings-custom-section');
          setting.settingEl.createDiv({
            cls: 'finance-settings-section-title',
            text: tr.currencyManagement,
          });
          this.renderCurrencySection(setting.settingEl, false);
        },
      },
      {
        name: tr.howToUse,
        render: (setting: Setting) => {
          setting.settingEl.empty();
          setting.settingEl.addClass('finance-settings-custom-section');
          setting.settingEl.createDiv({
            cls: 'finance-settings-section-title',
            text: tr.howToUse,
          });
          this.renderUsageSection(setting.settingEl, false);
        },
      },
    ];
  }

  override display(): void {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.addClass('finance-settings');

    const tr = t(getLocaleFromApp(this.app));

    new Setting(containerEl)
      .setName(tr.pluginTitle)
      .setDesc(tr.pluginDesc)
      .setHeading();

    new Setting(containerEl)
      .setName(tr.defaultCurrency)
      .setDesc(tr.defaultCurrencyDesc)
      .addText(text => text
        .setPlaceholder(DEFAULT_SETTINGS.defaultCurrency)
        .setValue(this.plugin.settings.defaultCurrency)
        .onChange(async value => {
          this.plugin.settings.defaultCurrency = value || DEFAULT_SETTINGS.defaultCurrency;
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName(tr.pageSize)
      .addDropdown(dropdown => dropdown
        .addOptions(this.pageSizeOptions())
        .setValue(String(this.plugin.settings.defaultPageSize))
        .onChange(async value => {
          this.plugin.settings.defaultPageSize =
            parseInt(value, 10) || DEFAULT_SETTINGS.defaultPageSize;
          await this.plugin.saveSettings();
        }));

    this.renderCurrencySection(containerEl);
    this.renderUsageSection(containerEl);
  }

  private pageSizeOptions(): Record<string, string> {
    return Object.fromEntries(PAGE_SIZE_OPTIONS.map(size => [String(size), String(size)]));
  }

  private renderCurrencySection(containerEl: HTMLElement, withHeading = true): void {
    const tr = t(getLocaleFromApp(this.app));
    if (withHeading) {
      new Setting(containerEl)
        .setName(tr.currencyManagement)
        .setHeading();
    }

    const currencyListEl = containerEl.createDiv('finance-currency-list');

    const renderCurrencyList = (): void => {
      currencyListEl.empty();

      this.plugin.settings.customCurrencies.forEach((currency, index) => {
        const row = currencyListEl.createDiv('finance-currency-row');
        row.draggable = true;
        row.setAttribute('data-index', String(index));

        row.createSpan({ text: '⠿', cls: 'finance-currency-grip' });
        row.createSpan({ text: currency });
        if (this.plugin.settings.customCurrencies.length > 1) {
          const removeBtn = row.createEl('button', { text: '×', cls: 'finance-currency-remove' });
          removeBtn.addEventListener('click', () => {
            this.plugin.settings.customCurrencies.splice(index, 1);
            void this.plugin.saveSettings();
            renderCurrencyList();
          });
        }

        row.addEventListener('dragstart', event => {
          row.addClass('finance-currency-dragging');
          if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', String(index));
          }
        });

        row.addEventListener('dragover', event => {
          event.preventDefault();
          if (event.dataTransfer) {
            event.dataTransfer.dropEffect = 'move';
          }
          currencyListEl.querySelectorAll('.finance-currency-row').forEach(el => el.removeClass('finance-currency-drop-target'));
          row.addClass('finance-currency-drop-target');
        });

        row.addEventListener('dragleave', () => {
          row.removeClass('finance-currency-drop-target');
        });

        row.addEventListener('drop', event => {
          event.preventDefault();
          row.removeClass('finance-currency-drop-target');
          const rawFrom = event.dataTransfer?.getData('text/plain');
          const fromIndex = rawFrom ? parseInt(rawFrom, 10) : NaN;
          const rawTo = row.getAttribute('data-index');
          const toIndex = rawTo !== null ? parseInt(rawTo, 10) : NaN;
          if (isNaN(fromIndex) || isNaN(toIndex) || fromIndex === toIndex) return;
          const currencies = this.plugin.settings.customCurrencies;
          const [moved] = currencies.splice(fromIndex, 1);
          if (!moved) return;
          currencies.splice(toIndex, 0, moved);
          void this.plugin.saveSettings();
          renderCurrencyList();
        });

        row.addEventListener('dragend', () => {
          currencyListEl.querySelectorAll('.finance-currency-row').forEach(el => {
            el.removeClass('finance-currency-dragging');
            el.removeClass('finance-currency-drop-target');
          });
        });
      });
    };
    renderCurrencyList();

    new Setting(containerEl)
      .setName(tr.addCurrency)
      .setDesc(tr.addCurrencyDesc)
      .addText(text => {
        text.setPlaceholder(tr.currencyPlaceholder);
        text.inputEl.addEventListener('keydown', event => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          const value = text.getValue().trim();
          if (value && !this.plugin.settings.customCurrencies.includes(value)) {
            this.plugin.settings.customCurrencies.push(value);
            void this.plugin.saveSettings();
            renderCurrencyList();
            text.setValue('');
          }
        });
      })
      .addButton(button => button.setButtonText('+').onClick(() => {
        const inputEl = button.buttonEl.parentElement?.querySelector('input');
        const value = inputEl?.value?.trim() || '';
        if (value && !this.plugin.settings.customCurrencies.includes(value)) {
          this.plugin.settings.customCurrencies.push(value);
          void this.plugin.saveSettings();
          renderCurrencyList();
          if (inputEl) inputEl.value = '';
        }
      }));
  }

  private renderUsageSection(containerEl: HTMLElement, withHeading = true): void {
    const tr = t(getLocaleFromApp(this.app));
    if (withHeading) {
      new Setting(containerEl)
        .setName(tr.howToUse)
        .setHeading();
    }
    const list = containerEl.createEl('ul', { cls: 'finance-settings-list' });
    const usage4Text = tr.usage4.replace('{configDir}', this.app.vault.configDir);
    [tr.usage1, tr.usage2, tr.usage3, usage4Text].forEach(text => list.createEl('li', { text }));
  }
}
