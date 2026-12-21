import {
  CreditStatus,
  CurrencyOperationType,
  DATE_FORMAT_LENGTH,
  DebtDirection,
  DebtMovementType,
  DECIMAL_PLACES,
  DepositStatus,
  HTML_EXPORT_SECTIONS,
  HtmlExportSection,
  PaymentStatus,
  PERCENT_DECIMALS,
  RecordType,
  STRING_SEPARATOR,
} from '../constants';
import {
  DEFAULT_SETTINGS,
  PAGE_SIZE_OPTIONS,
  type CreditRecord,
  type CurrencyExchange,
  type DebtRecord,
  type DepositRecord,
  type FinanceRecord,
} from '../types';
import type { Locale, Translations } from '../i18n';
import { fmt, fmtCurrencyAmount, fmtDate } from '../utils';
import { getCurrencyBalances } from './currencyBalance';
import { toDateTimeLocalStr } from './dateMath';
import { isDebtOpen } from './entityLifecycle';
import {
  calcAssets,
  calcCreditBurden,
  calcDebtsBreakdown,
  calcGroupBreakdown,
  calcLiabilities,
  calcNetBalance,
  groupRecordsByMonth,
} from './metrics';

export const HTML_EXPORT_PAGE_SIZES = PAGE_SIZE_OPTIONS;
export const DEFAULT_HTML_EXPORT_PAGE_SIZE = DEFAULT_SETTINGS.defaultPageSize;

export const HTML_EXPORT_ATTACHMENTS_DIR = 'attachments';
export const HTML_EXPORT_STYLE_FILE = 'style.css';
export const HTML_EXPORT_INDEX_FILE = 'index.html';
export const HTML_EXPORT_PAGE_PREFIX = 'page-';
export const HTML_EXPORT_RECORDS_PAGE_PREFIX = 'records-page-';
export const HTML_EXPORT_PAGE_EXT = '.html';
export const DEFAULT_TIME_START = '00:00';
export const DEFAULT_TIME_END = '23:59';
export const DEFAULT_HTML_EXPORT_LOCALE: Locale = 'ru';

export const HtmlExportTheme = {
  AUTO: 'auto',
  LIGHT: 'light',
  DARK: 'dark',
} as const;
export type HtmlExportTheme = (typeof HtmlExportTheme)[keyof typeof HtmlExportTheme];

const PAGINATION_ELLIPSIS_THRESHOLD = 7;
const PAGINATION_NEIGHBORS = 1;
const FIRST_PAGE_NUMBER = 1;
const PAGINATION_ELLIPSIS = 'ellipsis';
const IMAGE_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.svg',
  '.bmp',
  '.avif',
]);

export interface HtmlExportTranslations {
  title: string;
  page: string;
  of: string;
  prev: string;
  next: string;
  totalRecords: string;
  totalIncome: string;
  totalExpense: string;
  balance: string;
  date: string;
  type: string;
  amount: string;
  category: string;
  tag: string;
  payer: string;
  note: string;
  attachment: string;
  incomeLabel: string;
  expenseLabel: string;
  exportedAt: string;
  // Section & extended entity labels
  periodAll: string;
  sectionOverview: string;
  sectionRecords: string;
  sectionDebts: string;
  sectionCredits: string;
  sectionDeposits: string;
  sectionCurrency: string;
  linkedTo: string;
  brokenLinkLabel: string;
  netBalance: string;
  assets: string;
  liabilities: string;
  creditBurden: string;
  byMonth: string;
  byCategory: string;
  month: string;
  total: string;
  person: string;
  direction: string;
  lent: string;
  borrowed: string;
  remaining: string;
  dueDate: string;
  status: string;
  active: string;
  paid: string;
  closed: string;
  name: string;
  bank: string;
  interestRate: string;
  termMonths: string;
  monthlyPayment: string;
  totalCredits: string;
  activeCredits: string;
  totalRemainingDebt: string;
  totalMonthlyPayment: string;
  totalDeposits: string;
  activeDeposits: string;
  totalDepositsAmount: string;
  totalDebts: string;
  totalLent: string;
  totalBorrowed: string;
  targetCurrency: string;
  targetAmount: string;
  exchangeRate: string;
  provider: string;
  opBuy: string;
  opSell: string;
  opAdd: string;
  opSpend: string;
  avgRate: string;
  monthsUnit: string;
  details: string;
  movementsCount: string;
  paymentsCount: string;
  accrualsCount: string;
  interestPart: string;
  principalPart: string;
  borrowLabel: string;
  repayLabel: string;
  pendingLabel: string;
  topUpLabel: string;
  withdrawLabel: string;
  accrualsLabel: string;
  noRecords: string;
  noData: string;
}

export interface HtmlExportOptions {
  accountName: string;
  currency: string;
  records: FinanceRecord[];
  debts?: DebtRecord[] | undefined;
  credits?: CreditRecord[] | undefined;
  deposits?: DepositRecord[] | undefined;
  exchanges?: CurrencyExchange[] | undefined;
  sections?: HtmlExportSection[] | undefined;
  dateFrom?: string | undefined;
  dateTo?: string | undefined;
  pageSize: number;
  exportAttachments: boolean;
  translations: HtmlExportTranslations;
  locale?: Locale | undefined;
  theme?: HtmlExportTheme | undefined;
  exportedAt?: string | undefined;
}

export function buildHtmlExportTranslations(tr: Translations): HtmlExportTranslations {
  return {
    title: tr.htmlExportTitle,
    page: tr.htmlExportPage,
    of: tr.htmlExportOf,
    prev: tr.htmlExportPrev,
    next: tr.htmlExportNext,
    totalRecords: tr.htmlExportTotalRecords,
    totalIncome: tr.incomeStat,
    totalExpense: tr.expenseStat,
    balance: tr.balance,
    date: tr.date,
    type: tr.type,
    amount: tr.importFieldAmount,
    category: tr.category,
    tag: tr.tag,
    payer: tr.payer,
    note: tr.note,
    attachment: tr.attachment,
    incomeLabel: tr.income,
    expenseLabel: tr.expense,
    exportedAt: tr.htmlExportExportedAt,
    periodAll: tr.htmlExportPeriodAll,
    sectionOverview: tr.htmlExportSectionOverview,
    sectionRecords: tr.htmlExportSectionRecords,
    sectionDebts: tr.htmlExportSectionDebts,
    sectionCredits: tr.htmlExportSectionCredits,
    sectionDeposits: tr.htmlExportSectionDeposits,
    sectionCurrency: tr.htmlExportSectionCurrency,
    linkedTo: tr.htmlExportLinkedTo,
    brokenLinkLabel: tr.htmlExportBrokenLinkLabel,
    netBalance: tr.overviewNetBalance,
    assets: tr.overviewAssets,
    liabilities: tr.overviewLiabilities,
    creditBurden: tr.overviewCreditBurden,
    byMonth: tr.overviewPeriodMonth,
    byCategory: tr.overviewCategoryBreakdown,
    month: tr.overviewPeriodMonth,
    total: tr.summaryAmount,
    person: tr.person,
    direction: tr.direction,
    lent: tr.lent,
    borrowed: tr.borrowed,
    remaining: tr.remaining,
    dueDate: tr.dueDate,
    status: tr.status,
    active: tr.activeCards,
    paid: tr.paid,
    closed: tr.depositClosed,
    name: tr.name,
    bank: tr.bankName,
    interestRate: tr.interestRate,
    termMonths: tr.termLabel,
    monthlyPayment: tr.monthlyPayment,
    totalCredits: tr.htmlExportSectionCredits,
    activeCredits: tr.activeCards,
    totalRemainingDebt: tr.creditTotalRemaining,
    totalMonthlyPayment: tr.monthlyPayment,
    totalDeposits: tr.htmlExportSectionDeposits,
    activeDeposits: tr.activeCards,
    totalDepositsAmount: tr.depositTotalBalance,
    totalDebts: tr.htmlExportSectionDebts,
    totalLent: tr.lent,
    totalBorrowed: tr.borrowed,
    targetCurrency: tr.currency,
    targetAmount: tr.targetAmount,
    exchangeRate: tr.rate,
    provider: tr.provider,
    opBuy: tr.buy,
    opSell: tr.sell,
    opAdd: tr.add,
    opSpend: tr.spend,
    avgRate: tr.rate,
    monthsUnit: tr.htmlExportMonthsUnit,
    details: tr.htmlExportDetails,
    movementsCount: tr.htmlExportMovementsCount,
    paymentsCount: tr.htmlExportPaymentsCount,
    accrualsCount: tr.htmlExportAccrualsCount,
    interestPart: tr.htmlExportInterestPart,
    principalPart: tr.htmlExportPrincipalPart,
    borrowLabel: tr.borrowMore,
    repayLabel: tr.repay,
    pendingLabel: tr.pendingStatus,
    topUpLabel: tr.topUp,
    withdrawLabel: tr.withdraw,
    accrualsLabel: tr.accruals,
    noRecords: tr.noRecords,
    noData: tr.noData,
  };
}

export interface HtmlExportFile {
  relativePath: string;
  content: string;
}

export interface HtmlExportAttachment {
  vaultPath: string;
  relativePath: string;
}

export interface HtmlExportResult {
  files: HtmlExportFile[];
  attachmentPaths: HtmlExportAttachment[];
  /** Number of records actually written to the export (after period filtering). */
  exportedRecordCount: number;
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getSectionFilename(section: HtmlExportSection, firstSection: HtmlExportSection): string {
  if (section === firstSection) {
    return HTML_EXPORT_INDEX_FILE;
  }
  return `${section}${HTML_EXPORT_PAGE_EXT}`;
}

function getRecordsPageFilename(pageNumber: number, isRecordsFirst: boolean): string {
  if (pageNumber <= FIRST_PAGE_NUMBER) {
    return isRecordsFirst ? HTML_EXPORT_INDEX_FILE : `${HtmlExportSection.RECORDS}${HTML_EXPORT_PAGE_EXT}`;
  }
  const prefix = isRecordsFirst ? HTML_EXPORT_PAGE_PREFIX : HTML_EXPORT_RECORDS_PAGE_PREFIX;
  return `${prefix}${pageNumber}${HTML_EXPORT_PAGE_EXT}`;
}

function normalizeDateTimeBound(raw: string | undefined, defaultTime: string): string {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) return '';
  if (trimmed.includes(STRING_SEPARATOR.DATETIME)) {
    return trimmed.slice(0, DATE_FORMAT_LENGTH.DATETIME_MIN);
  }
  return `${trimmed.slice(0, DATE_FORMAT_LENGTH.ISO_DATE)}${STRING_SEPARATOR.DATETIME}${defaultTime}`;
}

