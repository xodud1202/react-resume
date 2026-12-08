import {useState, type FormEvent} from "react";
import {sortMethods, type Method, type MonthData} from "./month";
import s from "./Household.module.css";

const METHOD_NAMES = {CREDIT: "신용카드", CHECK: "체크카드", HIPASS: "후불 하이패스", TRANSFER: "계좌이체", CASH: "현금"};
const ENTRY_NAMES = {EXPENSE: "사용·지출", REFUND: "환불", INCOME: "입금", CARD_PAYMENT: "카드 대금 납부"};
const today = () => new Intl.DateTimeFormat("sv-SE", {
	timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
}).format(new Date());
const value = (data: FormData, field: string) => String(data.get(field) ?? "");
export type SaveLedger = (suffix: string, method: "POST" | "PUT", body: object, nextMonth?: string) => Promise<void>;
interface State { busy: boolean; error: string; save: SaveLedger }

export function MethodForm({method, nextOrder, busy, error, save}: State & {method?: Method; nextOrder: number}) {
	const [type, setType] = useState(method?.type ?? "CREDIT");
	const [checkBilling, setCheckBilling] = useState(Boolean(method?.cutoffDay && method?.paymentDay));
	const needsBilling = type === "CREDIT" || type === "HIPASS" || type === "CHECK" && checkBilling;
	function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const data = new FormData(event.currentTarget);
		void save(method ? "/methods/" + method.id : "/methods", method ? "PUT" : "POST", {
			name: value(data, "name"), type, displayOrder: Number(value(data, "displayOrder")),
			paymentDay: needsBilling ? Number(value(data, "paymentDay")) : null,
			cutoffDay: needsBilling ? Number(value(data, "cutoffDay")) : null,
			monthsBefore: needsBilling ? Number(value(data, "monthsBefore")) : null,
		});
	}
	return <form className={s.form} onSubmit={submit}>
		<label>이름<input name="name" placeholder="예: 국민와우신용카드" maxLength={100} required defaultValue={method?.name} /></label>
		<label>결제수단 종류<select name="type" value={type} disabled={Boolean(method)} onChange={event => setType(event.target.value)}>
			{Object.entries(METHOD_NAMES).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
		</select></label>
		<label>표시 순서<input name="displayOrder" type="number" min={0} max={2147483647} step={1} required defaultValue={method?.displayOrder ?? nextOrder} /><span className={s.muted}>작은 숫자부터 표시됩니다.</span></label>
		{type === "CHECK" && <label className={s.check}><input type="checkbox" checked={checkBilling} onChange={event => setCheckBilling(event.target.checked)} />후불 청구되는 체크카드</label>}
		{needsBilling && <fieldset>
			<legend>카드 청구 설정</legend>
			<div className={s.formRow}>
				<label>결제일<input name="paymentDay" type="number" min={1} max={31} required defaultValue={method?.paymentDay ?? undefined} placeholder="예: 16" /></label>
				<label>사용 마감일<input name="cutoffDay" type="number" min={1} max={31} required defaultValue={method?.cutoffDay ?? undefined} placeholder="예: 2" /></label>
			</div>
			<label>마감일이 속한 달<select name="monthsBefore" defaultValue={method?.monthsBefore ?? 0}>
				<option value="0">청구월과 같은 달</option><option value="1">청구월의 전달</option>
			</select></label>
			<p className={s.muted}>예: 12월 2일까지 사용한 금액을 12월 16일에 내면 마감일 2일, 청구월과 같은 달, 결제일 16일입니다. 설정을 수정해도 이미 저장된 청구월은 그대로 유지됩니다.</p>
		</fieldset>}
		{error && <p role="alert" className={s.formError}>{error}</p>}
		<button className={s.primary} type="submit" disabled={busy}>{busy ? "저장 중…" : "결제수단 저장"}</button>
	</form>;
}

export function EntryForm({data, day, methodId, kind, busy, error, save}: State & {
	data: MonthData; day?: string; methodId?: number; kind: keyof typeof ENTRY_NAMES;
}) {
	const [type, setType] = useState<keyof typeof ENTRY_NAMES>(kind);
	const isPurchase = type === "EXPENSE" || type === "REFUND";
	const active = sortMethods(data.methods).filter(item => item.activeYn !== "N");
	const methods = type === "CARD_PAYMENT" ? active.filter(item => item.paymentDay != null && item.cutoffDay != null && item.monthsBefore != null) : active;
	const current = today();
	const chosenMonth = data.month.slice(0, 4) + "-" + data.month.slice(4);
	function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const form = new FormData(event.currentTarget);
		const date = value(form, "date");
		void save("/entries", "POST", {
			methodId: Number(value(form, "methodId")), type, date,
			description: value(form, "description"), amount: Number(value(form, "amount")),
			billMonth: type === "CARD_PAYMENT" ? value(form, "billMonth").replace("-", "") : null,
			categoryCode: isPurchase ? value(form, "categoryCode") : null,
			business: isPurchase && form.has("business"), memo: value(form, "memo"),
		}, date.slice(0, 7).replace("-", ""));
	}
	return <form className={s.form} onSubmit={submit}>
		<div className={s.formRow}>
			<label>내역 종류<select value={type} onChange={event => setType(event.target.value as keyof typeof ENTRY_NAMES)}>
				{Object.entries(ENTRY_NAMES).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
			</select></label>
			<label>{type === "CARD_PAYMENT" ? "실제 출금일" : type === "INCOME" ? "입금일" : type === "REFUND" ? "환불일" : "사용일"}
				<input name="date" type="date" min="1000-01-01" max={current} required
					defaultValue={day && day <= current ? day : chosenMonth === current.slice(0, 7) || chosenMonth > current.slice(0, 7) ? current : chosenMonth + "-01"} />
			</label>
		</div>
		<label>결제수단<select name="methodId" key={type} required defaultValue={methods.some(item => item.id === methodId) ? methodId : ""}>
			<option value="" disabled>선택해 주세요</option>
			{methods.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
		</select></label>
		{methods.length === 0 && <p className={s.muted}>{type === "CARD_PAYMENT" ? "청구 설정을 등록한 카드가 필요합니다." : "결제수단을 먼저 등록해 주세요."}</p>}
		{type === "CARD_PAYMENT" && <label>납부 대상 청구월<input name="billMonth" type="month" min="1000-01" max="9999-12" defaultValue={chosenMonth} required /></label>}
		<label>내역 제목<input name="description" required maxLength={200} placeholder="예: 장보기" /></label>
		<label>금액 (원)<input name="amount" type="number" inputMode="numeric" required min={1} max={999999999999999} step={1} placeholder="0" /></label>
		{isPurchase && <div className={s.formRow}>
			<label>카테고리<select name="categoryCode"><option value="">미분류</option>
				{Object.entries(data.categories).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
			</select></label>
			<label className={s.check}><input type="checkbox" name="business" />업무 지출</label>
		</div>}
		<label>메모<textarea name="memo" maxLength={500} rows={2} /></label>
		{isPurchase && <p className={s.muted}>후불 카드의 청구월은 사용일과 카드 설정으로 자동 계산합니다.</p>}
		{error && <p role="alert" className={s.formError}>{error}</p>}
		<button className={s.primary} type="submit" disabled={busy || methods.length === 0}>{busy ? "저장 중…" : "내역 저장"}</button>
	</form>;
}
