import type {GetServerSideProps} from "next";
import Head from "next/head";
import Link from "next/link";
import {useRouter} from "next/router";
import {useEffect, useMemo, useRef, useState} from "react";
import {requestHousehold} from "@/services/householdApiService";
import {calendar, categorySpending, currentMonth, methodLabel, monthLabel, moveMonth, summarize, usage, type Entry, type MonthData, type PendingNotice} from "@/components/household/month";
import {DetailDate, GroupedDetails, MonthlyUsageDetails} from "@/components/household/HouseholdDetails";
import {EntryForm, FundingForm, MethodForm, type SaveLedger} from "@/components/household/HouseholdForms";
import {ReviewForm, ReviewQueue} from "@/components/household/HouseholdReview";
import s from "@/components/household/Household.module.css";

const LOGIN = "/work/household/login";
// 일반 페이지 접근과 API 세션 만료를 각각 처리합니다.
export const getServerSideProps: GetServerSideProps = async ({req, res}) => {
	res.setHeader("Cache-Control", "private, no-store");
	const refresh = req.cookies[process.env.NODE_ENV === "production" ? "__Host-household_refresh" : "household_refresh"];
    if (!refresh || !/^[A-Za-z0-9_-]{43}$/.test(refresh)) {
		return {redirect: {destination: LOGIN, permanent: false}};
	}
	return {props: {}};
};
const METHOD: Record<string, string> = {CREDIT: "신용카드", CHECK: "체크카드", HIPASS: "하이패스", TRANSFER: "계좌이체", LEGACY_TRANSFER: "계좌이체", BANK: "은행 계좌", WALLET: "전자지갑", CASH: "현금"};
type LedgerTab = "usage" | "cash" | "category" | "review";
const DOW = ["일", "월", "화", "수", "목", "금", "토"];
const number = (value: number) => value.toLocaleString("ko-KR");
const won = (value: number) => number(value) + "원";

const compact = new Intl.NumberFormat("ko-KR", {notation: "compact", maximumFractionDigits: 1});
function CalendarAmount({value, sign, className}: {value: number; sign: string; className: string}) {
	const magnitude = Math.abs(value);
	return <span className={className} aria-hidden="true">
		<span className={magnitude >= 100000 ? s.fullAmount : undefined}>{sign}{number(magnitude)}</span>
		{magnitude >= 100000 && <span className={s.compactAmount}>{sign}{compact.format(magnitude)}</span>}
	</span>;
}