export function filterByDateTimeRange<T extends { date: string; time?: string }>(
  items: T[],
  dateFrom?: string,
  dateTo?: string,
): T[] {
  const fromBound = normalizeDateTimeBound(dateFrom, DEFAULT_TIME_START);
  const toBound = normalizeDateTimeBound(dateTo, DEFAULT_TIME_END);
  if (!fromBound && !toBound) return items;

  return items.filter((item) => {
    const trimmedTime = item.time?.trim();
    const itemTime = trimmedTime && trimmedTime.length > 0 ? trimmedTime : DEFAULT_TIME_START;
    const itemKey = `${item.date}${STRING_SEPARATOR.DATETIME}${itemTime}`.slice(0, DATE_FORMAT_LENGTH.DATETIME_MIN);
    if (fromBound && itemKey < fromBound) return false;
    if (toBound && itemKey > toBound) return false;
    return true;
  });
}

export function filterByDateOnlyRange<T extends { startDate: string }>(
  items: T[],
  dateFrom?: string,
  dateTo?: string,
): T[] {
  const fromDate = dateFrom?.trim().slice(0, DATE_FORMAT_LENGTH.ISO_DATE) ?? '';
  const toDate = dateTo?.trim().slice(0, DATE_FORMAT_LENGTH.ISO_DATE) ?? '';
  if (!fromDate && !toDate) return items;

  return items.filter((item) => {
    if (fromDate && item.startDate < fromDate) return false;
    if (toDate && item.startDate > toDate) return false;
    return true;
  });
}

export interface LinkedEntityTarget {
  section: HtmlExportSection;
  label: string;
  anchorId: string;
}

export interface BrokenLinksAnalysis {
  brokenCount: number;
  danglingCount: number;
  missingSections: HtmlExportSection[];
}

function buildAllEntityTargets(params: {
  debts: DebtRecord[];
  credits: CreditRecord[];
  deposits: DepositRecord[];
  exchanges: CurrencyExchange[];
}): Map<string, LinkedEntityTarget> {
  const targets = new Map<string, LinkedEntityTarget>();
  for (const d of params.debts) {
    targets.set(d.id, { section: HtmlExportSection.DEBTS, label: d.person, anchorId: `debt-${d.id}` });
  }
  for (const c of params.credits) {
    targets.set(c.id, { section: HtmlExportSection.CREDITS, label: c.name, anchorId: `credit-${c.id}` });
  }
  for (const dep of params.deposits) {
    targets.set(dep.id, { section: HtmlExportSection.DEPOSITS, label: dep.name, anchorId: `deposit-${dep.id}` });
  }
  for (const ex of params.exchanges) {
    targets.set(ex.id, { section: HtmlExportSection.CURRENCY, label: ex.targetCurrency, anchorId: `exchange-${ex.id}` });
  }
  return targets;
}

export function analyzeBrokenLinks(params: {
  records: FinanceRecord[];
  debts: DebtRecord[];
  credits: CreditRecord[];
  deposits: DepositRecord[];
  exchanges: CurrencyExchange[];
  selectedSections: Set<HtmlExportSection>;
  dateFrom?: string;
  dateTo?: string;
}): BrokenLinksAnalysis {
  const { selectedSections, dateFrom, dateTo } = params;
  if (!selectedSections.has(HtmlExportSection.RECORDS)) {
    return { brokenCount: 0, danglingCount: 0, missingSections: [] };
  }

  const allTargets = buildAllEntityTargets(params);
  const filteredRecords = filterByDateTimeRange(params.records, dateFrom, dateTo);
  const exportedIds = new Set<string>();

  if (selectedSections.has(HtmlExportSection.DEBTS)) {
    for (const d of filterByDateTimeRange(params.debts, dateFrom, dateTo)) exportedIds.add(d.id);
  }
  if (selectedSections.has(HtmlExportSection.CREDITS)) {
    for (const c of filterByDateOnlyRange(params.credits, dateFrom, dateTo)) exportedIds.add(c.id);
  }
  if (selectedSections.has(HtmlExportSection.DEPOSITS)) {
    for (const dep of filterByDateOnlyRange(params.deposits, dateFrom, dateTo)) exportedIds.add(dep.id);
  }
  if (selectedSections.has(HtmlExportSection.CURRENCY)) {
    for (const ex of filterByDateTimeRange(params.exchanges, dateFrom, dateTo)) exportedIds.add(ex.id);
  }

  let brokenCount = 0;
  let danglingCount = 0;
  const missingSet = new Set<HtmlExportSection>();
  for (const rec of filteredRecords) {
    if (!rec.linkedId) continue;
    const target = allTargets.get(rec.linkedId);
    if (!target) {
      // The linked entity was deleted: the badge is rendered as broken too,
      // so it must be included in the pre-export warning.
      danglingCount += 1;
      continue;
    }
    if (!exportedIds.has(rec.linkedId)) {
      brokenCount += 1;
      missingSet.add(target.section);
    }
  }

  return {
    brokenCount,
    danglingCount,
    missingSections: HTML_EXPORT_SECTIONS.filter((s) => missingSet.has(s)),
  };
}

function sanitizeFilename(rawName: string): string {
  const trimmed = rawName.trim();
  const sanitized = trimmed.replace(/[^a-zA-Z0-9._\-\u0400-\u04FF]/g, '_');
  return sanitized || 'attachment';
}

function splitNameAndExt(filename: string): { base: string; ext: string } {
  const dotIdx = filename.lastIndexOf('.');
  if (dotIdx <= 0) {
    return { base: filename, ext: '' };
  }
  return {
    base: filename.slice(0, dotIdx),
    ext: filename.slice(dotIdx),
  };
}

function isImagePath(relativePath: string): boolean {
  const { ext } = splitNameAndExt(relativePath.toLowerCase());
  return IMAGE_EXTENSIONS.has(ext);
}

function buildAttachmentMap(
  records: FinanceRecord[],
  exportAttachments: boolean,
): {
  attachmentByVaultPath: Map<string, string>;
  attachmentPaths: HtmlExportAttachment[];
} {
  const attachmentByVaultPath = new Map<string, string>();
  const attachmentPaths: HtmlExportAttachment[] = [];
  if (!exportAttachments) {
    return { attachmentByVaultPath, attachmentPaths };
  }

  const usedNames = new Set<string>();

  for (const rec of records) {
    const vaultPath = rec.attachmentPath?.trim();
    if (!vaultPath || attachmentByVaultPath.has(vaultPath)) {
      continue;
    }

    const rawBaseName = vaultPath.split('/').pop()?.split('\\').pop() ?? vaultPath;
    const cleanName = sanitizeFilename(rawBaseName);
    const { base, ext } = splitNameAndExt(cleanName);

    let candidate = cleanName;
    let counter = 2;
    while (usedNames.has(candidate.toLowerCase())) {
      candidate = `${base}-${counter}${ext}`;
      counter += 1;
    }
    usedNames.add(candidate.toLowerCase());

    const relativePath = `${HTML_EXPORT_ATTACHMENTS_DIR}/${candidate}`;
    attachmentByVaultPath.set(vaultPath, relativePath);
    attachmentPaths.push({ vaultPath, relativePath });
  }

  return { attachmentByVaultPath, attachmentPaths };
}

function sortRecordsNewestFirst(records: FinanceRecord[]): FinanceRecord[] {
  return [...records].sort((a, b) => {
    const dateCmp = b.date.localeCompare(a.date);
    if (dateCmp !== 0) return dateCmp;
    const timeCmp = (b.time || '').localeCompare(a.time || '');
    if (timeCmp !== 0) return timeCmp;
    return b.createdAt - a.createdAt;
  });
}

function computeSummaryTotals(records: FinanceRecord[]): {
  totalIncome: number;
  totalExpense: number;
  balance: number;
} {
  let totalIncome = 0;
  let totalExpense = 0;

  for (const rec of records) {
    if (rec.isInternal) continue;
    if (rec.type === RecordType.INCOME) {
      totalIncome += rec.amount;
    } else if (rec.type === RecordType.EXPENSE) {
      totalExpense += rec.amount;
    }
  }

  return {
    totalIncome,
    totalExpense,
    balance: totalIncome - totalExpense,
  };
}

function buildPaginationItems(currentPage: number, totalPages: number): (number | typeof PAGINATION_ELLIPSIS)[] {
  if (totalPages <= PAGINATION_ELLIPSIS_THRESHOLD) {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1);
  }

  const pages = new Set<number>([FIRST_PAGE_NUMBER, totalPages]);
  for (
    let p = Math.max(FIRST_PAGE_NUMBER, currentPage - PAGINATION_NEIGHBORS);
    p <= Math.min(totalPages, currentPage + PAGINATION_NEIGHBORS);
    p += 1
  ) {
    pages.add(p);
  }

  const sorted = [...pages].sort((a, b) => a - b);
  const items: (number | typeof PAGINATION_ELLIPSIS)[] = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const page = sorted[i]!;
    const prev = sorted[i - 1];
    if (prev !== undefined && page - prev > 1) {
      items.push(PAGINATION_ELLIPSIS);
    }
    items.push(page);
  }
  return items;
}

