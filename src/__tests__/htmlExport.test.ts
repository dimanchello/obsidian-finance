import { describe, it, expect } from 'vitest';
import {
  CreditStatus,
  CreditType,
  CurrencyOperationType,
  DebtDirection,
  DebtMovementType,
  DepositAccrualType,
  DepositStatus,
  DepositType,
  HTML_EXPORT_SECTIONS,
  HtmlExportSection,
  PaymentStatus,
  RecordType,
} from '../constants';
import type {
  CreditRecord,
  CurrencyExchange,
  DebtRecord,
  DepositRecord,
  FinanceRecord,
} from '../types';
import { t } from '../i18n';
import {
  analyzeBrokenLinks,
  buildHtmlExportTranslations,
  filterByDateOnlyRange,
  filterByDateTimeRange,
  generateHtmlExportFiles,
  HTML_EXPORT_INDEX_FILE,
  HTML_EXPORT_STYLE_FILE,
  HtmlExportTheme,
  type HtmlExportTranslations,
} from '../domain/htmlExport';

const TEST_TRANSLATIONS: HtmlExportTranslations = buildHtmlExportTranslations(t('en'));

const TEST_CURRENCY = 'USD';
const TEST_EXPORTED_AT = '2026-11-30 12:00';
const PAGINATION_TEST_COUNT = 5;
const PAGINATION_TEST_PAGE_SIZE = 2;
const INCOME_AMOUNT = 1500;
const EXPENSE_AMOUNT = 400;
const INTERNAL_INCOME_AMOUNT = 9000;
const INTERNAL_EXPENSE_AMOUNT = 3000;

function makeRecord(overrides: Partial<FinanceRecord> = {}): FinanceRecord {
  return {
    id: overrides.id ?? 'rec-1',
    createdAt: overrides.createdAt ?? 1000,
    date: overrides.date ?? '2026-11-01',
    time: overrides.time ?? '10:00',
    type: overrides.type ?? RecordType.EXPENSE,
    amount: overrides.amount ?? EXPENSE_AMOUNT,
    category: overrides.category ?? 'Food',
    tag: overrides.tag ?? '',
    payer: overrides.payer ?? '',
    note: overrides.note ?? '',
    attachmentPath: overrides.attachmentPath ?? '',
    ...(overrides.isInternal !== undefined ? { isInternal: overrides.isInternal } : {}),
  };
}

