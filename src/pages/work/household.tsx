import type {GetServerSideProps} from "next";
import Head from "next/head";
import Link from "next/link";
import {useRouter} from "next/router";
import {useEffect, useMemo, useRef, useState} from "react";
import {refreshWorkSession, requestWorkClientApi} from "@/services/workApiService";
import {calendar, currentMonth, monthLabel, moveMonth, summarize, usage, type Entry, type MonthData} from "@/components/household/month";
import {EntryForm, MethodForm, type SaveLedger} from "@/components/household/HouseholdForms";
import s from "@/components/household/Household.module.css";

const PATH = "/work/household";
// 일반 페이지 접근과 API 세션 만료를 각각 처리합니다.
export const getServerSideProps: GetServerSideProps = async ({req, res}) => {
	res.setHeader("Cache-Control", "private, no-store");
	if (!req.cookies.work_user_no?.trim()) {
		return {redirect: {destination: "/work/login?returnUrl=" + encodeURIComponent(PATH), permanent: false}};
	}
	return {props: {}};
};
const TYPE = {EXPENSE: "사용", REFUND: "환불", INCOME: "입금", CARD_PAYMENT: "카드 대금"};
const METHOD: Record<string, string> = {CREDIT: "신용카드", CHECK: "체크카드", HIPASS: "하이패스", TRANSFER: "계좌이체", CASH: "현금"};
const DOW = ["일", "월", "화", "수", "목", "금", "토"];
const number = (value: number) => value.toLocaleString("ko-KR");
const won = (value: number) => number(value) + "원";