function renderPaginationHtml(
  currentPage: number,
  totalPages: number,
  tr: HtmlExportTranslations,
  isRecordsFirst: boolean,
): string {
  const pageInfo = `${escapeHtml(tr.page)} ${currentPage} ${escapeHtml(tr.of)} ${totalPages}`;
  if (totalPages <= 1) {
    return `<nav class="pagination" aria-label="${escapeHtml(tr.page)}"><span class="page-info">${pageInfo}</span></nav>`;
  }

  const prevHtml = currentPage > FIRST_PAGE_NUMBER
    ? `<a class="page-btn" href="${getRecordsPageFilename(currentPage - 1, isRecordsFirst)}">&larr; ${escapeHtml(tr.prev)}</a>`
    : `<span class="page-btn disabled">&larr; ${escapeHtml(tr.prev)}</span>`;

  const nextHtml = currentPage < totalPages
    ? `<a class="page-btn" href="${getRecordsPageFilename(currentPage + 1, isRecordsFirst)}">${escapeHtml(tr.next)} &rarr;</a>`
    : `<span class="page-btn disabled">${escapeHtml(tr.next)} &rarr;</span>`;

  const items = buildPaginationItems(currentPage, totalPages);
  const numbersHtml = items
    .map((item) => {
      if (item === PAGINATION_ELLIPSIS) {
        return '<span class="page-ellipsis">&hellip;</span>';
      }
      if (item === currentPage) {
        return `<span class="page-num active" aria-current="page">${item}</span>`;
      }
      return `<a class="page-num" href="${getRecordsPageFilename(item, isRecordsFirst)}">${item}</a>`;
    })
    .join('');

  return [
    `<nav class="pagination" aria-label="${escapeHtml(tr.page)}">`,
    `<div class="pagination-controls">${prevHtml}<div class="page-numbers">${numbersHtml}</div>${nextHtml}</div>`,
    `<span class="page-info">${pageInfo}</span>`,
    '</nav>',
  ].join('');
}

function renderAttachmentCell(
  record: FinanceRecord,
  attachmentByVaultPath: Map<string, string>,
): string {
  const vaultPath = record.attachmentPath?.trim();
  if (!vaultPath) return '<span class="muted">&mdash;</span>';

  const relativePath = attachmentByVaultPath.get(vaultPath);
  if (!relativePath) return '<span class="muted">&mdash;</span>';

  const fileName = relativePath.split('/').pop() ?? relativePath;
  const escapedHref = escapeHtml(relativePath);
  const escapedName = escapeHtml(fileName);

  if (isImagePath(relativePath)) {
    return `<a class="attachment-link" href="${escapedHref}" target="_blank" rel="noopener noreferrer"><img class="attachment-thumb" src="${escapedHref}" alt="${escapedName}" loading="lazy"><span>${escapedName}</span></a>`;
  }

  return `<a class="attachment-link" href="${escapedHref}" target="_blank" rel="noopener noreferrer">&#128206; ${escapedName}</a>`;
}

export interface LinkedResolutionContext {
  allTargets: Map<string, LinkedEntityTarget>;
  exportedIds: Set<string>;
  firstSection: HtmlExportSection;
}

function renderLinkedBadge(
  record: FinanceRecord,
  tr: HtmlExportTranslations,
  linkCtx?: LinkedResolutionContext,
): string {
  if (!record.linkedId || !linkCtx) return '';
  const target = linkCtx.allTargets.get(record.linkedId);
  if (!target) {
    const brokenLabel = tr.brokenLinkLabel;
    return ` <span class="linked-badge broken">&#128279; ${escapeHtml(brokenLabel)}</span>`;
  }
  if (linkCtx.exportedIds.has(record.linkedId)) {
    const href = `${getSectionFilename(target.section, linkCtx.firstSection)}#${escapeHtml(target.anchorId)}`;
    const prefix = tr.linkedTo;
    return ` <a class="linked-badge" href="${href}">&#128279; ${escapeHtml(prefix)}: ${escapeHtml(target.label)}</a>`;
  }
  const brokenLabel = tr.brokenLinkLabel;
  return ` <span class="linked-badge broken" title="${escapeHtml(target.label)}">&#128279; ${escapeHtml(brokenLabel)}</span>`;
}

function renderRecordRow(
  record: FinanceRecord,
  currency: string,
  tr: HtmlExportTranslations,
  attachmentByVaultPath: Map<string, string>,
  showAttachmentColumn: boolean,
  linkCtx?: LinkedResolutionContext,
): string {
  const isIncome = record.type === RecordType.INCOME;
  const typeClass = isIncome ? 'income' : 'expense';
  const typeLabel = isIncome ? tr.incomeLabel : tr.expenseLabel;
  const sign = isIncome ? '+' : '−';
  const formattedAmount = `${sign}${fmt(record.amount, currency)}`;
  const dateDisplay = fmtDate(record.date, record.time);
  const linkedBadge = renderLinkedBadge(record, tr, linkCtx);
  const noteContent = record.note
    ? `${escapeHtml(record.note)}${linkedBadge}`
    : linkedBadge
      ? linkedBadge.trim()
      : '<span class="muted">&mdash;</span>';

  const cells = [
    `<td class="col-date" data-label="${escapeHtml(tr.date)}">${escapeHtml(dateDisplay)}</td>`,
    `<td class="col-type" data-label="${escapeHtml(tr.type)}"><span class="badge ${typeClass}">${escapeHtml(typeLabel)}</span></td>`,
    `<td class="col-amount amount ${typeClass}" data-label="${escapeHtml(tr.amount)}">${escapeHtml(formattedAmount)}</td>`,
    `<td class="col-category" data-label="${escapeHtml(tr.category)}">${record.category ? escapeHtml(record.category) : '<span class="muted">&mdash;</span>'}</td>`,
    `<td class="col-tag" data-label="${escapeHtml(tr.tag)}">${record.tag ? `<span class="tag-pill">${escapeHtml(record.tag)}</span>` : '<span class="muted">&mdash;</span>'}</td>`,
    `<td class="col-payer" data-label="${escapeHtml(tr.payer)}">${record.payer ? escapeHtml(record.payer) : '<span class="muted">&mdash;</span>'}</td>`,
    `<td class="col-note" data-label="${escapeHtml(tr.note)}">${noteContent}</td>`,
  ];

  if (showAttachmentColumn) {
    cells.push(
      `<td class="col-attachment" data-label="${escapeHtml(tr.attachment)}">${renderAttachmentCell(record, attachmentByVaultPath)}</td>`,
    );
  }

  return `<tr class="record-row ${typeClass}">${cells.join('')}</tr>`;
}