function Metric({label, amount, className}: {label: string; amount?: number; className?: string}) {
	return <div className={s.metric}><span>{label}</span><strong className={className}>{amount === undefined ? "—" : won(amount)}</strong></div>;
}
export default function HouseholdPage() {
	const router = useRouter();
	const [tab, setTab] = useState<LedgerTab>("usage");
	const [months, setMonths] = useState(() => {
		const initialMonth = currentMonth();
		return {cash: initialMonth, usage: initialMonth, category: initialMonth, review: initialMonth};
	});
	const month = months[tab];
	const [data, setData] = useState<MonthData | null>(null);
	const [failure, setFailure] = useState("");
	const [reload, setReload] = useState(0);
	const [selected, setSelected] = useState<number | null>(null);
	const [day, setDay] = useState<string | null>(null);
	const [usageFilter,setUsageFilter] = useState({method:"",category:"",date:""});
	const [mobileDetail, setMobileDetail] = useState(false);
	const [form, setForm] = useState<null | {mode: "method"; id?: number; notice?: PendingNotice} | {mode: "review"; notice: PendingNotice} | {mode: "methods"} | {mode: "funding"; id?: number} | {mode: "entry"; date?: string; id?: number; kind: Entry["type"]; entry?: Entry}>(null);
	const [saving, setSaving] = useState(false);
	const [formError, setFormError] = useState("");
	const [notice, setNotice] = useState("");
	const lock = useRef(false);
	const dialog = useRef<HTMLDialogElement>(null);

	useEffect(() => {
		const controller = new AbortController();
		const signal = controller.signal;
		const path = "/month?month=" + month;
		const request = () => requestHousehold<MonthData>(path, {cache: "no-store", signal});
		async function fetchMonth() {
			try {
				const result = await request();
                if (result.status === 401 && !signal.aborted) {await router.replace(LOGIN); return;}
                if (signal.aborted) return;
				if (result.ok && result.data?.month === month) setData(result.data);
				else setFailure("가계부 내역을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.");
			} catch {
				if (!signal.aborted) setFailure("가계부 내역을 불러오지 못했어요. 연결 상태를 확인해 주세요.");
			}
		}
		void fetchMonth();
		return () => controller.abort();
	}, [month, reload, router]);

	const current = data?.month === month ? data : null;
	const summary = useMemo(() => current && summarize(current), [current]);
	const categories = useMemo(() => tab === "category" && current ? categorySpending(current) : [], [current, tab]);
	const cashMethods = summary?.methods.filter(item => item.cash.length || item.transfers.length || item.pending > 0 || item.method.type === "BANK") ?? [];
	const detail = cashMethods.find(item => item.method.id === selected) ?? cashMethods[0];
	const eligibleCards = current?.methods.filter(item => ["CREDIT", "CHECK", "HIPASS"].includes(item.type) && item.activeYn !== "N") ?? [];
	const fundingCard = form?.mode === "funding" ? eligibleCards.find(item => item.id === form.id) ?? eligibleCards[0] : undefined;
	const pending = current?.pending ?? [];
	const usageDays = useMemo(() => {
		const days = summary?.days ?? new Map<string,Entry[]>();
		if (!usageFilter.method && !usageFilter.category && !usageFilter.date) return days;
		return new Map([...days].flatMap(([date,rows]) => {
			const filtered = rows.filter(row => (!usageFilter.method || String(row.methodId) === usageFilter.method || String(row.toMethodId) === usageFilter.method)
				&& (!usageFilter.category || row.categoryCode === usageFilter.category));
			return (!usageFilter.date || date === usageFilter.date) && filtered.length ? [[date,filtered] as const] : [];
		}));
	}, [summary,usageFilter]);
	const filteredUsage = useMemo(() => usage([...usageDays.values()].flat()), [usageDays]);
	const dayRows = day ? usageDays.get(day) ?? [] : [];
	const dayTotals = usage(dayRows);
	const dialogOpen = Boolean(form || day || mobileDetail && detail);
	const detailDialog = !form && (day || mobileDetail && detail);
	useEffect(() => {
		const node = dialog.current;
		if (!node) return;
		if (dialogOpen && !node.open) node.showModal();
		else if (!dialogOpen && node.open) node.close();
	}, [dialogOpen]);
	const close = () => {setDay(null); setMobileDetail(false); setForm(null); setFormError("");};
	const dismissForm = () => {setForm(null); setFormError("");};
	const editEntry = (row: Entry) => {const entry = current?.entries.find(item => item.id === row.id) ?? row; setFormError(""); setForm({mode: "entry", kind: entry.type, entry});};
	async function mutate(suffix: string, method: "POST" | "PUT" | "PATCH" | "DELETE", body?: object, nextMonth?: string, removedId?: number) {
		const deleting = method === "DELETE";
		if (lock.current) return;
		lock.current = true;
		setSaving(true); setFormError("");
		try {
			const request = () => requestHousehold<{updatedCount?: number}>(suffix, {method, body, cache: "no-store"});
			const result = await request();
            if (result.status === 401) {await router.replace(LOGIN); return;}
            if (!result.ok) {
				setFormError(deleting ? (result.status === 404 ? "이미 삭제되었거나 찾을 수 없는 내역입니다." : "삭제하지 못했습니다. 잠시 후 다시 시도해 주세요.")
					: result.status >= 500 ? "저장하지 못했습니다. 잠시 후 다시 시도해 주세요." : result.message || "입력 내용을 확인해 주세요.");
				return;
			}
			if (form?.mode === "method" && form.notice) setForm({mode: "review", notice: form.notice});
			else if (form?.mode === "entry" && form.entry) dismissForm();
			else close();
			if (removedId !== undefined) setData(value => value && {...value, entries: value.entries.filter(row => row.id !== removedId)});
			setNotice(suffix.endsWith("/resolve") && suffix.startsWith("/imports/") ? "알림 처리를 완료했습니다." : deleting ? "삭제했습니다." : method === "PATCH" ? "기본 출금 계좌를 저장했습니다." + (result.data?.updatedCount ? " 미지정 내역 " + number(result.data.updatedCount) + "건에 적용했습니다." : "") : "저장했습니다.");
			setFailure("");
			if (nextMonth && nextMonth !== month) {setData(null); setMonths(value => ({...value, [tab]: nextMonth}));}
			else setReload(value => value + 1);
		} catch {
            setFormError("가계부 서버에 연결하지 못했습니다. 다시 시도해 주세요.");
        } finally {
			lock.current = false; setSaving(false);
		}
	}
	async function logout() {
        try {const result = await requestHousehold("/logout", {method:"POST"});
            if (!result.ok) throw new Error(); window.location.replace(LOGIN);
        } catch {setFailure("로그아웃하지 못했습니다. 다시 시도해 주세요.");}
    }
    const save: SaveLedger = (suffix, method, body, nextMonth) => mutate(suffix, method, body, nextMonth);
	function removeEntry(entry: Entry) {
		return mutate("/entries/" + entry.id, "DELETE", undefined, undefined, entry.id);
	}
	function navigateMonth(next: string) {
		if (!/^[1-9]\d{3}(0[1-9]|1[0-2])$/.test(next) || next === "999912" || next === month) return;
		close(); setNotice(""); setFailure(""); setData(null);
		setMonths(value => ({...value, [tab]: next}));
		if (tab === "usage") setUsageFilter(value => ({...value,date:""}));
	}
	function changeTab(next: typeof tab) {
		if (next === tab) return;
		close(); setNotice("");
		if (months[next] !== month) setFailure("");
		setTab(next);
	}
	const registrationActions = <>
		<button type="button" className={s.secondary} onClick={() => {close(); setForm({mode: "funding"});}}>기본 출금 계좌</button>
		<button type="button" className={s.secondary} onClick={() => {close(); setForm({mode: "methods"});}}>계좌·카드 관리</button>
		<button type="button" className={s.primary} onClick={() => {close(); setForm({mode: "entry", kind: "EXPENSE"});}}>+ 내역 등록</button>
	</>;
	const cashDetail = current && detail && <>
		<div className={s.detailToolbar}>
			<p className={s.detailTotals}><span>실제 출금 <strong className={detail.expense ? s.expense : undefined}>{won(detail.expense)}</strong></span>
				<span>입금 <strong className={detail.income ? s.income : undefined}>{won(detail.income)}</strong></span></p>
			<button type="button" className={s.secondary} onClick={() => {setFormError(""); setForm({mode: "method", id: detail.method.id});}}>설정 수정</button>
		</div>
		<div className={s.detailRecords} role="region" aria-label="결제수단 상세 내역 목록" tabIndex={0} key={month + ":" + detail.method.id}>
			<section className={s.cashSection} aria-label="실제 입출금">
				{detail.bill.length > 0 && detail.cash.length > 0 && <h3 className={s.cashSectionTitle}>실제 입출금</h3>}
				{detail.cash.length > 0 ? <GroupedDetails groupBy="date" rows={detail.cash} cashMethodId={detail.method.id} data={current} onEdit={editEntry} />
					: detail.bill.length === 0 && !detail.transfers.length && <p className={s.detailEmpty}>등록된 내역이 없습니다.</p>}
			</section>
			{detail.transfers.length > 0 && <section className={s.cashSection} aria-label="내 돈 이동">
				<h3 className={s.cashSectionTitle}>내 돈 이동 · 합계 제외</h3>
				<GroupedDetails groupBy="date" rows={detail.transfers} data={current} onEdit={editEntry} />
			</section>}
			{detail.bill.length > 0 && <section className={s.cashSection} aria-label="연결된 청구 상세">
				<h3 className={s.cashSectionTitle}>연결된 청구 상세</h3>
				<GroupedDetails groupBy="date" rows={detail.bill} data={current} onEdit={editEntry} />
			</section>}
		</div>
	</>;

	return <>
		<Head><title>가계부</title><meta name="robots" content="noindex,nofollow" /></Head>
		<div className={tab === "cash" ? s.page + " " + s.cashPage : s.page}>
			<main className={s.shell} aria-label="가계부">
				<header className={s.workspaceHeader}>
					<nav aria-label="가계부 보기" className={s.tabs}>
						<button type="button" aria-pressed={tab === "usage"} onClick={() => changeTab("usage")}>월별 사용 내역</button>
						<button type="button" aria-pressed={tab === "cash"} onClick={() => changeTab("cash")}>월별 입출금 내역</button>
						<button type="button" aria-pressed={tab === "category"} onClick={() => changeTab("category")}>카테고리별 내역</button>
						<button type="button" aria-pressed={tab === "review"} onClick={() => changeTab("review")}>확인할 알림{pending.length > 0 ? " "+number(pending.length) : ""}</button>
					</nav>
					{current && <div className={s.desktopActions}>{registrationActions}</div>}
					<button type="button" className={s.secondary} onClick={() => void logout()}>로그아웃</button>
                    <Link href="/" className={s.home} aria-label="메인 메뉴로 이동" title="메인 메뉴">
						<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
							<path d="M3 10.5 12 3l9 7.5M5 9v11h14V9m-10 11v-6h6v6" />
						</svg>
					</Link>
				</header>
				{notice && <p role="status" className={s.saveNotice}>{notice}</p>}
				{tab !== "review" && <div className={s.metrics} aria-label="선택한 달 합계" aria-busy={!summary && !failure}>
					{tab === "cash" ? <>
						<Metric label="실제 출금" amount={summary?.monthlyCash.expense} className={s.expense} />
						<Metric label="실제 입금" amount={summary?.monthlyCash.income} className={s.income} />
						<Metric label="미납 청구 예정" amount={summary?.monthlyCash.pending} />
					</> : <>
						<Metric label={tab === "usage" && (usageFilter.method || usageFilter.category || usageFilter.date) ? "선택 사용" : "총 사용"} amount={summary ? (tab === "usage" ? filteredUsage.expense : summary.monthlyUsage.expense) : undefined} className={s.expense} />
						{tab === "usage" && <Metric label={usageFilter.method || usageFilter.category || usageFilter.date ? "선택 입금" : "총 입금"} amount={summary ? filteredUsage.income : undefined} className={s.income} />}
					</>}
				</div>}
				<section className={s.workspace} aria-labelledby="ledger-content-title">
					<div className={s.contentBar}>
						<h2 id="ledger-content-title">{tab === "review" ? "확인할 알림" : tab === "cash" ? "출금 계좌별 내역" : tab === "category" ? "카테고리별 지출" : "사용 달력"}</h2>
						{tab !== "review" && <div className={s.month} role="group" aria-label="조회 월">
							<button type="button" aria-label="이전 달" onClick={() => navigateMonth(moveMonth(month, -1))}>‹</button>
							<label className={s.monthPicker}>
								<time dateTime={monthLabel(month).replace(".", "-")} aria-live="polite">{monthLabel(month)}</time>
								<input aria-label="조회할 연월 선택" type="month" min="1000-01" max="9999-11"
									value={monthLabel(month).replace(".", "-")}
									onChange={event => navigateMonth(event.target.value.replace("-", ""))} />
							</label>
							<button type="button" aria-label="다음 달" onClick={() => navigateMonth(moveMonth(month, 1))}>›</button>
						</div>}
						{tab === "review" && <button type="button" className={s.secondary} onClick={() => {setFailure(""); setReload(value => value + 1);}}>새로고침</button>}
						{tab === "usage" && <p className={s.legend}><span className={s.expense}>− 사용</span><span className={s.income}>+ 입금</span><span>단위: 원</span></p>}
					</div>
					{failure ? <div className={s.notice} role="alert">{failure} <button type="button" onClick={() => {setFailure(""); setReload(x => x + 1);}}>다시 시도</button></div>
						: !current || !summary ? <p role="status" className={s.notice}>내역을 불러오는 중…</p>
						: tab === "review" ? <ReviewQueue pending={pending} open={notice => {setFormError(""); setForm({mode: "review", notice});}} />
						: tab === "cash" ? <div className={s.split}>
							<div className={s.panel} role="region" aria-label="결제수단 목록" tabIndex={0}>
								{cashMethods.length === 0 ? <p className={s.empty}>해당 월의 입출금 내역이 없습니다.</p>
									: <ul className={s.methods}>
										{cashMethods.map(item => <li key={item.method.id}>
											<button type="button" aria-pressed={detail?.method.id === item.method.id} onClick={() => {
												setSelected(item.method.id);
												if (window.matchMedia("(max-width: 760px)").matches) setMobileDetail(true);
											}}>
												<span className={s.methodName}><strong>{methodLabel(item.method)}</strong>
													<small>{METHOD[item.method.type] ?? item.method.type}{item.method.type !== "BANK" && item.expense > 0 && ["CREDIT", "CHECK", "HIPASS"].includes(item.method.type) ? " · 계좌 미지정" : ""}{item.method.paymentDay ? " · 결제일 " + item.method.paymentDay + "일" : ""}</small>
												</span>
												<span className={s.methodTotals}><strong className={item.expense > 0 ? s.expense : undefined}>출금 {won(item.expense)}</strong>
													<small className={item.income > 0 ? s.income : undefined}>입금 {won(item.income)}</small>
													{item.pending > 0 && <small>청구 예정 {won(item.pending)}</small>}
												</span>
												<span className={s.chevron} aria-hidden="true">›</span>
											</button>
										</li>)}
									</ul>}
							</div>
							<section className={s.detail} aria-label="선택한 결제수단 상세">
								{detail ? <><h2 className={s.cashDetailTitle}>{methodLabel(detail.method)}</h2>{cashDetail}</> : <p className={s.empty}>선택된 결제수단이 없습니다.</p>}
							</section>
						</div> : tab === "category" ? <div className={s.categories} key={month}>
							{categories.length === 0 ? <p className={s.empty}>해당 월에 등록된 사용 내역이 없습니다.</p> : categories.map(group =>
								<details key={group.code === null ? "uncategorized" : "category:" + group.code} className={s.category}>
									<summary><span>{group.label}</span><span className={s.categoryMeta}>{group.rows.length}건</span>
										<strong className={group.amount < 0 ? s.income : s.expense}>{won(group.amount)}</strong></summary>
									<div className={s.categoryTransactions}><GroupedDetails groupBy="method" showDate hideCategory rows={group.rows} data={current} onEdit={editEntry} /></div>
								</details>)}
						</div> : <>
							<div className={s.filters} aria-label="사용 내역 필터">
								<label>계좌·카드<select value={usageFilter.method} onChange={event => setUsageFilter(value => ({...value,method:event.target.value}))}>
									<option value="">전체</option>{current.methods.map(item => <option value={item.id} key={item.id}>{methodLabel(item)}</option>)}
								</select></label>
								<label>카테고리<select value={usageFilter.category} onChange={event => setUsageFilter(value => ({...value,category:event.target.value}))}>
									<option value="">전체</option>{Object.entries(current.categories).map(([value,label]) => <option value={value} key={value}>{label}</option>)}
								</select></label>
								<label>날짜<input type="date" value={usageFilter.date} min={month.slice(0,4)+"-"+month.slice(4)+"-01"}
									max={calendar(month).filter(Boolean).at(-1) ?? undefined}
									onChange={event => setUsageFilter(value => ({...value,date:event.target.value}))} /></label>
								{(usageFilter.method || usageFilter.category || usageFilter.date) &&
									<button type="button" className={s.secondary} onClick={() => setUsageFilter({method:"",category:"",date:""})}>초기화</button>}
							</div>
							<div className={s.grid} aria-label="월별 사용 달력">
								{DOW.map(label => <div key={label} className={s.weekday}>{label}</div>)}
								{calendar(month).map((date, index) => {
									if (!date) return <div key={"blank" + index} className={s.blank} aria-hidden="true" />;
									const rows = usageDays.get(date) ?? [];
									const value = usage(rows);
									const hasExpense = rows.some(row => row.type === "EXPENSE" || row.type === "REFUND");
									const hasIncome = rows.some(row => row.type === "INCOME");
									return <button type="button" key={date} className={s.date} title={date + " · 사용 " + won(value.expense) + " · 입금 " + won(value.income)}
										aria-label={date + " 내역, 사용 " + won(value.expense) + ", 입금 " + won(value.income)} onClick={() => setDay(date)}>
										<strong>{Number(date.slice(-2))}</strong>
										{hasExpense && <CalendarAmount className={s.expense} value={value.expense} sign={value.expense < 0 ? "+" : "−"} />}
										{hasIncome && <CalendarAmount className={s.income} value={value.income} sign="+" />}
									</button>;
								})}
							</div>
							<MonthlyUsageDetails key={month} days={usageDays} data={current} onEdit={editEntry} />
						</>}
				</section>
				{current && <footer className={s.mobileActions} aria-label="가계부 등록 메뉴"><div>{registrationActions}</div></footer>}
			<dialog ref={dialog} onCancel={event => {event.preventDefault(); if (!saving && !form) close();}} className={detailDialog ? s.modal + " " + s.detailDialog : s.modal} aria-labelledby="ledger-modal-title"
				onClick={event => {if (event.target === event.currentTarget && !saving && !form) close();}}>
				<div className={s.modalBody}>
					<div className={s.modalHeader}><h2 id="ledger-modal-title">{form?.mode === "methods" ? "계좌·카드 관리" : form?.mode === "review" ? "알림 내역 확인" : form?.mode === "method" ? (form.id ? "결제수단 설정 수정" : "카드·결제수단 등록")
						 : form?.mode === "funding" ? "기본 출금 계좌" : form?.mode === "entry" ? (form.entry ? "내역 수정" : "내역 등록") : day ? <DetailDate date={day} /> : detail?.method.name ?? "결제수단 상세"}</h2>
					<button type="button" aria-label="닫기" disabled={saving} onClick={() => form?.mode === "method" && form.notice ? (setFormError(""),setForm({mode:"review",notice:form.notice})) : form?.mode === "entry" && form.entry ? dismissForm() : close()}>×</button></div>
					{form?.mode === "methods" && current ? <div className={s.form}>
						<button type="button" className={s.primary} onClick={() => {setFormError("");setForm({mode:"method"});}}>+ 결제수단 등록</button>
						<ul className={s.transactionRows}>{current.methods.map(item => <li key={item.id}>
							<button className={s.transactionRow} type="button" onClick={() => {setFormError(""); setForm({mode:"method",id:item.id});}}>
								<span className={s.transactionTitle}>{methodLabel(item)}</span><span className={s.transactionMeta}>{METHOD[item.type] ?? item.type}</span>
							</button>
						</li>)}</ul>
					</div> : form?.mode === "review" && current ? <ReviewForm key={form.notice.id} notice={form.notice} data={current} busy={saving}
						error={formError} save={save} registerMethod={() => {setFormError("");setForm({mode: "method", notice: form.notice});}}
						editMethod={id => {setFormError("");setForm({mode:"method",id,notice:form.notice});}} />
					: form?.mode === "method" && current ? <MethodForm key={form.id ?? "new"} notice={form.notice} method={current.methods.find(item => item.id === form.id)} nextOrder={Math.min(2147483647, 1 + Math.max(0, ...current.methods.map(item => item.displayOrder ?? 0)))} busy={saving} error={formError} save={save} />
						: form?.mode === "funding" && current ? <>
							<div className={s.form}><label>카드 선택<select value={fundingCard?.id ?? ""} disabled={saving} onChange={event => {setFormError(""); setForm({mode: "funding", id: Number(event.target.value)});}}>
								{!fundingCard && <option value="">등록된 카드 없음</option>}
								{eligibleCards.map(card => <option key={card.id} value={card.id}>{card.name}</option>)}
							</select></label></div>
														{fundingCard && <>
								<FundingForm key={fundingCard.id} method={fundingCard} methods={current.methods} busy={saving} error={formError} save={save} />
								<button type="button" className={s.secondary} disabled={saving} onClick={() => {setFormError(""); setForm({mode: "method", id: fundingCard.id});}}>카드 정보 수정</button>
							</>}
						</> : form?.mode === "entry" && current ? <EntryForm key={form.entry?.id ?? "new"} entry={form.entry} data={current} day={form.date} methodId={form.id} kind={form.kind} busy={saving} error={formError} save={save} removeEntry={removeEntry} />
						: day && current ? <>
							<div className={s.detailToolbar}>
								<p className={s.detailTotals}>
									{(dayTotals.expense !== 0 || dayRows.some(row => row.type === "EXPENSE" || row.type === "REFUND")) && <span>사용 <strong className={dayTotals.expense < 0 ? s.income : s.expense}>{won(dayTotals.expense)}</strong></span>}
									{dayTotals.income > 0 && <span>입금 <strong className={s.income}>{won(dayTotals.income)}</strong></span>}
								</p>
								<button type="button" className={s.secondary} onClick={() => {setFormError("");setForm({mode: "entry", date: day, kind: "EXPENSE"});}}>이 날짜에 등록</button>
							</div>
							<div className={s.detailRecords} role="region" aria-label="선택한 날짜의 상세 내역" tabIndex={0}>
								<GroupedDetails groupBy="method" rows={dayRows} data={current} onEdit={editEntry} />
							</div>
						</> : mobileDetail ? cashDetail : null}
				</div>
			</dialog>
		</main></div>
	</>;
}