function Records({rows, data, names = false}: {rows: Entry[]; data: MonthData; names?: boolean}) {
	return rows.length === 0 ? <p className={s.empty}>표시할 내역이 없습니다.</p> : <ul className={s.records}>
		{rows.map(row => {
			const incoming = row.type === "INCOME" || row.type === "REFUND";
			return <li key={row.id}>
				<div><strong>{row.description}</strong><small>{[
					row.date.replaceAll("-", "."), TYPE[row.type],
					names && data.methods.find(method => row.methodId === method.id)?.name,
					row.categoryCode && (data.categories[row.categoryCode] ?? row.categoryCode),
					row.businessYn === "Y" && "업무",
				].filter(Boolean).join(" · ")}</small></div>
				<span className={incoming ? s.income : s.expense}>{incoming ? "+" : "−"}{won(row.amount)}</span>
			</li>;
		})}
	</ul>;
}
function Metric({label, amount, className}: {label: string; amount: number; className?: string}) {
	return <div className={s.metric}><span>{label}</span><strong className={className}>{won(amount)}</strong></div>;
}
export default function HouseholdPage() {
	const router = useRouter();
	const [month, setMonth] = useState(currentMonth);
	const [tab, setTab] = useState<"cash" | "usage">("cash");
	const [data, setData] = useState<MonthData | null>(null);
	const [failure, setFailure] = useState("");
	const [reload, setReload] = useState(0);
	const [selected, setSelected] = useState<number | null>(null);
	const [day, setDay] = useState<string | null>(null);
	const [mobileDetail, setMobileDetail] = useState(false);
	const [form, setForm] = useState<null | {mode: "method"; id?: number} | {mode: "entry"; date?: string; id?: number; kind: Entry["type"]}>(null);
	const [saving, setSaving] = useState(false);
	const [formError, setFormError] = useState("");
	const [notice, setNotice] = useState("");
	const lock = useRef(false);
	const dialog = useRef<HTMLDialogElement>(null);

	useEffect(() => {
		const controller = new AbortController();
		const signal = controller.signal;
		const path = "/api/work/household?month=" + month;
		const request = () => requestWorkClientApi<MonthData>(path, {cache: "no-store", signal});
		async function fetchMonth() {
			try {
				let result = await request();
				if (result.status === 401 && !signal.aborted) {
					const restored = await refreshWorkSession();
					if (restored.ok && restored.data?.authenticated && !signal.aborted) result = await request();
					if (result.status === 401 && !signal.aborted) {
						await router.replace("/work/login?returnUrl=" + encodeURIComponent(PATH));
						return;
					}
				}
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
	const detail = summary?.methods.find(item => item.method.id === selected) ?? summary?.methods[0];
	const dayRows = day ? summary?.days.get(day) ?? [] : [];
	const dayTotals = usage(dayRows);
	const dialogOpen = Boolean(form || day || mobileDetail && detail);
	useEffect(() => {
		const node = dialog.current;
		if (!node) return;
		if (dialogOpen && !node.open) node.showModal();
		else if (!dialogOpen && node.open) node.close();
	}, [dialogOpen]);
	const close = () => {setDay(null); setMobileDetail(false); setForm(null); setFormError("");};
	const save: SaveLedger = async (suffix, method, body, nextMonth) => {
		if (lock.current) return;
		lock.current = true;
		setSaving(true); setFormError("");
		try {
			const request = () => requestWorkClientApi("/api/work/household" + suffix, {method, body, cache: "no-store"});
			let result = await request();
			if (result.status === 401) {
				const session = await refreshWorkSession();
				if (session.ok && session.data?.authenticated) result = await request();
				if (result.status === 401) {
					await router.replace("/work/login?returnUrl=" + encodeURIComponent(PATH));
					return;
				}
			}
			if (!result.ok) {
				setFormError(result.status >= 500 ? "저장하지 못했습니다. 잠시 후 다시 시도해 주세요." : result.message || "입력 내용을 확인해 주세요.");
				return;
			}
			close();
			setNotice("저장했습니다.");
			setFailure("");
			if (nextMonth && nextMonth !== month) {setData(null); setMonth(nextMonth);}
			else setReload(value => value + 1);
		} finally {
			lock.current = false; setSaving(false);
		}
	};
	function changeMonth(offset: number) {
		const next = moveMonth(month, offset);
		if (next === month) return;
		close(); setNotice(""); setFailure(""); setData(null); setSelected(null); setMonth(next);
	}
	const cashDetail = current && detail && <>
		<div className={s.calHeader}><h2>{detail.method.name}</h2>
			<button type="button" className={s.secondary} onClick={() => {setFormError(""); setForm({mode: "method", id: detail.method.id});}}>설정 수정</button></div>
		<p className={s.muted}>실제 출금 {won(detail.expense)} · 입금 {won(detail.income)}</p>
		<Records rows={detail.cash} data={current} />
		{detail.bill.length > 0 && <section className={s.bill}>
			<h3>연결된 청구 상세</h3>
			<p className={s.muted}>청구 건은 위의 실제 입출금 합계에 다시 더하지 않습니다.</p>
			<Records rows={detail.bill} data={current} />
		</section>}
	</>;

	return <>
		<Head><title>가계부</title><meta name="robots" content="noindex,nofollow" /></Head>
		<div className={s.page}><main className={s.shell}>
			<header className={s.hero}>
				<div><Link href="/" className={s.home}>‹ 메인 메뉴</Link>
					<h1>가계부</h1><p>돈이 나간 날과 사용한 날을 따로 살펴보세요.</p></div>
				<div className={s.month} aria-label="조회 월">
					<button type="button" aria-label="이전 달" onClick={() => changeMonth(-1)}>‹</button>
					<time dateTime={monthLabel(month).replace(".", "-")} aria-live="polite">{monthLabel(month)}</time>
					<button type="button" aria-label="다음 달" onClick={() => changeMonth(1)}>›</button>
				</div>
			</header>
			<nav aria-label="가계부 보기" className={s.tabs}>
				<button type="button" aria-pressed={tab === "cash"} onClick={() => {close(); setTab("cash");}}>월별 입출금 내역</button>
				<button type="button" aria-pressed={tab === "usage"} onClick={() => {close(); setTab("usage");}}>월별 사용 내역</button>
			</nav>
			{current && <div className={s.actions}>
				<button type="button" className={s.secondary} onClick={() => {close(); setForm({mode: "method"});}}>카드·결제수단 등록</button>
				<button type="button" className={s.primary} onClick={() => {close(); setForm({mode: "entry", kind: "EXPENSE"});}}>+ 내역 등록</button>
				{notice && <span role="status" className={s.income}>{notice}</span>}
			</div>}
			{failure ? <div className={s.notice} role="alert">{failure} <button type="button" onClick={() => {setFailure(""); setReload(x => x + 1);}}>다시 시도</button></div>
				: !current || !summary ? <p role="status" className={s.notice}>내역을 불러오는 중…</p>
				: tab === "cash" ? <>
					<div className={s.metrics}>
						<Metric label="실제 출금" amount={summary.monthlyCash.expense} className={s.expense} />
						<Metric label="실제 입금" amount={summary.monthlyCash.income} className={s.income} />
						<Metric label="미납 청구 예정" amount={summary.monthlyCash.pending} />
					</div>
					<div className={s.split}>
						<section className={s.panel}><h2>결제수단별 내역</h2><p className={s.muted}>결제수단을 선택하면 상세 내역을 볼 수 있어요.</p>
						{summary.methods.length === 0 ? <p className={s.empty}>등록된 결제수단이 없습니다.</p> : <ul className={s.methods}>
							{summary.methods.map(item => <li key={item.method.id}>
								<button type="button" aria-pressed={detail?.method.id === item.method.id} onClick={() => {
									setSelected(item.method.id);
									if (window.matchMedia("(max-width: 760px)").matches) setMobileDetail(true);
								}}>
									<span><strong>{item.method.name}</strong><small>{METHOD[item.method.type] ?? item.method.type}
									{item.method.paymentDay ? " · 약정 " + item.method.paymentDay + "일" : ""}</small></span>
									<span className={s.methodTotals}><strong className={s.expense}>출금 {won(item.expense)}</strong>
									<small className={s.income}>입금 {won(item.income)}</small>
									{item.pending > 0 && <small>청구 예정 {won(item.pending)}</small>}</span>
									<span aria-hidden="true">›</span>
								</button>
							</li>)}
						</ul>}</section>
						<section className={s.detail} aria-label="선택한 결제수단 상세">
							{cashDetail ?? <p className={s.empty}>결제수단 상세가 여기에 표시됩니다.</p>}
						</section>
					</div>
				</> : <>
					<div className={s.metrics}>
						<Metric label="이번 달 총 사용" amount={summary.monthlyUsage.expense} className={s.expense} />
						<Metric label="이번 달 총 입금" amount={summary.monthlyUsage.income} className={s.income} />
					</div>
					<section className={s.panel}><div className={s.calHeader}><h2>사용 달력</h2><p className={s.muted}><span className={s.expense}>− 사용</span> · <span className={s.income}>+ 입금</span> · 원</p></div>
						<div className={s.grid}>
							{DOW.map(label => <div key={label} className={s.weekday}>{label}</div>)}
							{calendar(month).map((date, index) => {
								if (!date) return <div key={"blank" + index} className={s.blank} aria-hidden="true" />;
								const rows = summary.days.get(date) ?? [];
								const value = usage(rows);
								const hasExpense = rows.some(row => row.type !== "INCOME");
								const hasIncome = rows.some(row => row.type === "INCOME");
								return <button type="button" key={date} className={s.date} title={date + " · 사용 " + won(value.expense) + " · 입금 " + won(value.income)}
									aria-label={date + " 내역, 사용 " + won(value.expense) + ", 입금 " + won(value.income)}
									onClick={() => setDay(date)}>
									<strong>{Number(date.slice(-2))}</strong>
									{hasExpense && <span className={s.expense}>{value.expense < 0 ? "+" : "−"}{number(Math.abs(value.expense))}</span>}
									{hasIncome && <span className={s.income}>+{number(value.income)}</span>}
								</button>;
							})}
						</div>
					</section>
				</>}
			<dialog ref={dialog} onCancel={event => {event.preventDefault(); if (!saving) close();}} className={s.modal} aria-labelledby="ledger-modal-title"
				onClick={event => {if (event.target === event.currentTarget && !saving) close();}}>
				<div className={s.modalBody}>
					<div className={s.modalHeader}><h2 id="ledger-modal-title">{form?.mode === "method" ? (form.id ? "결제수단 설정 수정" : "카드·결제수단 등록")
						: form?.mode === "entry" ? "내역 등록" : day ? day.replaceAll("-", ".") + " 상세 내역" : "결제수단 상세"}</h2>
					<button type="button" aria-label="상세 닫기" disabled={saving} onClick={close}>×</button></div>
					{form?.mode === "method" && current ? <MethodForm key={form.id ?? "new"} method={current.methods.find(item => item.id === form.id)} nextOrder={Math.min(2147483647, 1 + Math.max(0, ...current.methods.map(item => item.displayOrder ?? 0)))} busy={saving} error={formError} save={save} />
						: form?.mode === "entry" && current ? <EntryForm data={current} day={form.date} methodId={form.id} kind={form.kind} busy={saving} error={formError} save={save} />
						: day && current ? <><div className={s.calHeader}><p className={s.muted}>사용 {won(dayTotals.expense)} · 입금 {won(dayTotals.income)}</p>
							<button type="button" className={s.secondary} onClick={() => {setFormError("");setForm({mode: "entry", date: day, kind: "EXPENSE"});}}>이 날짜에 등록</button></div>
							<Records rows={dayRows} data={current} names /></> : cashDetail}
				</div>
			</dialog>
		</main></div>
	</>;
}