function buildStyleCss(): string {
  return `:root {
  --bg: #f4f6f9;
  --surface: #ffffff;
  --surface-alt: #f8fafc;
  --text: #17212b;
  --muted: #6b7b8c;
  --border: #e3e8ee;
  --accent: #3390ec;
  --accent-soft: rgba(51, 144, 236, 0.12);
  --income: #1f9d55;
  --income-soft: rgba(31, 157, 85, 0.12);
  --expense: #d94343;
  --expense-soft: rgba(217, 67, 67, 0.12);
  --shadow: 0 2px 10px rgba(15, 23, 42, 0.06);
  --radius: 12px;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    --bg: #0e1621;
    --surface: #17212b;
    --surface-alt: #1f2c3a;
    --text: #f5f7fa;
    --muted: #8b9bb0;
    --border: #263445;
    --accent: #5eb5f7;
    --accent-soft: rgba(94, 181, 247, 0.16);
    --income: #4ad295;
    --income-soft: rgba(74, 210, 149, 0.16);
    --expense: #ff6b6b;
    --expense-soft: rgba(255, 107, 107, 0.16);
    --shadow: 0 2px 12px rgba(0, 0, 0, 0.35);
  }
}

:root[data-theme="dark"] {
  --bg: #0e1621;
  --surface: #17212b;
  --surface-alt: #1f2c3a;
  --text: #f5f7fa;
  --muted: #8b9bb0;
  --border: #263445;
  --accent: #5eb5f7;
  --accent-soft: rgba(94, 181, 247, 0.16);
  --income: #4ad295;
  --income-soft: rgba(74, 210, 149, 0.16);
  --expense: #ff6b6b;
  --expense-soft: rgba(255, 107, 107, 0.16);
  --shadow: 0 2px 12px rgba(0, 0, 0, 0.35);
}

[hidden] {
  display: none !important;
}

* { box-sizing: border-box; }

body {
  margin: 0;
  padding: 28px 24px 56px;
  background: var(--bg);
  color: var(--text);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, Helvetica, Arial, sans-serif;
  line-height: 1.5;
}

.container {
  max-width: 1360px;
  margin: 0 auto;
}

.tg-header {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 22px 24px;
  box-shadow: var(--shadow);
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  margin-bottom: 20px;
}

.tg-title-wrap {
  display: flex;
  align-items: center;
  gap: 12px;
}

.tg-avatar {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: var(--accent);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  font-size: 1.15rem;
  flex-shrink: 0;
}

.tg-title {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 700;
}

.tg-subtitle {
  margin: 2px 0 0;
  font-size: 0.85rem;
  color: var(--muted);
}

.tg-meta {
  font-size: 0.82rem;
  color: var(--muted);
  text-align: right;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
  margin-bottom: 20px;
}

.summary-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 18px 20px;
  box-shadow: var(--shadow);
}

.summary-label {
  font-size: 0.78rem;
  color: var(--muted);
  margin-bottom: 4px;
}

.summary-value {
  font-size: 1.15rem;
  font-weight: 700;
}

.summary-value.income { color: var(--income); }
.summary-value.expense { color: var(--expense); }

.pagination {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin: 14px 0;
}

.pagination-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.page-numbers {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}

.page-btn,
.page-num {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 36px;
  min-width: 36px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  text-decoration: none;
  font-size: 0.85rem;
  font-weight: 600;
}

.page-btn:hover:not(.disabled),
.page-num:hover:not(.active) {
  border-color: var(--accent);
  color: var(--accent);
}

.page-num.active {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}

.page-btn.disabled {
  opacity: 0.45;
  cursor: default;
}

.page-ellipsis {
  padding: 0 4px;
  color: var(--muted);
}

.page-info {
  font-size: 0.85rem;
  color: var(--muted);
}

.table-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  overflow: hidden;
}

.table-scroll {
  width: 100%;
  overflow-x: auto;
}

table {
  width: 100%;
  border-collapse: collapse;
}

thead th {
  background: var(--surface-alt);
  color: var(--muted);
  font-size: 0.78rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  text-align: left;
  padding: 14px 16px;
  border-bottom: 1px solid var(--border);
  white-space: nowrap;
}

tbody td {
  padding: 14px 16px;
  border-bottom: 1px solid var(--border);
  font-size: 0.92rem;
  vertical-align: middle;
}

tbody tr:last-child td {
  border-bottom: none;
}

tbody tr:hover {
  background: var(--surface-alt);
}

.col-amount,
thead th.col-amount {
  text-align: right;
  white-space: nowrap;
}

.amount {
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.amount.income { color: var(--income); }
.amount.expense { color: var(--expense); }

.badge {
  display: inline-block;
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 0.76rem;
  font-weight: 600;
  white-space: nowrap;
}

.badge.income {
  background: var(--income-soft);
  color: var(--income);
}

.badge.expense {
  background: var(--expense-soft);
  color: var(--expense);
}

.tag-pill {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 0.78rem;
  font-weight: 600;
}

.muted {
  color: var(--muted);
}

.attachment-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--accent);
  text-decoration: none;
  font-size: 0.82rem;
  word-break: break-word;
}

.attachment-link:hover {
  text-decoration: underline;
}

.attachment-thumb {
  width: 34px;
  height: 34px;
  object-fit: cover;
  border-radius: 6px;
  border: 1px solid var(--border);
  flex-shrink: 0;
}

.empty-state {
  padding: 36px 16px;
  text-align: center;
  color: var(--muted);
}

.tabs-nav {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 20px;
}

.tab-link {
  display: inline-flex;
  align-items: center;
  min-height: 40px;
  padding: 0 16px;
  border-radius: 999px;
  background: var(--surface);
  border: 1px solid var(--border);
  color: var(--text);
  text-decoration: none;
  font-size: 0.9rem;
  font-weight: 600;
  transition: background-color 0.15s, border-color 0.15s;
}

.tab-link:hover {
  background: var(--surface-alt);
  border-color: var(--accent);
}

.tab-link.active {
  background: var(--accent);
  border-color: var(--accent);
  color: #ffffff;
}

.period-badge {
  display: inline-block;
  margin-top: 4px;
  padding: 2px 8px;
  border-radius: 6px;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 0.8rem;
  font-weight: 600;
}

.linked-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: 6px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 0.78rem;
  font-weight: 500;
  text-decoration: none;
}

.linked-badge:hover {
  text-decoration: underline;
}

.linked-badge.broken {
  background: var(--surface-alt);
  color: var(--muted);
  border: 1px dashed var(--border);
}

.section-title {
  margin: 22px 0 10px;
  font-size: 1.05rem;
  font-weight: 700;
}

.overview-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  margin-top: 14px;
}

.overview-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  padding: 14px 16px;
  overflow-x: auto;
}

.overview-card h2 {
  margin: 0 0 10px;
  font-size: 0.98rem;
}

.badge.active,
.badge.lent,
.badge.buy,
.badge.add {
  background: var(--income-soft);
  color: var(--income);
}

.badge.closed,
.badge.paid {
  background: var(--surface-alt);
  color: var(--muted);
}

.badge.borrowed,
.badge.sell,
.badge.spend {
  background: var(--expense-soft);
  color: var(--expense);
}

.entity-details-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface-alt);
  color: var(--accent);
  font-family: inherit;
  font-size: 0.84rem;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: border-color 0.15s, background-color 0.15s;
}

.entity-details-toggle:hover {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.entity-details-toggle::before {
  content: '▸';
  font-size: 0.8em;
}

.entity-details-toggle[aria-expanded="true"] {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.entity-details-toggle[aria-expanded="true"]::before {
  content: '▾';
}

tr.entity-details-row:hover {
  background: transparent;
}

tr.entity-details-row > td {
  padding: 0;
  background: var(--surface-alt);
  border-bottom: 1px solid var(--border);
}

.entity-details-panel {
  padding: 12px 16px;
}

.entity-details-table {
  width: 100%;
  border-collapse: collapse;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 8px;
  overflow: hidden;
}

.entity-details-table thead th {
  padding: 9px 12px;
  font-size: 0.72rem;
  background: var(--bg);
  border-bottom: 1px solid var(--border);
}

.entity-details-table tbody td {
  padding: 8px 12px;
  font-size: 0.84rem;
  border-bottom: 1px solid var(--border);
}

.entity-details-table tbody tr:last-child td {
  border-bottom: none;
}

@media (max-width: 820px) {
  .summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .overview-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  body {
    padding: 12px 10px 28px;
  }

  .tg-header {
    padding: 14px;
  }

  .tg-meta {
    width: 100%;
    text-align: left;
  }

  .summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }

  .page-btn,
  .page-num {
    min-height: 44px;
    min-width: 44px;
  }

  .table-card {
    background: transparent;
    border: none;
    box-shadow: none;
  }

  table,
  thead,
  tbody,
  tr,
  td {
    display: block;
    width: 100%;
  }

  thead {
    display: none;
  }

  tbody tr.record-row {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 12px 14px;
    margin-bottom: 10px;
    box-shadow: var(--shadow);
  }

  tbody td {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding: 6px 0;
    border-bottom: 1px solid var(--border);
    text-align: right;
  }

  tbody td:last-child {
    border-bottom: none;
  }

  tbody td::before {
    content: attr(data-label);
    font-size: 0.78rem;
    color: var(--muted);
    font-weight: 600;
    text-align: left;
    flex-shrink: 0;
  }

  .col-amount {
    text-align: right;
  }

  tbody td.col-details {
    justify-content: space-between;
    align-items: center;
  }

  .entity-details-toggle {
    min-height: 44px;
  }

  tr.entity-details-row {
    background: transparent;
    margin-bottom: 12px;
  }

  tr.entity-details-row > td {
    display: block;
    width: 100%;
    padding: 0;
    border-bottom: none;
    background: transparent;
    text-align: left;
  }

  tr.entity-details-row > td::before {
    display: none;
  }

  .entity-details-panel {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    box-shadow: var(--shadow);
    padding: 12px;
  }

  .entity-details-table {
    border: none;
    background: transparent;
  }

  .entity-details-table tbody tr {
    background: var(--surface-alt);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 8px 12px;
    margin-bottom: 8px;
  }

  .entity-details-table tbody tr:last-child {
    margin-bottom: 0;
  }

  .entity-details-table tbody td {
    padding: 5px 0;
    font-size: 0.82rem;
  }
}
`;
}

function getSectionLabel(section: HtmlExportSection, tr: HtmlExportTranslations): string {
  switch (section) {
    case HtmlExportSection.OVERVIEW:
      return tr.sectionOverview;
    case HtmlExportSection.RECORDS:
      return tr.sectionRecords;
    case HtmlExportSection.DEBTS:
      return tr.sectionDebts;
    case HtmlExportSection.CREDITS:
      return tr.sectionCredits;
    case HtmlExportSection.DEPOSITS:
      return tr.sectionDeposits;
    case HtmlExportSection.CURRENCY:
      return tr.sectionCurrency;
  }
}

function renderTabsNav(
  orderedSections: HtmlExportSection[],
  activeSection: HtmlExportSection,
  firstSection: HtmlExportSection,
  tr: HtmlExportTranslations,
): string {
  if (orderedSections.length <= 1) return '';
  const links = orderedSections
    .map((sec) => {
      const href = getSectionFilename(sec, firstSection);
      const activeCls = sec === activeSection ? ' active' : '';
      return `<a class="tab-link${activeCls}" href="${href}">${escapeHtml(getSectionLabel(sec, tr))}</a>`;
    })
    .join('');
  return `<nav class="tabs-nav" aria-label="${escapeHtml(tr.title)}">${links}</nav>`;
}

function formatPeriodDisplay(dateFrom?: string, dateTo?: string): string {
  const from = dateFrom?.trim() ? dateFrom.trim().replace('T', ' ') : '';
  const to = dateTo?.trim() ? dateTo.trim().replace('T', ' ') : '';
  if (!from && !to) return '';
  if (from && to) return `${from} — ${to}`;
  if (from) return `${from} — …`;
  return `… — ${to}`;
}

function wrapDocumentHtml(params: {
  accountName: string;
  currency: string;
  exportedAt: string;
  locale: Locale;
  theme: HtmlExportTheme;
  tr: HtmlExportTranslations;
  orderedSections: HtmlExportSection[];
  activeSection: HtmlExportSection;
  firstSection: HtmlExportSection;
  dateFrom?: string | undefined;
  dateTo?: string | undefined;
  bodyHtml: string;
}): string {
  const {
    accountName,
    currency,
    exportedAt,
    locale,
    theme,
    tr,
    orderedSections,
    activeSection,
    firstSection,
    dateFrom,
    dateTo,
    bodyHtml,
  } = params;

  const avatarChar = escapeHtml((accountName.trim().charAt(0) || 'F').toUpperCase());
  const periodStr = formatPeriodDisplay(dateFrom, dateTo);
  const periodBadge = periodStr ? `<div class="period-badge">${escapeHtml(periodStr)}</div>` : '';
  const navHtml = renderTabsNav(orderedSections, activeSection, firstSection, tr);
  const sectionTitle = orderedSections.length > 1 ? ` · ${getSectionLabel(activeSection, tr)}` : '';
  const themeAttr = theme === HtmlExportTheme.LIGHT || theme === HtmlExportTheme.DARK
    ? ` data-theme="${escapeHtml(theme)}"`
    : '';

  return `<!DOCTYPE html>
<html lang="${escapeHtml(locale)}"${themeAttr}>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(accountName)} — ${escapeHtml(tr.title)}${escapeHtml(sectionTitle)}</title>
  <link rel="stylesheet" href="${HTML_EXPORT_STYLE_FILE}">
</head>
<body>
  <main class="container">
    <header class="tg-header">
      <div class="tg-title-wrap">
        <div class="tg-avatar" aria-hidden="true">${avatarChar}</div>
        <div>
          <h1 class="tg-title">${escapeHtml(accountName)}</h1>
          <p class="tg-subtitle">${escapeHtml(tr.title)} &middot; ${escapeHtml(currency)}</p>
          ${periodBadge}
        </div>
      </div>
      <div class="tg-meta">${escapeHtml(tr.exportedAt)}: ${escapeHtml(exportedAt)}</div>
    </header>
    ${navHtml}
    ${bodyHtml}
  </main>
  <script data-role="ui">
    (function () {
      document.addEventListener('click', function (e) {
        var toggle = e.target && e.target.closest ? e.target.closest('.entity-details-toggle') : null;
        if (!toggle) return;
        var targetId = toggle.getAttribute('aria-controls');
        var row = targetId ? document.getElementById(targetId) : null;
        if (!row) return;
        var expanded = toggle.getAttribute('aria-expanded') === 'true';
        toggle.setAttribute('aria-expanded', String(!expanded));
        row.hidden = expanded;
      });
    })();
  </script>
</body>
</html>
`;
}

