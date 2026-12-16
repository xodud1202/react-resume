export interface Method { id: number; name: string; type: string; paymentDay: number | null; cutoffDay: number | null; monthsBefore: number | null; activeYn: string; displayOrder?: number | null; defaultFundingMethodId?: number | null; issuerCode?: string | null; last4?: string | null }
export interface Entry {
	id: number; methodId: number; type: "EXPENSE" | "REFUND" | "INCOME" | "CARD_PAYMENT" | "TRANSFER";
	date: string; description: string; amount: number; billMonth: string | null;
	categoryCode: string | null; businessYn: string; memo?: string | null; fromMethodId?: number | null; toMethodId?: number | null; cashDate?: string | null; cashFlow?: "NONE" | "IN" | "OUT" | "INTERNAL";
}
export interface PendingNotice {
	id: string; issuerCode?: string | null; last4?: string | null; title?: string | null;
	amount?: number | null; type: string; date?: string | null; sourceApp?: string | null;
	methodKind?: string | null; reason?: string | null;
}
export interface MonthData { month: string; methods: Method[]; entries: Entry[]; categories: Record<string, string>; pending?: PendingNotice[] }
export const methodLabel = (method: Method) => method.name + (method.last4 ? " (•••" + method.last4 + ")" : "");
export const issuerLabels: Record<string,string> = {KB_BANK:"KB국민은행", KB_CARD:"KB국민카드", SHINHAN_BANK:"신한은행", SHINHAN_CARD:"신한카드", SAMSUNG_CARD:"삼성카드"};

export const dateKey = (date: string) => date.slice(0, 7).replace("-", "");
export const currentMonth = () => new Intl.DateTimeFormat("sv-SE", {
	timeZone: "Asia/Seoul", year: "numeric", month: "2-digit",
}).format(new Date()).replace("-", "");
export const monthLabel = (month: string) => month.slice(0, 4) + "." + month.slice(4);
export const moveMonth = (month: string, offset: number) => {
	const value = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(4)) - 1 + offset, 1));
	const year = value.getUTCFullYear();
	return year < 1000 || year > 9999 || (year === 9999 && value.getUTCMonth() === 11)
		? month : String(year) + String(value.getUTCMonth() + 1).padStart(2, "0");
};
export function calendar(month: string) {
	const year = Number(month.slice(0, 4));
	const i = Number(month.slice(4)) - 1;
	const start = new Date(Date.UTC(year, i, 1)).getUTCDay();
	const length = new Date(Date.UTC(year, i + 1, 0)).getUTCDate();
	return Array.from({length: Math.ceil((start + length) / 7) * 7}, (_, index) => {
		const day = index - start + 1;
		return day < 1 || day > length ? null : monthLabel(month).replace(".", "-") + "-" + String(day).padStart(2, "0");
	});
}

export function usage(entries: Entry[]) {
	return entries.reduce((state, row) => {
		if (row.type === "INCOME") state.income += row.amount;
		if (row.type === "EXPENSE") state.expense += row.amount;
		if (row.type === "REFUND") state.expense -= row.amount;
		return state;
	}, {income: 0, expense: 0});
}

export function categorySpending(data: MonthData) {
	const groups = new Map<string | null, {code: string | null; label: string; amount: number; rows: Entry[]}>();
	for (const row of data.entries) {
		if (dateKey(row.date) !== data.month || (row.type !== "EXPENSE" && row.type !== "REFUND")) continue;
		const code = row.categoryCode || null;
		const label = code ? (Object.prototype.hasOwnProperty.call(data.categories, code) ? data.categories[code] : code) : "미분류";
		const group = groups.get(code) ?? {code, label, amount: 0, rows: []};
		group.amount += row.type === "REFUND" ? -row.amount : row.amount;
		group.rows.push(row);
		groups.set(code, group);
	}
	return [...groups.values()].map(group => ({...group, rows: group.rows.sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)}))
		.sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label, "ko") || (a.code ?? "").localeCompare(b.code ?? ""));
}

export function sortMethods(methods: Method[]) {
	// 이전 API 응답에 표시 순서가 없으면 서버가 보내 준 순서를 유지합니다.
	if (methods.some(method => method.displayOrder == null)) return methods;
	return [...methods].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0) || a.id - b.id);
}