describe('generateHtmlExportFiles', () => {
  describe('pagination splitting', () => {
    it('generates style.css, index.html, and page-N.html files according to pageSize', () => {
      const records = Array.from({ length: PAGINATION_TEST_COUNT }, (_, idx) =>
        makeRecord({
          id: `rec-${idx + 1}`,
          createdAt: idx + 1,
          date: `2026-11-0${idx + 1}`,
          note: `Item ${idx + 1}`,
        }),
      );

      const result = generateHtmlExportFiles({
        accountName: 'Main Card',
        currency: TEST_CURRENCY,
        records,
        pageSize: PAGINATION_TEST_PAGE_SIZE,
        exportAttachments: false,
        translations: TEST_TRANSLATIONS,
        exportedAt: TEST_EXPORTED_AT,
      });

      const paths = result.files.map((f) => f.relativePath);
      expect(paths).toEqual([
        HTML_EXPORT_STYLE_FILE,
        HTML_EXPORT_INDEX_FILE,
        'page-2.html',
        'page-3.html',
      ]);
    });

    it('links prev and next pages correctly across paginated HTML files', () => {
      const records = Array.from({ length: PAGINATION_TEST_COUNT }, (_, idx) =>
        makeRecord({
          id: `rec-${idx + 1}`,
          createdAt: idx + 1,
          date: `2026-11-0${idx + 1}`,
        }),
      );

      const result = generateHtmlExportFiles({
        accountName: 'Main Card',
        currency: TEST_CURRENCY,
        records,
        pageSize: PAGINATION_TEST_PAGE_SIZE,
        exportAttachments: false,
        translations: TEST_TRANSLATIONS,
        exportedAt: TEST_EXPORTED_AT,
      });

      const page2 = result.files.find((f) => f.relativePath === 'page-2.html');
      expect(page2?.content).toContain(`href="${HTML_EXPORT_INDEX_FILE}"`);
      expect(page2?.content).toContain('href="page-3.html"');
    });

    it('generates index.html even when records array is empty', () => {
      const result = generateHtmlExportFiles({
        accountName: 'Empty',
        currency: TEST_CURRENCY,
        records: [],
        pageSize: PAGINATION_TEST_PAGE_SIZE,
        exportAttachments: false,
        translations: TEST_TRANSLATIONS,
        exportedAt: TEST_EXPORTED_AT,
      });

      expect(result.files.map((f) => f.relativePath)).toEqual([
        HTML_EXPORT_STYLE_FILE,
        HTML_EXPORT_INDEX_FILE,
      ]);
    });
  });

  describe('HTML escaping', () => {
    it('escapes special HTML characters in account name and record fields', () => {
      const xssRecord = makeRecord({
        category: '<script>alert("xss")</script>',
        tag: 'a&b',
        payer: '"Alice"',
        note: "Bob's <note>",
      });

      const result = generateHtmlExportFiles({
        accountName: 'My <Account> & "Co"',
        currency: TEST_CURRENCY,
        records: [xssRecord],
        pageSize: PAGINATION_TEST_PAGE_SIZE,
        exportAttachments: false,
        translations: TEST_TRANSLATIONS,
        exportedAt: TEST_EXPORTED_AT,
      });

      const indexHtml = result.files.find((f) => f.relativePath === HTML_EXPORT_INDEX_FILE)?.content ?? '';
      expect(indexHtml).not.toContain('<script>');
      expect(indexHtml).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
      expect(indexHtml).toContain('My &lt;Account&gt; &amp; &quot;Co&quot;');
      expect(indexHtml).toContain('Bob&#39;s &lt;note&gt;');
    });
  });

  describe('summary totals calculation', () => {
    it('excludes internal records from income, expense, and balance totals', () => {
      const records: FinanceRecord[] = [
        makeRecord({ id: '1', type: RecordType.INCOME, amount: INCOME_AMOUNT }),
        makeRecord({ id: '2', type: RecordType.EXPENSE, amount: EXPENSE_AMOUNT }),
        makeRecord({ id: '3', type: RecordType.INCOME, amount: INTERNAL_INCOME_AMOUNT, isInternal: true }),
        makeRecord({ id: '4', type: RecordType.EXPENSE, amount: INTERNAL_EXPENSE_AMOUNT, isInternal: true }),
      ];

      const result = generateHtmlExportFiles({
        accountName: 'Totals',
        currency: TEST_CURRENCY,
        records,
        pageSize: PAGINATION_TEST_PAGE_SIZE,
        exportAttachments: false,
        translations: TEST_TRANSLATIONS,
        exportedAt: TEST_EXPORTED_AT,
      });

      const indexHtml = result.files.find((f) => f.relativePath === HTML_EXPORT_INDEX_FILE)?.content ?? '';
      expect(indexHtml).toContain('1\u00a0500,00\u00a0USD');
      expect(indexHtml).toContain('400,00\u00a0USD');
      expect(indexHtml).toContain('+1\u00a0100,00\u00a0USD');
    });
  });

  describe('attachment path mapping', () => {
    it('maps unique relative attachment paths and renders links when exportAttachments is true', () => {
      const records: FinanceRecord[] = [
        makeRecord({ id: '1', attachmentPath: 'folderA/receipt.png' }),
        makeRecord({ id: '2', attachmentPath: 'folderB/receipt.png' }),
        makeRecord({ id: '3', attachmentPath: 'folderA/receipt.png' }),
      ];

      const result = generateHtmlExportFiles({
        accountName: 'Attachments',
        currency: TEST_CURRENCY,
        records,
        pageSize: PAGINATION_TEST_PAGE_SIZE,
        exportAttachments: true,
        translations: TEST_TRANSLATIONS,
        exportedAt: TEST_EXPORTED_AT,
      });

      expect(result.attachmentPaths).toEqual([
        { vaultPath: 'folderA/receipt.png', relativePath: 'attachments/receipt.png' },
        { vaultPath: 'folderB/receipt.png', relativePath: 'attachments/receipt-2.png' },
      ]);

      const indexHtml = result.files.find((f) => f.relativePath === HTML_EXPORT_INDEX_FILE)?.content ?? '';
      expect(indexHtml).toContain('attachments/receipt.png');
    });

    it('returns empty attachmentPaths and omits attachment links when exportAttachments is false', () => {
      const records: FinanceRecord[] = [
        makeRecord({ id: '1', attachmentPath: 'folderA/receipt.png' }),
      ];

      const result = generateHtmlExportFiles({
        accountName: 'No Attachments',
        currency: TEST_CURRENCY,
        records,
        pageSize: PAGINATION_TEST_PAGE_SIZE,
        exportAttachments: false,
        translations: TEST_TRANSLATIONS,
        exportedAt: TEST_EXPORTED_AT,
      });

      expect(result.attachmentPaths).toEqual([]);
      const indexHtml = result.files.find((f) => f.relativePath === HTML_EXPORT_INDEX_FILE)?.content ?? '';
      expect(indexHtml).not.toContain('attachments/receipt.png');
    });
  });

  describe('multi-section export', () => {
    const sampleDebt: DebtRecord = {
      id: 'debt-1',
      person: 'Alice',
      amount: 500,
      originalAmount: 500,
      interestRate: 0,
      direction: DebtDirection.LENT,
      date: '2026-11-05',
      time: '12:00',
      dueDate: '2026-12-01',
      createdAt: 100,
      note: '',
      movements: [],
    };
    const sampleCredit: CreditRecord = {
      id: 'credit-1',
      name: 'Auto Loan',
      type: CreditType.AUTO,
      bankName: 'BankA',
      originalAmount: 10000,
      currentAmount: 8000,
      interestRate: 12,
      monthlyPayment: 500,
      termMonths: 24,
      startDate: '2026-11-02',
      createdAt: 200,
      note: '',
      status: CreditStatus.ACTIVE,
      earlyRepaymentOption: null,
      payments: [],
    };
    const sampleDeposit: DepositRecord = {
      id: 'dep-1',
      name: 'Savings',
      type: DepositType.TERM,
      bankName: 'BankB',
      amount: 3000,
      interestRate: 8,
      startDate: '2026-11-03',
      termMonths: 12,
      accrualType: DepositAccrualType.TO_ACCOUNT,
      createdAt: 300,
      note: '',
      status: DepositStatus.ACTIVE,
      accruals: [],
      topUps: [],
      withdrawals: [],
    };
    const sampleExchange: CurrencyExchange = {
      id: 'ex-1',
      createdAt: 400,
      date: '2026-11-04',
      time: '15:00',
      type: CurrencyOperationType.BUY,
      amountInAccountCurrency: 1000,
      targetCurrency: 'EUR',
      targetAmount: 10,
      exchangeRate: 100,
      provider: 'Exchange',
      note: '',
    };

    it('generates files for all selected sections with index.html as first section', () => {
      const result = generateHtmlExportFiles({
        accountName: 'Full Account',
        currency: TEST_CURRENCY,
        records: [makeRecord()],
        debts: [sampleDebt],
        credits: [sampleCredit],
        deposits: [sampleDeposit],
        exchanges: [sampleExchange],
        sections: [...HTML_EXPORT_SECTIONS],
        pageSize: PAGINATION_TEST_PAGE_SIZE,
        exportAttachments: false,
        translations: TEST_TRANSLATIONS,
        exportedAt: TEST_EXPORTED_AT,
      });

      const paths = result.files.map((f) => f.relativePath);
      expect(paths).toEqual([
        HTML_EXPORT_STYLE_FILE,
        HTML_EXPORT_INDEX_FILE,
        'records.html',
        'debts.html',
        'credits.html',
        'deposits.html',
        'currency.html',
      ]);
    });

    it('renders navigation tabs across all sections when multiple sections are exported', () => {
      const result = generateHtmlExportFiles({
        accountName: 'Full Account',
        currency: TEST_CURRENCY,
        records: [makeRecord()],
        debts: [sampleDebt],
        sections: [HtmlExportSection.OVERVIEW, HtmlExportSection.DEBTS],
        pageSize: PAGINATION_TEST_PAGE_SIZE,
        exportAttachments: false,
        translations: TEST_TRANSLATIONS,
        exportedAt: TEST_EXPORTED_AT,
      });

      const indexHtml = result.files.find((f) => f.relativePath === HTML_EXPORT_INDEX_FILE)?.content ?? '';
      expect(indexHtml).toContain('href="debts.html"');
    });

    it('exports a single non-records section as index.html', () => {
      const result = generateHtmlExportFiles({
        accountName: 'Debts Only',
        currency: TEST_CURRENCY,
        records: [],
        debts: [sampleDebt],
        sections: [HtmlExportSection.DEBTS],
        pageSize: PAGINATION_TEST_PAGE_SIZE,
        exportAttachments: false,
        translations: TEST_TRANSLATIONS,
        exportedAt: TEST_EXPORTED_AT,
      });

      const indexHtml = result.files.find((f) => f.relativePath === HTML_EXPORT_INDEX_FILE)?.content ?? '';
      expect(indexHtml).toContain('Alice');
    });
  });

  describe('period filtering', () => {
    it('filters records by datetime-local range', () => {
      const r1 = makeRecord({ id: '1', date: '2026-11-01', time: '09:00' });
      const r2 = makeRecord({ id: '2', date: '2026-11-01', time: '14:00' });
      const r3 = makeRecord({ id: '3', date: '2026-11-02', time: '18:00' });

      const filtered = filterByDateTimeRange([r1, r2, r3], '2026-11-01T10:00', '2026-11-02T12:00');
      expect(filtered.map((r) => r.id)).toEqual(['2']);
    });

    it('filters date-only entities by startDate bounds', () => {
      const c1 = { startDate: '2026-10-31' };
      const c2 = { startDate: '2026-11-05' };
      const c3 = { startDate: '2026-11-20' };

      const filtered = filterByDateOnlyRange([c1, c2, c3], '2026-11-01T08:00', '2026-11-10T20:00');
      expect(filtered).toEqual([c2]);
    });
  });

  describe('linked records and broken links', () => {
    const debt: DebtRecord = {
      id: 'debt-linked-1',
      person: 'Bob',
      amount: 200,
      originalAmount: 200,
      interestRate: 0,
      direction: DebtDirection.BORROWED,
      date: '2026-11-05',
      time: '10:00',
      dueDate: '',
      createdAt: 1,
      note: '',
      movements: [],
    };
    const linkedRec: FinanceRecord = {
      ...makeRecord({ id: 'rec-linked', date: '2026-11-05', time: '10:00' }),
      linkedId: debt.id,
    };

    it('detects broken links when records is selected without target section', () => {
      const analysis = analyzeBrokenLinks({
        records: [linkedRec],
        debts: [debt],
        credits: [],
        deposits: [],
        exchanges: [],
        selectedSections: new Set([HtmlExportSection.RECORDS]),
      });

      expect(analysis).toEqual({
        brokenCount: 1,
        danglingCount: 0,
        missingSections: [HtmlExportSection.DEBTS],
      });
    });

    it('counts links to deleted entities as dangling', () => {
      const danglingRecord: FinanceRecord = {
        ...makeRecord({ id: 'rec-dangling' }),
        linkedId: 'deleted-entity',
      };

      const analysis = analyzeBrokenLinks({
        records: [danglingRecord],
        debts: [],
        credits: [],
        deposits: [],
        exchanges: [],
        selectedSections: new Set([HtmlExportSection.RECORDS]),
      });

      expect(analysis).toEqual({
        brokenCount: 0,
        danglingCount: 1,
        missingSections: [],
      });
    });

    it('reports zero broken links when both records and target section are selected', () => {
      const analysis = analyzeBrokenLinks({
        records: [linkedRec],
        debts: [debt],
        credits: [],
        deposits: [],
        exchanges: [],
        selectedSections: new Set([HtmlExportSection.RECORDS, HtmlExportSection.DEBTS]),
      });

      expect(analysis.brokenCount).toBe(0);
    });

    it('renders clickable anchor link when target section is exported', () => {
      const result = generateHtmlExportFiles({
        accountName: 'Linked OK',
        currency: TEST_CURRENCY,
        records: [linkedRec],
        debts: [debt],
        sections: [HtmlExportSection.RECORDS, HtmlExportSection.DEBTS],
        pageSize: PAGINATION_TEST_PAGE_SIZE,
        exportAttachments: false,
        translations: TEST_TRANSLATIONS,
        exportedAt: TEST_EXPORTED_AT,
      });

      const indexHtml = result.files.find((f) => f.relativePath === HTML_EXPORT_INDEX_FILE)?.content ?? '';
      expect(indexHtml).toContain(`href="debts.html#debt-${debt.id}"`);
    });

    it('renders broken link badge instead of anchor when target section is omitted', () => {
      const result = generateHtmlExportFiles({
        accountName: 'Linked Broken',
        currency: TEST_CURRENCY,
        records: [linkedRec],
        debts: [debt],
        sections: [HtmlExportSection.RECORDS],
        pageSize: PAGINATION_TEST_PAGE_SIZE,
        exportAttachments: false,
        translations: TEST_TRANSLATIONS,
        exportedAt: TEST_EXPORTED_AT,
      });

      const indexHtml = result.files.find((f) => f.relativePath === HTML_EXPORT_INDEX_FILE)?.content ?? '';
      expect(indexHtml).toContain('class="linked-badge broken"');
    });
  });

  describe('multilingual export', () => {
    it('sets html lang attribute from locale option', () => {
      const result = generateHtmlExportFiles({
        accountName: 'Main',
        currency: TEST_CURRENCY,
        records: [makeRecord()],
        locale: 'ru',
        pageSize: PAGINATION_TEST_PAGE_SIZE,
        exportAttachments: false,
        translations: buildHtmlExportTranslations(t('ru')),
        exportedAt: TEST_EXPORTED_AT,
      });

      const indexHtml = result.files.find((f) => f.relativePath === HTML_EXPORT_INDEX_FILE)?.content ?? '';
      expect(indexHtml).toContain('<html lang="ru">');
    });

    it('renders Russian translations when ru locale is used', () => {
      const ruTr = t('ru');
      const result = generateHtmlExportFiles({
        accountName: 'Main',
        currency: TEST_CURRENCY,
        records: [makeRecord()],
        locale: 'ru',
        pageSize: PAGINATION_TEST_PAGE_SIZE,
        exportAttachments: false,
        translations: buildHtmlExportTranslations(ruTr),
        exportedAt: TEST_EXPORTED_AT,
      });

      const indexHtml = result.files.find((f) => f.relativePath === HTML_EXPORT_INDEX_FILE)?.content ?? '';
      expect(indexHtml).toContain(ruTr.htmlExportTitle);
    });

    it('renders English translations when en locale is used', () => {
      const enTr = t('en');
      const result = generateHtmlExportFiles({
        accountName: 'Main',
        currency: TEST_CURRENCY,
        records: [makeRecord()],
        locale: 'en',
        pageSize: PAGINATION_TEST_PAGE_SIZE,
        exportAttachments: false,
        translations: buildHtmlExportTranslations(enTr),
        exportedAt: TEST_EXPORTED_AT,
      });

      const indexHtml = result.files.find((f) => f.relativePath === HTML_EXPORT_INDEX_FILE)?.content ?? '';
      expect(indexHtml).toContain('<html lang="en">');
      expect(indexHtml).toContain(enTr.htmlExportTitle);
    });
  });

  describe('expandable entity details', () => {
    it('renders collapsible movements details for debts', () => {
      const debt: DebtRecord = {
        id: 'debt-det-1',
        person: 'Ivan',
        amount: 300,
        originalAmount: 500,
        interestRate: 0,
        direction: DebtDirection.LENT,
        date: '2026-11-01',
        time: '10:00',
        dueDate: '',
        createdAt: 1,
        note: '',
        movements: [
          {
            id: 'mov-1',
            type: DebtMovementType.REPAY,
            amount: 200,
            date: '2026-11-10',
            time: '12:00',
            createdAt: 2,
            note: 'Partial return',
          },
        ],
      };

      const result = generateHtmlExportFiles({
        accountName: 'Debts',
        currency: TEST_CURRENCY,
        records: [],
        debts: [debt],
        sections: [HtmlExportSection.DEBTS],
        pageSize: PAGINATION_TEST_PAGE_SIZE,
        exportAttachments: false,
        translations: buildHtmlExportTranslations(t('en')),
        exportedAt: TEST_EXPORTED_AT,
      });

      const indexHtml = result.files.find((f) => f.relativePath === HTML_EXPORT_INDEX_FILE)?.content ?? '';
      expect(indexHtml).toContain('class="entity-details-toggle"');
      expect(indexHtml).toContain('class="entity-details-row"');
      expect(indexHtml).toContain('<td colspan="9">');
      expect(indexHtml).toContain('<table class="entity-details-table">');
      expect(indexHtml).toContain('Partial return');
    });

    it('renders collapsible payment schedule for credits', () => {
      const credit: CreditRecord = {
        id: 'credit-det-1',
        name: 'Mortgage',
        type: CreditType.MORTGAGE,
        bankName: 'Bank',
        originalAmount: 10000,
        currentAmount: 9500,
        interestRate: 10,
        monthlyPayment: 500,
        termMonths: 24,
        startDate: '2026-11-01',
        createdAt: 1,
        note: '',
        status: CreditStatus.ACTIVE,
        earlyRepaymentOption: null,
        payments: [
          {
            id: 'pay-1',
            amount: 500,
            dueDate: '2026-12-01',
            status: PaymentStatus.PENDING,
            principalPart: 420,
            interestPart: 80,
          },
        ],
      };

      const result = generateHtmlExportFiles({
        accountName: 'Credits',
        currency: TEST_CURRENCY,
        records: [],
        credits: [credit],
        sections: [HtmlExportSection.CREDITS],
        pageSize: PAGINATION_TEST_PAGE_SIZE,
        exportAttachments: false,
        translations: buildHtmlExportTranslations(t('en')),
        exportedAt: TEST_EXPORTED_AT,
      });

      const indexHtml = result.files.find((f) => f.relativePath === HTML_EXPORT_INDEX_FILE)?.content ?? '';
      expect(indexHtml).toContain('class="entity-details-toggle"');
      expect(indexHtml).toContain('class="entity-details-row"');
      expect(indexHtml).toContain('<td colspan="11">');
      expect(indexHtml).toContain('<table class="entity-details-table">');
      expect(indexHtml).toContain('2026-12-01');
    });

    it('renders collapsible accruals and operations for deposits', () => {
      const deposit: DepositRecord = {
        id: 'dep-det-1',
        name: 'Term Deposit',
        type: DepositType.TERM,
        bankName: 'Bank',
        amount: 2000,
        interestRate: 9,
        startDate: '2026-11-01',
        termMonths: 12,
        accrualType: DepositAccrualType.TO_ACCOUNT,
        createdAt: 1,
        note: '',
        status: DepositStatus.ACTIVE,
        accruals: [
          { id: 'acc-1', amount: 15, dueDate: '2026-12-01', status: PaymentStatus.PAID, paidDate: '2026-12-01' },
        ],
        topUps: [
          { id: 'tu-1', amount: 500, date: '2026-11-15', time: '11:00', createdAt: 2, note: 'Bonus' },
        ],
        withdrawals: [],
      };

      const result = generateHtmlExportFiles({
        accountName: 'Deposits',
        currency: TEST_CURRENCY,
        records: [],
        deposits: [deposit],
        sections: [HtmlExportSection.DEPOSITS],
        pageSize: PAGINATION_TEST_PAGE_SIZE,
        exportAttachments: false,
        translations: buildHtmlExportTranslations(t('en')),
        exportedAt: TEST_EXPORTED_AT,
      });

      const indexHtml = result.files.find((f) => f.relativePath === HTML_EXPORT_INDEX_FILE)?.content ?? '';
      expect(indexHtml).toContain('class="entity-details-toggle"');
      expect(indexHtml).toContain('class="entity-details-row"');
      expect(indexHtml).toContain('<td colspan="9">');
      expect(indexHtml).toContain('<table class="entity-details-table">');
      expect(indexHtml).toContain('Bonus');
    });
  });

  describe('localized output and period semantics', () => {
    it('renders a localized empty state instead of a literal zero', () => {
      const result = generateHtmlExportFiles({
        accountName: 'Empty',
        currency: TEST_CURRENCY,
        records: [],
        sections: [HtmlExportSection.RECORDS],
        pageSize: PAGINATION_TEST_PAGE_SIZE,
        exportAttachments: false,
        translations: TEST_TRANSLATIONS,
        exportedAt: TEST_EXPORTED_AT,
      });

      const indexHtml = result.files.find((f) => f.relativePath === HTML_EXPORT_INDEX_FILE)?.content ?? '';
      expect(indexHtml).toContain(TEST_TRANSLATIONS.noRecords);
      expect(indexHtml).not.toContain('class="empty-state">0</td>');
    });

    it('renders a month unit instead of the "by month" heading', () => {
      const credit: CreditRecord = {
        id: 'credit-term',
        name: 'Loan',
        type: CreditType.AUTO,
        bankName: 'Bank',
        originalAmount: 1000,
        currentAmount: 1000,
        interestRate: 10,
        monthlyPayment: 100,
        termMonths: 12,
        startDate: '2026-11-02',
        createdAt: 1,
        note: '',
        status: CreditStatus.ACTIVE,
        earlyRepaymentOption: null,
        payments: [],
      };

      const result = generateHtmlExportFiles({
        accountName: 'Credits',
        currency: TEST_CURRENCY,
        records: [],
        credits: [credit],
        sections: [HtmlExportSection.CREDITS],
        pageSize: PAGINATION_TEST_PAGE_SIZE,
        exportAttachments: false,
        translations: TEST_TRANSLATIONS,
        exportedAt: TEST_EXPORTED_AT,
      });

      const indexHtml = result.files.find((f) => f.relativePath === HTML_EXPORT_INDEX_FILE)?.content ?? '';
      expect(indexHtml).toContain(`12 ${TEST_TRANSLATIONS.monthsUnit}`);
      expect(indexHtml).not.toContain(`12 ${TEST_TRANSLATIONS.byMonth}`);
    });

    it('keeps current assets in the overview even when they predate the period', () => {
      const lentDebt: DebtRecord = {
        id: 'debt-old',
        person: 'Alice',
        amount: 500,
        originalAmount: 500,
        interestRate: 0,
        direction: DebtDirection.LENT,
        date: '2025-01-01',
        time: '10:00',
        dueDate: '',
        createdAt: 1,
        note: '',
        movements: [],
      };

      const result = generateHtmlExportFiles({
        accountName: 'Overview',
        currency: TEST_CURRENCY,
        records: [],
        debts: [lentDebt],
        sections: [HtmlExportSection.OVERVIEW],
        dateFrom: '2026-11-01T00:00',
        dateTo: '2026-11-30T23:59',
        pageSize: PAGINATION_TEST_PAGE_SIZE,
        exportAttachments: false,
        translations: TEST_TRANSLATIONS,
        exportedAt: TEST_EXPORTED_AT,
      });

      const indexHtml = result.files.find((f) => f.relativePath === HTML_EXPORT_INDEX_FILE)?.content ?? '';
      expect(indexHtml).toContain('500,00\u00a0USD');
    });

    it('computes currency balances from all exchanges, not only the selected period', () => {
      const oldExchange: CurrencyExchange = {
        id: 'ex-old',
        createdAt: 1,
        date: '2025-01-01',
        time: '10:00',
        type: CurrencyOperationType.BUY,
        amountInAccountCurrency: 1000,
        targetCurrency: 'EUR',
        targetAmount: 10,
        exchangeRate: 100,
        provider: '',
        note: '',
      };
      const recentExchange: CurrencyExchange = {
        id: 'ex-recent',
        createdAt: 2,
        date: '2026-11-05',
        time: '10:00',
        type: CurrencyOperationType.SELL,
        amountInAccountCurrency: 200,
        targetCurrency: 'EUR',
        targetAmount: 2,
        exchangeRate: 100,
        provider: '',
        note: '',
      };

      const result = generateHtmlExportFiles({
        accountName: 'Currency',
        currency: TEST_CURRENCY,
        records: [],
        exchanges: [oldExchange, recentExchange],
        sections: [HtmlExportSection.CURRENCY],
        dateFrom: '2026-11-01T00:00',
        dateTo: '2026-11-30T23:59',
        pageSize: PAGINATION_TEST_PAGE_SIZE,
        exportAttachments: false,
        translations: TEST_TRANSLATIONS,
        exportedAt: TEST_EXPORTED_AT,
      });

      const indexHtml = result.files.find((f) => f.relativePath === HTML_EXPORT_INDEX_FILE)?.content ?? '';
      expect(indexHtml).toContain('8,00\u00a0EUR');
      expect(indexHtml).not.toContain('-2,00\u00a0EUR');
    });

    it('reports the number of records actually exported after period filtering', () => {
      const result = generateHtmlExportFiles({
        accountName: 'Count',
        currency: TEST_CURRENCY,
        records: [
          makeRecord({ id: 'in-period', date: '2026-11-10' }),
          makeRecord({ id: 'out-of-period', date: '2026-12-10' }),
        ],
        sections: [HtmlExportSection.RECORDS],
        dateFrom: '2026-11-01T00:00',
        dateTo: '2026-11-30T23:59',
        pageSize: PAGINATION_TEST_PAGE_SIZE,
        exportAttachments: false,
        translations: TEST_TRANSLATIONS,
        exportedAt: TEST_EXPORTED_AT,
      });

      expect(result.exportedRecordCount).toBe(1);
    });

    it('reports zero exported records when the records section is not selected', () => {
      const result = generateHtmlExportFiles({
        accountName: 'Count',
        currency: TEST_CURRENCY,
        records: [makeRecord()],
        sections: [HtmlExportSection.DEBTS],
        pageSize: PAGINATION_TEST_PAGE_SIZE,
        exportAttachments: false,
        translations: TEST_TRANSLATIONS,
        exportedAt: TEST_EXPORTED_AT,
      });

      expect(result.exportedRecordCount).toBe(0);
    });
  });

  describe('theme selection', () => {
    it('omits data-theme when theme is auto', () => {
      const result = generateHtmlExportFiles({
        accountName: 'Main',
        currency: TEST_CURRENCY,
        records: [],
        sections: [HtmlExportSection.RECORDS],
        pageSize: PAGINATION_TEST_PAGE_SIZE,
        exportAttachments: false,
        locale: 'ru',
        theme: HtmlExportTheme.AUTO,
        translations: buildHtmlExportTranslations(t('ru')),
        exportedAt: TEST_EXPORTED_AT,
      });

      const indexHtml = result.files.find((f) => f.relativePath === HTML_EXPORT_INDEX_FILE)?.content ?? '';
      const styleCss = result.files.find((f) => f.relativePath === HTML_EXPORT_STYLE_FILE)?.content ?? '';
      expect(indexHtml).toContain('<html lang="ru">');
      expect(indexHtml).not.toContain('data-theme');
      expect(styleCss).toContain(':root[data-theme="dark"]');
    });

    it('sets data-theme="light" on html when theme is light', () => {
      const result = generateHtmlExportFiles({
        accountName: 'Main',
        currency: TEST_CURRENCY,
        records: [],
        sections: [HtmlExportSection.RECORDS],
        pageSize: PAGINATION_TEST_PAGE_SIZE,
        exportAttachments: false,
        locale: 'en',
        theme: HtmlExportTheme.LIGHT,
        translations: buildHtmlExportTranslations(t('en')),
        exportedAt: TEST_EXPORTED_AT,
      });

      const indexHtml = result.files.find((f) => f.relativePath === HTML_EXPORT_INDEX_FILE)?.content ?? '';
      expect(indexHtml).toContain('<html lang="en" data-theme="light">');
    });

    it('sets data-theme="dark" on html when theme is dark', () => {
      const result = generateHtmlExportFiles({
        accountName: 'Main',
        currency: TEST_CURRENCY,
        records: [],
        sections: [HtmlExportSection.RECORDS],
        pageSize: PAGINATION_TEST_PAGE_SIZE,
        exportAttachments: false,
        locale: 'en',
        theme: HtmlExportTheme.DARK,
        translations: buildHtmlExportTranslations(t('en')),
        exportedAt: TEST_EXPORTED_AT,
      });

      const indexHtml = result.files.find((f) => f.relativePath === HTML_EXPORT_INDEX_FILE)?.content ?? '';
      expect(indexHtml).toContain('<html lang="en" data-theme="dark">');
    });
  });
});