function buildRecordsBodyHtml(params: {
  currency: string;
  totalRecords: number;
  totalIncome: number;
  totalExpense: number;
  balance: number;
  pageRecords: FinanceRecord[];
  currentPage: number;
  totalPages: number;
  isRecordsFirst: boolean;
  tr: HtmlExportTranslations;
  attachmentByVaultPath: Map<string, string>;
  showAttachmentColumn: boolean;
  linkCtx: LinkedResolutionContext;
}): string {
  const {
    currency,
    totalRecords,
    totalIncome,
    totalExpense,
    balance,
    pageRecords,
    currentPage,
    totalPages,
    isRecordsFirst,
    tr,
    attachmentByVaultPath,
    showAttachmentColumn,
    linkCtx,
  } = params;

  const paginationHtml = renderPaginationHtml(currentPage, totalPages, tr, isRecordsFirst);
  const balanceClass = balance >= 0 ? 'income' : 'expense';
  const balanceSign = balance >= 0 ? '+' : '';

  const tableHeaders = [
    `<th class="col-date">${escapeHtml(tr.date)}</th>`,
    `<th class="col-type">${escapeHtml(tr.type)}</th>`,
    `<th class="col-amount">${escapeHtml(tr.amount)}</th>`,
    `<th class="col-category">${escapeHtml(tr.category)}</th>`,
    `<th class="col-tag">${escapeHtml(tr.tag)}</th>`,
    `<th class="col-payer">${escapeHtml(tr.payer)}</th>`,
    `<th class="col-note">${escapeHtml(tr.note)}</th>`,
  ];
  if (showAttachmentColumn) {
    tableHeaders.push(`<th class="col-attachment">${escapeHtml(tr.attachment)}</th>`);
  }

  const rowsHtml = pageRecords.length > 0
    ? pageRecords
        .map((rec) =>
          renderRecordRow(rec, currency, tr, attachmentByVaultPath, showAttachmentColumn, linkCtx),
        )
        .join('\n')
    : `<tr><td colspan="${tableHeaders.length}" class="empty-state">${escapeHtml(tr.noRecords)}</td></tr>`;

  return `
    <section class="summary-grid" aria-label="${escapeHtml(tr.title)}">
      <div class="summary-card">
        <div class="summary-label">${escapeHtml(tr.totalRecords)}</div>
        <div class="summary-value">${totalRecords}</div>
      </div>
      <div class="summary-card">
        <div class="summary-label">${escapeHtml(tr.totalIncome)}</div>
        <div class="summary-value income">${escapeHtml(fmt(totalIncome, currency))}</div>
      </div>
      <div class="summary-card">
        <div class="summary-label">${escapeHtml(tr.totalExpense)}</div>
        <div class="summary-value expense">${escapeHtml(fmt(totalExpense, currency))}</div>
      </div>
      <div class="summary-card">
        <div class="summary-label">${escapeHtml(tr.balance)}</div>
        <div class="summary-value ${balanceClass}">${escapeHtml(balanceSign + fmt(balance, currency))}</div>
      </div>
    </section>

    ${paginationHtml}

    <section class="table-card">
      <div class="table-scroll">
        <table>
          <thead>
            <tr>${tableHeaders.join('')}</tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>
    </section>

    ${paginationHtml}`;
}

function buildOverviewBodyHtml(params: {
  currency: string;
  records: FinanceRecord[];
  debts: DebtRecord[];
  credits: CreditRecord[];
  deposits: DepositRecord[];
  exchanges: CurrencyExchange[];
  exportedAt: string;
  tr: HtmlExportTranslations;
}): string {
  const { currency, records, debts, credits, deposits, exchanges, exportedAt, tr } = params;
  const { totalIncome, totalExpense } = computeSummaryTotals(records);
  const netBalance = calcNetBalance(records);
  const assets = calcAssets(deposits, exchanges, debts);
  const liabilities = calcLiabilities(credits, debts);
  const asOfDate = exportedAt.slice(0, DATE_FORMAT_LENGTH.ISO_DATE);
  const burden = calcCreditBurden(credits, records, asOfDate);

  const monthGroups = groupRecordsByMonth(records);
  const categoryBreakdown = calcGroupBreakdown(records, 'category');
  const debtsBreakdown = calcDebtsBreakdown(debts);

  const netClass = netBalance >= 0 ? 'income' : 'expense';
  const netSign = netBalance >= 0 ? '+' : '';

  const monthRows = monthGroups.length > 0
    ? monthGroups.map((m) => {
        const diff = m.income - m.expense;
        const diffCls = diff >= 0 ? 'income' : 'expense';
        const diffSign = diff >= 0 ? '+' : '';
        return `<tr class="record-row">
          <td data-label="${escapeHtml(tr.month)}">${escapeHtml(m.label)}</td>
          <td class="amount income" data-label="${escapeHtml(tr.totalIncome)}">+${escapeHtml(fmt(m.income, currency))}</td>
          <td class="amount expense" data-label="${escapeHtml(tr.totalExpense)}">−${escapeHtml(fmt(m.expense, currency))}</td>
          <td class="amount ${diffCls}" data-label="${escapeHtml(tr.balance)}">${escapeHtml(diffSign + fmt(diff, currency))}</td>
        </tr>`;
      }).join('\n')
    : `<tr><td colspan="4" class="empty-state">${escapeHtml(tr.noData)}</td></tr>`;

  const catRows = categoryBreakdown.length > 0
    ? categoryBreakdown.map((c) => {
        const totalCls = c.net >= 0 ? 'income' : 'expense';
        const totalSign = c.net >= 0 ? '+' : '';
        return `<tr class="record-row">
          <td data-label="${escapeHtml(tr.category)}">${escapeHtml(c.key)}</td>
          <td class="amount income" data-label="${escapeHtml(tr.totalIncome)}">+${escapeHtml(fmt(c.income, currency))}</td>
          <td class="amount expense" data-label="${escapeHtml(tr.totalExpense)}">−${escapeHtml(fmt(c.expense, currency))}</td>
          <td class="amount ${totalCls}" data-label="${escapeHtml(tr.total)}">${escapeHtml(totalSign + fmt(c.net, currency))}</td>
        </tr>`;
      }).join('\n')
    : `<tr><td colspan="4" class="empty-state">${escapeHtml(tr.noData)}</td></tr>`;

  const debtsSection = debtsBreakdown.length > 0
    ? `<div class="overview-card">
        <h2>${escapeHtml(tr.sectionDebts)}</h2>
        <table>
          <thead><tr><th>${escapeHtml(tr.person)}</th><th>${escapeHtml(tr.lent)}</th><th>${escapeHtml(tr.borrowed)}</th></tr></thead>
          <tbody>
            ${debtsBreakdown.map((d) => `<tr class="record-row">
              <td data-label="${escapeHtml(tr.person)}">${escapeHtml(d.person)}</td>
              <td class="amount income" data-label="${escapeHtml(tr.lent)}">${escapeHtml(fmt(d.lent, currency))}</td>
              <td class="amount expense" data-label="${escapeHtml(tr.borrowed)}">${escapeHtml(fmt(d.borrowed, currency))}</td>
            </tr>`).join('\n')}
          </tbody>
        </table>
      </div>`
    : '';

  const burdenDisplay = burden !== null ? `${burden.toFixed(PERCENT_DECIMALS)}%` : '—';

  return `
    <section class="summary-grid" aria-label="${escapeHtml(tr.sectionOverview)}">
      <div class="summary-card">
        <div class="summary-label">${escapeHtml(tr.netBalance)}</div>
        <div class="summary-value ${netClass}">${escapeHtml(netSign + fmt(netBalance, currency))}</div>
      </div>
      <div class="summary-card">
        <div class="summary-label">${escapeHtml(tr.assets)}</div>
        <div class="summary-value income">${escapeHtml(fmt(assets, currency))}</div>
      </div>
      <div class="summary-card">
        <div class="summary-label">${escapeHtml(tr.liabilities)}</div>
        <div class="summary-value expense">${escapeHtml(fmt(liabilities, currency))}</div>
      </div>
      <div class="summary-card">
        <div class="summary-label">${escapeHtml(tr.creditBurden)}</div>
        <div class="summary-value">${escapeHtml(burdenDisplay)}</div>
      </div>
      <div class="summary-card">
        <div class="summary-label">${escapeHtml(tr.totalIncome)}</div>
        <div class="summary-value income">${escapeHtml(fmt(totalIncome, currency))}</div>
      </div>
      <div class="summary-card">
        <div class="summary-label">${escapeHtml(tr.totalExpense)}</div>
        <div class="summary-value expense">${escapeHtml(fmt(totalExpense, currency))}</div>
      </div>
    </section>

    <section class="overview-grid">
      <div class="overview-card">
        <h2>${escapeHtml(tr.byMonth)}</h2>
        <table>
          <thead>
            <tr>
              <th>${escapeHtml(tr.month)}</th>
              <th>${escapeHtml(tr.totalIncome)}</th>
              <th>${escapeHtml(tr.totalExpense)}</th>
              <th>${escapeHtml(tr.balance)}</th>
            </tr>
          </thead>
          <tbody>${monthRows}</tbody>
        </table>
      </div>
      <div class="overview-card">
        <h2>${escapeHtml(tr.byCategory)}</h2>
        <table>
          <thead>
            <tr>
              <th>${escapeHtml(tr.category)}</th>
              <th>${escapeHtml(tr.totalIncome)}</th>
              <th>${escapeHtml(tr.totalExpense)}</th>
              <th>${escapeHtml(tr.total)}</th>
            </tr>
          </thead>
          <tbody>${catRows}</tbody>
        </table>
      </div>
      ${debtsSection}
    </section>`;
}

const DEBTS_TABLE_COL_COUNT = 9;
const CREDITS_TABLE_COL_COUNT = 11;
const DEPOSITS_TABLE_COL_COUNT = 9;

interface EntityDetailsResult {
  cellHtml: string;
  detailRowHtml: string;
}