export function summarize(data: MonthData) {
	const inMonth = (row: Entry) => dateKey(row.date) === data.month;
	const isPurchase = (row: Entry) => row.type === "EXPENSE" || row.type === "REFUND";
	const days = new Map<string, Entry[]>();
	const byMethod = new Map<number, Entry[]>();
	const monthUsage = data.entries.filter(row => row.type !== "CARD_PAYMENT" && inMonth(row));
	for (const row of monthUsage) {
		const list = days.get(row.date) ?? [];
		list.push(row); days.set(row.date, list);
	}
	for (const row of data.entries) {
		const list = byMethod.get(row.methodId) ?? [];
		list.push(row); byMethod.set(row.methodId, list);
	}
	const isCash = (row: Entry) => row.cashFlow !== undefined
		? Boolean(row.cashDate && dateKey(row.cashDate) === data.month && (row.cashFlow === "IN" || row.cashFlow === "OUT"))
		: inMonth(row) && (row.type === "CARD_PAYMENT" || row.type === "INCOME" || (isPurchase(row) && !row.billMonth));
	const bankIds = new Set(data.methods.filter(method => method.type === "BANK").map(method => method.id));
	const internalTransfers = data.entries.filter(row => row.type === "TRANSFER" && inMonth(row));
	const cashByMethod = new Map<number, Entry[]>();
	for (const row of data.entries) {
		if (!isCash(row)) continue;
		const source = row.fromMethodId != null && bankIds.has(row.fromMethodId) ? row.fromMethodId : row.methodId;
		const list = cashByMethod.get(source) ?? [];
		list.push(row); cashByMethod.set(source, list);
	}
	const methods = sortMethods(data.methods).map(method => {
		const entries = byMethod.get(method.id) ?? [];
		const cash = cashByMethod.get(method.id) ?? [];
		const currentBill = entries.filter(row => isPurchase(row) && row.billMonth === data.month);
		const allPaymentsForBill = entries.filter(row => row.type === "CARD_PAYMENT" && row.billMonth === data.month);
		const paidMonths = new Set(entries.filter(row => isCash(row) && row.type === "CARD_PAYMENT").map(row => row.billMonth));
		const bill = entries.filter(row => isPurchase(row) && row.billMonth &&
			(row.billMonth === data.month || paidMonths.has(row.billMonth)));
		const pending = Math.max(0, usage(currentBill).expense - allPaymentsForBill.reduce((sum, row) => sum + row.amount, 0));
		const income = cash.reduce((sum, row) => sum + ((row.cashFlow ? row.cashFlow === "IN" : row.type === "INCOME" || row.type === "REFUND") ? row.amount : 0), 0);
		const expense = cash.reduce((sum, row) => sum + ((row.cashFlow ? row.cashFlow === "OUT" : row.type === "EXPENSE" || row.type === "CARD_PAYMENT") ? row.amount : 0), 0);
		return {method, cash: cash.map(row => row.cashDate ? {...row, date: row.cashDate} : row),
			transfers: internalTransfers.filter(row => row.methodId === method.id || row.toMethodId === method.id), bill, pending, income, expense};
	});
	return {days, methods, monthlyUsage: usage(monthUsage), monthlyCash: methods.reduce((sum, row) => ({
		income: sum.income + row.income, expense: sum.expense + row.expense, pending: sum.pending + row.pending,
	}), {income: 0, expense: 0, pending: 0})};
}

function groupEntries<Key>(rows: Entry[], keyOf: (row: Entry) => Key) {
	const groups = new Map<Key, Entry[]>();
	for (const row of rows) {
		const key = keyOf(row);
		const group = groups.get(key);
		if (group) group.push(row);
		else groups.set(key, [row]);
	}
	return groups;
}

const newestFirst = (a: Entry, b: Entry) => b.date.localeCompare(a.date) || b.id - a.id;

export function groupDetailByMethod(rows: Entry[], methods: Method[]) {
	const grouped = groupEntries(rows, row => row.methodId);
	const known = sortMethods(methods).flatMap(method => {
		const entries = grouped.get(method.id);
		grouped.delete(method.id);
		return entries ? [{id: method.id, name: methodLabel(method), rows: entries.sort(newestFirst)}] : [];
	});
	const unknown = [...grouped].sort(([a], [b]) => a - b)
		.map(([id, entries]) => ({id, name: `결제수단 #${id}`, rows: entries.sort(newestFirst)}));
	return [...known, ...unknown];
}

export function groupDetailByDate(rows: Entry[]) {
	return [...groupEntries(rows, row => row.date)]
		.sort(([a], [b]) => b.localeCompare(a))
		.map(([date, entries]) => ({date, rows: entries.sort(newestFirst)}));
}

export function groupUsageDetails(days: ReadonlyMap<string, Entry[]>, methods: Method[]) {
	return [...days].sort(([a], [b]) => b.localeCompare(a)).map(([date, rows]) => ({
		date, count: rows.length, methods: groupDetailByMethod(rows, methods),
	}));
}