function renderEntityDetails(params: {
  rowId: string;
  summaryLabel: string;
  headersHtml: string;
  rowsHtml: string;
  colSpan: number;
}): EntityDetailsResult {
  const { rowId, summaryLabel, headersHtml, rowsHtml, colSpan } = params;
  if (!rowsHtml) {
    return { cellHtml: '<span class="muted">&mdash;</span>', detailRowHtml: '' };
  }
  const detailId = `details-${escapeHtml(rowId)}`;
  return {
    cellHtml: `<button type="button" class="entity-details-toggle" aria-expanded="false" aria-controls="${detailId}">${escapeHtml(summaryLabel)}</button>`,
    detailRowHtml: `<tr id="${detailId}" class="entity-details-row" hidden><td colspan="${colSpan}"><div class="entity-details-panel"><table class="entity-details-table"><thead><tr>${headersHtml}</tr></thead><tbody>${rowsHtml}</tbody></table></div></td></tr>`,
  };
}

function renderDebtDetails(
  debt: DebtRecord,
  currency: string,
  tr: HtmlExportTranslations,
): EntityDetailsResult {
  const movements = debt.movements ?? [];
  if (movements.length === 0) {
    return renderEntityDetails({ rowId: `debt-${debt.id}`, summaryLabel: '', headersHtml: '', rowsHtml: '', colSpan: DEBTS_TABLE_COL_COUNT });
  }
  const summaryLabel = tr.movementsCount.replace('{count}', String(movements.length));
  const interestLabel = tr.interestPart;
  const headersHtml = [
    `<th>${escapeHtml(tr.date)}</th>`,
    `<th>${escapeHtml(tr.type)}</th>`,
    `<th class="col-amount">${escapeHtml(tr.amount)}</th>`,
    `<th class="col-amount">${escapeHtml(interestLabel)}</th>`,
    `<th>${escapeHtml(tr.note)}</th>`,
  ].join('');

  const rowsHtml = [...movements]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((m) => {
      const isBorrow = m.type === DebtMovementType.BORROW;
      const typeLabel = isBorrow ? tr.borrowLabel : tr.repayLabel;
      const cls = isBorrow ? 'borrowed' : 'lent';
      const interestCell = m.interestAmount ? escapeHtml(fmt(m.interestAmount, currency)) : '<span class="muted">&mdash;</span>';
      const noteCell = m.note ? escapeHtml(m.note) : '<span class="muted">&mdash;</span>';
      return `<tr>
        <td class="col-date" data-label="${escapeHtml(tr.date)}">${escapeHtml(fmtDate(m.date, m.time))}</td>
        <td data-label="${escapeHtml(tr.type)}"><span class="badge ${cls}">${escapeHtml(typeLabel)}</span></td>
        <td class="col-amount amount" data-label="${escapeHtml(tr.amount)}">${escapeHtml(fmt(m.amount, currency))}</td>
        <td class="col-amount amount" data-label="${escapeHtml(interestLabel)}">${interestCell}</td>
        <td class="col-note" data-label="${escapeHtml(tr.note)}">${noteCell}</td>
      </tr>`;
    })
    .join('');

  return renderEntityDetails({
    rowId: `debt-${debt.id}`,
    summaryLabel,
    headersHtml,
    rowsHtml,
    colSpan: DEBTS_TABLE_COL_COUNT,
  });
}

function buildDebtsBodyHtml(params: {
  currency: string;
  debts: DebtRecord[];
  tr: HtmlExportTranslations;
}): string {
  const { currency, debts, tr } = params;
  const sorted = [...debts].sort((a, b) => b.date.localeCompare(a.date));
  let totalLent = 0;
  let totalBorrowed = 0;
  for (const d of sorted) {
    if (d.direction === DebtDirection.LENT) totalLent += d.amount;
    else totalBorrowed += d.amount;
  }

  const rowsHtml = sorted.length > 0
    ? sorted.map((d) => {
        const isLent = d.direction === DebtDirection.LENT;
        const dirClass = isLent ? 'lent' : 'borrowed';
        const dirLabel = isLent ? tr.lent : tr.borrowed;
        const open = isDebtOpen(d);
        const statusCls = open ? 'active' : 'paid';
        const statusLabel = open ? tr.active : tr.paid;
        const details = renderDebtDetails(d, currency, tr);
        return `<tr id="debt-${escapeHtml(d.id)}" class="record-row">
          <td class="col-date" data-label="${escapeHtml(tr.date)}">${escapeHtml(fmtDate(d.date, d.time))}</td>
          <td data-label="${escapeHtml(tr.direction)}"><span class="badge ${dirClass}">${escapeHtml(dirLabel)}</span></td>
          <td data-label="${escapeHtml(tr.person)}">${escapeHtml(d.person)}</td>
          <td class="amount" data-label="${escapeHtml(tr.remaining)}">${escapeHtml(fmt(d.amount, currency))}</td>
          <td class="amount" data-label="${escapeHtml(tr.amount)}">${escapeHtml(fmt(d.originalAmount, currency))}</td>
          <td data-label="${escapeHtml(tr.dueDate)}">${d.dueDate ? escapeHtml(d.dueDate) : '<span class="muted">&mdash;</span>'}</td>
          <td data-label="${escapeHtml(tr.status)}"><span class="badge ${statusCls}">${escapeHtml(statusLabel)}</span></td>
          <td class="col-note" data-label="${escapeHtml(tr.note)}">${d.note ? escapeHtml(d.note) : '<span class="muted">&mdash;</span>'}</td>
          <td class="col-details" data-label="${escapeHtml(tr.details)}">${details.cellHtml}</td>
        </tr>${details.detailRowHtml ? `\n${details.detailRowHtml}` : ''}`;
      }).join('\n')
    : `<tr><td colspan="${DEBTS_TABLE_COL_COUNT}" class="empty-state">${escapeHtml(tr.noData)}</td></tr>`;

  return `
    <section class="summary-grid">
      <div class="summary-card">
        <div class="summary-label">${escapeHtml(tr.totalDebts)}</div>
        <div class="summary-value">${sorted.length}</div>
      </div>
      <div class="summary-card">
        <div class="summary-label">${escapeHtml(tr.totalLent)}</div>
        <div class="summary-value income">${escapeHtml(fmt(totalLent, currency))}</div>
      </div>
      <div class="summary-card">
        <div class="summary-label">${escapeHtml(tr.totalBorrowed)}</div>
        <div class="summary-value expense">${escapeHtml(fmt(totalBorrowed, currency))}</div>
      </div>
    </section>
    <section class="table-card">
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>${escapeHtml(tr.date)}</th>
              <th>${escapeHtml(tr.direction)}</th>
              <th>${escapeHtml(tr.person)}</th>
              <th>${escapeHtml(tr.remaining)}</th>
              <th>${escapeHtml(tr.amount)}</th>
              <th>${escapeHtml(tr.dueDate)}</th>
              <th>${escapeHtml(tr.status)}</th>
              <th>${escapeHtml(tr.note)}</th>
              <th>${escapeHtml(tr.details)}</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </section>`;
}

function renderCreditDetails(
  credit: CreditRecord,
  currency: string,
  tr: HtmlExportTranslations,
): EntityDetailsResult {
  const payments = credit.payments ?? [];
  if (payments.length === 0) {
    return renderEntityDetails({ rowId: `credit-${credit.id}`, summaryLabel: '', headersHtml: '', rowsHtml: '', colSpan: CREDITS_TABLE_COL_COUNT });
  }
  const summaryLabel = tr.paymentsCount.replace('{count}', String(payments.length));
  const statusHeader = tr.status;
  const principalHeader = tr.principalPart;
  const interestHeader = tr.interestPart;
  const headersHtml = [
    `<th>${escapeHtml(tr.date)}</th>`,
    `<th>${escapeHtml(statusHeader)}</th>`,
    `<th class="col-amount">${escapeHtml(tr.amount)}</th>`,
    `<th class="col-amount">${escapeHtml(principalHeader)}</th>`,
    `<th class="col-amount">${escapeHtml(interestHeader)}</th>`,
    `<th>${escapeHtml(tr.note)}</th>`,
  ].join('');

  const rowsHtml = [...payments]
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .map((p) => {
      const isPaid = p.status === PaymentStatus.PAID;
      const statusCls = isPaid ? 'active' : 'closed';
      const statusLabel = isPaid ? tr.paid : tr.pendingLabel;
      const principalCell = p.principalPart !== undefined ? escapeHtml(fmt(p.principalPart, currency)) : '<span class="muted">&mdash;</span>';
      const interestCell = p.interestPart !== undefined ? escapeHtml(fmt(p.interestPart, currency)) : '<span class="muted">&mdash;</span>';
      const noteCell = p.note ? escapeHtml(p.note) : '<span class="muted">&mdash;</span>';
      return `<tr>
        <td class="col-date" data-label="${escapeHtml(tr.date)}">${escapeHtml(p.paidDate ?? p.dueDate)}</td>
        <td data-label="${escapeHtml(statusHeader)}"><span class="badge ${statusCls}">${escapeHtml(statusLabel)}</span></td>
        <td class="col-amount amount" data-label="${escapeHtml(tr.amount)}">${escapeHtml(fmt(p.amount, currency))}</td>
        <td class="col-amount amount" data-label="${escapeHtml(principalHeader)}">${principalCell}</td>
        <td class="col-amount amount" data-label="${escapeHtml(interestHeader)}">${interestCell}</td>
        <td class="col-note" data-label="${escapeHtml(tr.note)}">${noteCell}</td>
      </tr>`;
    })
    .join('');

  return renderEntityDetails({
    rowId: `credit-${credit.id}`,
    summaryLabel,
    headersHtml,
    rowsHtml,
    colSpan: CREDITS_TABLE_COL_COUNT,
  });
}

function buildCreditsBodyHtml(params: {
  currency: string;
  credits: CreditRecord[];
  tr: HtmlExportTranslations;
}): string {
  const { currency, credits, tr } = params;
  const sorted = [...credits].sort((a, b) => b.startDate.localeCompare(a.startDate));
  const activeList = sorted.filter((c) => c.status === CreditStatus.ACTIVE);
  const totalRemaining = activeList.reduce((sum, c) => sum + c.currentAmount, 0);
  const totalMonthly = activeList.reduce((sum, c) => sum + c.monthlyPayment, 0);

  const rowsHtml = sorted.length > 0
    ? sorted.map((c) => {
        const isActive = c.status === CreditStatus.ACTIVE;
        const statusCls = isActive ? 'active' : 'paid';
        const statusLabel = isActive ? tr.active : tr.paid;
        const details = renderCreditDetails(c, currency, tr);
        return `<tr id="credit-${escapeHtml(c.id)}" class="record-row">
          <td class="col-date" data-label="${escapeHtml(tr.date)}">${escapeHtml(c.startDate)}</td>
          <td data-label="${escapeHtml(tr.name)}">${escapeHtml(c.name)}</td>
          <td data-label="${escapeHtml(tr.bank)}">${c.bankName ? escapeHtml(c.bankName) : '<span class="muted">&mdash;</span>'}</td>
          <td class="amount" data-label="${escapeHtml(tr.amount)}">${escapeHtml(fmt(c.originalAmount, currency))}</td>
          <td class="amount expense" data-label="${escapeHtml(tr.remaining)}">${escapeHtml(fmt(c.currentAmount, currency))}</td>
          <td data-label="${escapeHtml(tr.interestRate)}">${c.interestRate}%</td>
          <td data-label="${escapeHtml(tr.termMonths)}">${c.termMonths} ${escapeHtml(tr.monthsUnit)}</td>
          <td class="amount" data-label="${escapeHtml(tr.monthlyPayment)}">${escapeHtml(fmt(c.monthlyPayment, currency))}</td>
          <td data-label="${escapeHtml(tr.status)}"><span class="badge ${statusCls}">${escapeHtml(statusLabel)}</span></td>
          <td class="col-note" data-label="${escapeHtml(tr.note)}">${c.note ? escapeHtml(c.note) : '<span class="muted">&mdash;</span>'}</td>
          <td class="col-details" data-label="${escapeHtml(tr.details)}">${details.cellHtml}</td>
        </tr>${details.detailRowHtml ? `\n${details.detailRowHtml}` : ''}`;
      }).join('\n')
    : `<tr><td colspan="${CREDITS_TABLE_COL_COUNT}" class="empty-state">${escapeHtml(tr.noData)}</td></tr>`;

  return `
    <section class="summary-grid">
      <div class="summary-card">
        <div class="summary-label">${escapeHtml(tr.totalCredits)}</div>
        <div class="summary-value">${sorted.length}</div>
      </div>
      <div class="summary-card">
        <div class="summary-label">${escapeHtml(tr.activeCredits)}</div>
        <div class="summary-value">${activeList.length}</div>
      </div>
      <div class="summary-card">
        <div class="summary-label">${escapeHtml(tr.totalRemainingDebt)}</div>
        <div class="summary-value expense">${escapeHtml(fmt(totalRemaining, currency))}</div>
      </div>
      <div class="summary-card">
        <div class="summary-label">${escapeHtml(tr.totalMonthlyPayment)}</div>
        <div class="summary-value">${escapeHtml(fmt(totalMonthly, currency))}</div>
      </div>
    </section>
    <section class="table-card">
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>${escapeHtml(tr.date)}</th>
              <th>${escapeHtml(tr.name)}</th>
              <th>${escapeHtml(tr.bank)}</th>
              <th>${escapeHtml(tr.amount)}</th>
              <th>${escapeHtml(tr.remaining)}</th>
              <th>${escapeHtml(tr.interestRate)}</th>
              <th>${escapeHtml(tr.termMonths)}</th>
              <th>${escapeHtml(tr.monthlyPayment)}</th>
              <th>${escapeHtml(tr.status)}</th>
              <th>${escapeHtml(tr.note)}</th>
              <th>${escapeHtml(tr.details)}</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </section>`;
}

function renderDepositDetails(
  deposit: DepositRecord,
  currency: string,
  tr: HtmlExportTranslations,
): EntityDetailsResult {
  const accruals = deposit.accruals ?? [];
  const topUps = deposit.topUps ?? [];
  const withdrawals = deposit.withdrawals ?? [];
  const totalCount = accruals.length + topUps.length + withdrawals.length;
  if (totalCount === 0) {
    return renderEntityDetails({ rowId: `deposit-${deposit.id}`, summaryLabel: '', headersHtml: '', rowsHtml: '', colSpan: DEPOSITS_TABLE_COL_COUNT });
  }

  const items: { date: string; badgeCls: string; label: string; amount: number; note: string }[] = [];
  for (const a of accruals) {
    const isPaid = a.status === PaymentStatus.PAID;
    items.push({
      date: a.paidDate ?? a.dueDate,
      badgeCls: isPaid ? 'active' : 'closed',
      label: tr.accrualsLabel,
      amount: a.amount,
      note: a.note?.trim() ? a.note : (isPaid ? tr.paid : tr.pendingLabel),
    });
  }
  for (const tu of topUps) {
    items.push({
      date: tu.date,
      badgeCls: 'active',
      label: tr.topUpLabel,
      amount: tu.amount,
      note: tu.note ?? '',
    });
  }
  for (const w of withdrawals) {
    items.push({
      date: w.date,
      badgeCls: 'borrowed',
      label: tr.withdrawLabel,
      amount: w.amount,
      note: w.note ?? '',
    });
  }

  items.sort((a, b) => b.date.localeCompare(a.date));
  const summaryLabel = tr.accrualsCount.replace('{count}', String(totalCount));
  const headersHtml = [
    `<th>${escapeHtml(tr.date)}</th>`,
    `<th>${escapeHtml(tr.type)}</th>`,
    `<th class="col-amount">${escapeHtml(tr.amount)}</th>`,
    `<th>${escapeHtml(tr.note)}</th>`,
  ].join('');
  const rowsHtml = items
    .map((it) => {
      const noteCell = it.note ? escapeHtml(it.note) : '<span class="muted">&mdash;</span>';
      return `<tr>
        <td class="col-date" data-label="${escapeHtml(tr.date)}">${escapeHtml(it.date)}</td>
        <td data-label="${escapeHtml(tr.type)}"><span class="badge ${it.badgeCls}">${escapeHtml(it.label)}</span></td>
        <td class="col-amount amount" data-label="${escapeHtml(tr.amount)}">${escapeHtml(fmt(it.amount, currency))}</td>
        <td class="col-note" data-label="${escapeHtml(tr.note)}">${noteCell}</td>
      </tr>`;
    })
    .join('');

  return renderEntityDetails({
    rowId: `deposit-${deposit.id}`,
    summaryLabel,
    headersHtml,
    rowsHtml,
    colSpan: DEPOSITS_TABLE_COL_COUNT,
  });
}

function buildDepositsBodyHtml(params: {
  currency: string;
  deposits: DepositRecord[];
  tr: HtmlExportTranslations;
}): string {
  const { currency, deposits, tr } = params;
  const sorted = [...deposits].sort((a, b) => b.startDate.localeCompare(a.startDate));
  const activeList = sorted.filter((d) => d.status === DepositStatus.ACTIVE);
  const totalAmount = activeList.reduce((sum, d) => sum + d.amount, 0);

  const rowsHtml = sorted.length > 0
    ? sorted.map((d) => {
        const isActive = d.status === DepositStatus.ACTIVE;
        const statusCls = isActive ? 'active' : 'closed';
        const statusLabel = isActive ? tr.active : tr.closed;
        const details = renderDepositDetails(d, currency, tr);
        return `<tr id="deposit-${escapeHtml(d.id)}" class="record-row">
          <td class="col-date" data-label="${escapeHtml(tr.date)}">${escapeHtml(d.startDate)}</td>
          <td data-label="${escapeHtml(tr.name)}">${escapeHtml(d.name)}</td>
          <td data-label="${escapeHtml(tr.bank)}">${d.bankName ? escapeHtml(d.bankName) : '<span class="muted">&mdash;</span>'}</td>
          <td class="amount income" data-label="${escapeHtml(tr.amount)}">${escapeHtml(fmt(d.amount, currency))}</td>
          <td data-label="${escapeHtml(tr.interestRate)}">${d.interestRate}%</td>
          <td data-label="${escapeHtml(tr.termMonths)}">${d.termMonths} ${escapeHtml(tr.monthsUnit)}</td>
          <td data-label="${escapeHtml(tr.status)}"><span class="badge ${statusCls}">${escapeHtml(statusLabel)}</span></td>
          <td class="col-note" data-label="${escapeHtml(tr.note)}">${d.note ? escapeHtml(d.note) : '<span class="muted">&mdash;</span>'}</td>
          <td class="col-details" data-label="${escapeHtml(tr.details)}">${details.cellHtml}</td>
        </tr>${details.detailRowHtml ? `\n${details.detailRowHtml}` : ''}`;
      }).join('\n')
    : `<tr><td colspan="${DEPOSITS_TABLE_COL_COUNT}" class="empty-state">${escapeHtml(tr.noData)}</td></tr>`;

  return `
    <section class="summary-grid">
      <div class="summary-card">
        <div class="summary-label">${escapeHtml(tr.totalDeposits)}</div>
        <div class="summary-value">${sorted.length}</div>
      </div>
      <div class="summary-card">
        <div class="summary-label">${escapeHtml(tr.activeDeposits)}</div>
        <div class="summary-value">${activeList.length}</div>
      </div>
      <div class="summary-card">
        <div class="summary-label">${escapeHtml(tr.totalDepositsAmount)}</div>
        <div class="summary-value income">${escapeHtml(fmt(totalAmount, currency))}</div>
      </div>
    </section>
    <section class="table-card">
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>${escapeHtml(tr.date)}</th>
              <th>${escapeHtml(tr.name)}</th>
              <th>${escapeHtml(tr.bank)}</th>
              <th>${escapeHtml(tr.amount)}</th>
              <th>${escapeHtml(tr.interestRate)}</th>
              <th>${escapeHtml(tr.termMonths)}</th>
              <th>${escapeHtml(tr.status)}</th>
              <th>${escapeHtml(tr.note)}</th>
              <th>${escapeHtml(tr.details)}</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </section>`;
}

function getCurrencyOpLabel(type: CurrencyOperationType, tr: HtmlExportTranslations): string {
  switch (type) {
    case CurrencyOperationType.BUY: return tr.opBuy;
    case CurrencyOperationType.SELL: return tr.opSell;
    case CurrencyOperationType.ADD: return tr.opAdd;
    case CurrencyOperationType.SPEND: return tr.opSpend;
  }
}

function buildCurrencyBodyHtml(params: {
  currency: string;
  exchanges: CurrencyExchange[];
  allExchanges: CurrencyExchange[];
  tr: HtmlExportTranslations;
}): string {
  const { currency, exchanges, allExchanges, tr } = params;
  const sorted = [...exchanges].sort((a, b) => {
    const dCmp = b.date.localeCompare(a.date);
    return dCmp !== 0 ? dCmp : (b.time || '').localeCompare(a.time || '');
  });
  // Balances are a running total and must not shrink to the selected period.
  const balances = getCurrencyBalances(allExchanges);

  const balanceCards = Array.from(balances.entries())
    .map(([cur, metrics]) => `
      <div class="summary-card">
        <div class="summary-label">${escapeHtml(cur)} (${escapeHtml(tr.avgRate)}: ${metrics.averageBuyRate.toFixed(DECIMAL_PLACES)})</div>
        <div class="summary-value">${escapeHtml(fmtCurrencyAmount(metrics.balance, cur))}</div>
      </div>`)
    .join('');

  const rowsHtml = sorted.length > 0
    ? sorted.map((ex) => {
        const opLabel = getCurrencyOpLabel(ex.type, tr);
        return `<tr id="exchange-${escapeHtml(ex.id)}" class="record-row">
          <td class="col-date" data-label="${escapeHtml(tr.date)}">${escapeHtml(fmtDate(ex.date, ex.time))}</td>
          <td data-label="${escapeHtml(tr.type)}"><span class="badge ${ex.type}">${escapeHtml(opLabel)}</span></td>
          <td data-label="${escapeHtml(tr.targetCurrency)}">${escapeHtml(ex.targetCurrency)}</td>
          <td class="amount" data-label="${escapeHtml(tr.targetAmount)}">${escapeHtml(fmtCurrencyAmount(ex.targetAmount, ex.targetCurrency))}</td>
          <td class="amount" data-label="${escapeHtml(tr.exchangeRate)}">${ex.exchangeRate}</td>
          <td class="amount" data-label="${escapeHtml(tr.amount)}">${escapeHtml(fmt(ex.amountInAccountCurrency, currency))}</td>
          <td data-label="${escapeHtml(tr.provider)}">${ex.provider ? escapeHtml(ex.provider) : '<span class="muted">&mdash;</span>'}</td>
          <td class="col-note" data-label="${escapeHtml(tr.note)}">${ex.note ? escapeHtml(ex.note) : '<span class="muted">&mdash;</span>'}</td>
        </tr>`;
      }).join('\n')
    : `<tr><td colspan="8" class="empty-state">${escapeHtml(tr.noData)}</td></tr>`;

  return `
    ${balanceCards ? `<section class="summary-grid">${balanceCards}</section>` : ''}
    <section class="table-card">
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>${escapeHtml(tr.date)}</th>
              <th>${escapeHtml(tr.type)}</th>
              <th>${escapeHtml(tr.targetCurrency)}</th>
              <th>${escapeHtml(tr.targetAmount)}</th>
              <th>${escapeHtml(tr.exchangeRate)}</th>
              <th>${escapeHtml(tr.amount)}</th>
              <th>${escapeHtml(tr.provider)}</th>
              <th>${escapeHtml(tr.note)}</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </section>`;
}

export function generateHtmlExportFiles(options: HtmlExportOptions): HtmlExportResult {
  const {
    accountName,
    currency,
    records,
    debts = [],
    credits = [],
    deposits = [],
    exchanges = [],
    sections,
    dateFrom,
    dateTo,
    pageSize,
    exportAttachments,
    translations,
    locale = DEFAULT_HTML_EXPORT_LOCALE,
    theme = HtmlExportTheme.AUTO,
    exportedAt,
  } = options;

  const selectedSet = new Set<HtmlExportSection>(
    sections && sections.length > 0 ? sections : [HtmlExportSection.RECORDS],
  );
  const orderedSections = HTML_EXPORT_SECTIONS.filter((s) => selectedSet.has(s));
  const firstSection = orderedSections[0] ?? HtmlExportSection.RECORDS;
  const isRecordsFirst = firstSection === HtmlExportSection.RECORDS;

  const filteredRecords = filterByDateTimeRange(records, dateFrom, dateTo);
  const filteredDebts = filterByDateTimeRange(debts, dateFrom, dateTo);
  const filteredCredits = filterByDateOnlyRange(credits, dateFrom, dateTo);
  const filteredDeposits = filterByDateOnlyRange(deposits, dateFrom, dateTo);
  const filteredExchanges = filterByDateTimeRange(exchanges, dateFrom, dateTo);

  const allTargets = buildAllEntityTargets({ debts, credits, deposits, exchanges });
  const exportedIds = new Set<string>();
  if (selectedSet.has(HtmlExportSection.DEBTS)) {
    for (const d of filteredDebts) exportedIds.add(d.id);
  }
  if (selectedSet.has(HtmlExportSection.CREDITS)) {
    for (const c of filteredCredits) exportedIds.add(c.id);
  }
  if (selectedSet.has(HtmlExportSection.DEPOSITS)) {
    for (const dep of filteredDeposits) exportedIds.add(dep.id);
  }
  if (selectedSet.has(HtmlExportSection.CURRENCY)) {
    for (const ex of filteredExchanges) exportedIds.add(ex.id);
  }
  const linkCtx: LinkedResolutionContext = { allTargets, exportedIds, firstSection };

  const safePageSize = pageSize > 0 ? Math.floor(pageSize) : DEFAULT_HTML_EXPORT_PAGE_SIZE;
  const sortedRecords = sortRecordsNewestFirst(filteredRecords);
  const includeAttachments = selectedSet.has(HtmlExportSection.RECORDS) && exportAttachments;
  const { attachmentByVaultPath, attachmentPaths } = buildAttachmentMap(
    sortedRecords,
    includeAttachments,
  );
  const showAttachmentColumn = includeAttachments && attachmentPaths.length > 0;
  const exportedAtText = exportedAt ?? toDateTimeLocalStr(new Date()).replace('T', ' ');

  const files: HtmlExportFile[] = [
    {
      relativePath: HTML_EXPORT_STYLE_FILE,
      content: buildStyleCss(),
    },
  ];

  for (const section of orderedSections) {
    if (section === HtmlExportSection.OVERVIEW) {
      files.push({
        relativePath: getSectionFilename(section, firstSection),
        content: wrapDocumentHtml({
          accountName,
          currency,
          exportedAt: exportedAtText,
          locale,
          theme,
          tr: translations,
          orderedSections,
          activeSection: section,
          firstSection,
          dateFrom,
          dateTo,
          bodyHtml: buildOverviewBodyHtml({
            currency,
            records: sortedRecords,
            // Stocks (assets/liabilities) describe the current state, so they use
            // the full arrays; only flow metrics are limited by the period.
            debts,
            credits,
            deposits,
            exchanges,
            exportedAt: exportedAtText,
            tr: translations,
          }),
        }),
      });
    } else if (section === HtmlExportSection.RECORDS) {
      const totalPages = Math.max(1, Math.ceil(sortedRecords.length / safePageSize));
      const { totalIncome, totalExpense, balance } = computeSummaryTotals(sortedRecords);
      for (let page = FIRST_PAGE_NUMBER; page <= totalPages; page += 1) {
        const start = (page - 1) * safePageSize;
        const pageRecords = sortedRecords.slice(start, start + safePageSize);
        files.push({
          relativePath: getRecordsPageFilename(page, isRecordsFirst),
          content: wrapDocumentHtml({
            accountName,
            currency,
            exportedAt: exportedAtText,
            locale,
            theme,
            tr: translations,
            orderedSections,
            activeSection: section,
            firstSection,
            dateFrom,
            dateTo,
            bodyHtml: buildRecordsBodyHtml({
              currency,
              totalRecords: sortedRecords.length,
              totalIncome,
              totalExpense,
              balance,
              pageRecords,
              currentPage: page,
              totalPages,
              isRecordsFirst,
              tr: translations,
              attachmentByVaultPath,
              showAttachmentColumn,
              linkCtx,
            }),
          }),
        });
      }
    } else if (section === HtmlExportSection.DEBTS) {
      files.push({
        relativePath: getSectionFilename(section, firstSection),
        content: wrapDocumentHtml({
          accountName,
          currency,
          exportedAt: exportedAtText,
          locale,
          theme,
          tr: translations,
          orderedSections,
          activeSection: section,
          firstSection,
          dateFrom,
          dateTo,
          bodyHtml: buildDebtsBodyHtml({
            currency,
            debts: filteredDebts,
            tr: translations,
          }),
        }),
      });
    } else if (section === HtmlExportSection.CREDITS) {
      files.push({
        relativePath: getSectionFilename(section, firstSection),
        content: wrapDocumentHtml({
          accountName,
          currency,
          exportedAt: exportedAtText,
          locale,
          theme,
          tr: translations,
          orderedSections,
          activeSection: section,
          firstSection,
          dateFrom,
          dateTo,
          bodyHtml: buildCreditsBodyHtml({
            currency,
            credits: filteredCredits,
            tr: translations,
          }),
        }),
      });
    } else if (section === HtmlExportSection.DEPOSITS) {
      files.push({
        relativePath: getSectionFilename(section, firstSection),
        content: wrapDocumentHtml({
          accountName,
          currency,
          exportedAt: exportedAtText,
          locale,
          theme,
          tr: translations,
          orderedSections,
          activeSection: section,
          firstSection,
          dateFrom,
          dateTo,
          bodyHtml: buildDepositsBodyHtml({
            currency,
            deposits: filteredDeposits,
            tr: translations,
          }),
        }),
      });
    } else if (section === HtmlExportSection.CURRENCY) {
      files.push({
        relativePath: getSectionFilename(section, firstSection),
        content: wrapDocumentHtml({
          accountName,
          currency,
          exportedAt: exportedAtText,
          locale,
          theme,
          tr: translations,
          orderedSections,
          activeSection: section,
          firstSection,
          dateFrom,
          dateTo,
          bodyHtml: buildCurrencyBodyHtml({
            currency,
            exchanges: filteredExchanges,
            allExchanges: exchanges,
            tr: translations,
          }),
        }),
      });
    }
  }

  const exportedRecordCount = selectedSet.has(HtmlExportSection.RECORDS) ? sortedRecords.length : 0;
  return { files, attachmentPaths, exportedRecordCount };
}
