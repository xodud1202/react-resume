import {useEffect, useRef, useState, type ChangeEvent, type FormEvent} from "react";
import {issuerLabels, methodLabel, monthLabel, sortMethods, type Entry, type Method, type MonthData, type PendingNotice} from "./month";
import s from "./Household.module.css";

const METHOD_NAMES = {CREDIT: "신용카드", CHECK: "체크카드", HIPASS: "후불 하이패스", LEGACY_TRANSFER: "계좌이체", BANK: "은행 계좌", WALLET: "전자지갑", CASH: "현금"};
const ENTRY_NAMES = {EXPENSE: "사용·지출", REFUND: "환불", INCOME: "입금", CARD_PAYMENT: "카드 대금 납부", TRANSFER: "내 돈 이동"};
const MAX_AMOUNT = 999999999999999;
export const groupWon = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const ungroupWon = (text: string) => text.replace(/[,\s]/g, "");
export const ledgerToday = () => new Intl.DateTimeFormat("sv-SE", {
	timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
}).format(new Date());
const value = (data: FormData, field: string) => String(data.get(field) ?? "");
export type SaveLedger = (suffix: string, method: "POST" | "PUT" | "PATCH", body: object, nextMonth?: string) => Promise<void>;
interface State { busy: boolean; error: string; save: SaveLedger }

export function MethodForm({method, nextOrder, busy, error, save, notice}: State & {method?: Method; nextOrder: number; notice?: PendingNotice}) {
	const isBankNotice = notice?.methodKind === "BANK" || notice?.issuerCode?.endsWith("_BANK");
	const [type, setType] = useState(method?.type ?? (isBankNotice ? "BANK" : "CREDIT"));
	const [issuer, setIssuer] = useState(method?.issuerCode ?? notice?.issuerCode ?? "");
	const [suffix, setSuffix] = useState(method?.last4 ?? notice?.last4 ?? "");
	const masked = ["BANK","CREDIT","CHECK","HIPASS","WALLET"].includes(type);
	const [checkBilling, setCheckBilling] = useState(Boolean(method?.cutoffDay && method?.paymentDay));
	const canSetBilling = ["CREDIT","HIPASS","CHECK"].includes(type);
	const needsBilling = canSetBilling && checkBilling;
	function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const data = new FormData(event.currentTarget);
		void save(method ? "/methods/" + method.id : "/methods", method ? "PUT" : "POST", {
			name: value(data, "name"), type, displayOrder: Number(value(data, "displayOrder")),
			issuerCode: masked ? issuer || null : null, last4: masked ? suffix || null : null,
			paymentDay: needsBilling ? Number(value(data, "paymentDay")) : null,
			cutoffDay: needsBilling ? Number(value(data, "cutoffDay")) : null,
			monthsBefore: needsBilling ? Number(value(data, "monthsBefore")) : null,
		});
	}
	return <form className={s.form} onSubmit={submit}>
		<label>별칭<input name="name" placeholder="예: 국민 생활비 통장" maxLength={100} required defaultValue={method?.name} /></label>
		<label>결제수단 종류<select name="type" value={type} disabled={Boolean(method)} onChange={event => {setType(event.target.value);setIssuer("");setSuffix("");}}>
			{Object.entries(METHOD_NAMES).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
		</select></label>
		{masked && <div className={s.formRow}>
			<label>금융사<select value={issuer} onChange={event => setIssuer(event.target.value)}>
				<option value="">미지정</option>
				{issuer && !(issuer in issuerLabels) && <option value={issuer}>{issuer}</option>}
				{Object.entries(issuerLabels).filter(([key]) => type === "BANK" ? key.endsWith("_BANK") : type === "WALLET" || key.endsWith("_CARD"))
					.map(([key,label]) => <option key={key} value={key}>{label}</option>)}
			</select></label>
			<label>알림에 보이는 끝자리<input aria-describedby="masked-note" value={suffix} pattern={type === "BANK" ? "[0-9]{3,4}" : "[0-9]{4}"}
				inputMode="numeric" maxLength={4} placeholder={type === "BANK" ? "3~4자리" : "4자리"} onChange={event => setSuffix(event.target.value.replace(/\D/g,"").slice(0,4))} /></label>
		</div>}
		{masked && <p id="masked-note" className={s.muted}>전체 번호 대신 알림에 보이는 끝자리만 입력하세요.</p>}
		<label>표시 순서<input name="displayOrder" type="number" min={0} max={2147483647} step={1} required defaultValue={method?.displayOrder ?? nextOrder} /></label>
		{canSetBilling && <label className={s.check}><input type="checkbox" checked={checkBilling} onChange={event => setCheckBilling(event.target.checked)} />{type === "CHECK" ? "후불 청구되는 체크카드" : "카드 청구 주기 설정"}</label>}
		{needsBilling && <fieldset>
			<legend>카드 청구 설정</legend>
			<div className={s.formRow}>
				<label>결제일<input name="paymentDay" type="number" min={1} max={31} required defaultValue={method?.paymentDay ?? undefined} placeholder="예: 16" /></label>
				<label>사용 마감일<input name="cutoffDay" type="number" min={1} max={31} required defaultValue={method?.cutoffDay ?? undefined} placeholder="예: 2" /></label>
			</div>
			<label>마감일이 속한 달<select name="monthsBefore" defaultValue={method?.monthsBefore ?? 0}>
				<option value="0">청구월과 같은 달</option><option value="1">청구월의 전달</option>
			</select></label>
		</fieldset>}
		{error && <p role="alert" className={s.formError}>{error}</p>}
		<button className={s.primary} type="submit" disabled={busy}>{busy ? "저장 중…" : "결제수단 저장"}</button>
	</form>;
}

export function FundingForm({method, methods, busy, error, save}: State & {method: Method; methods: Method[]}) {
	const banks = sortMethods(methods).filter(item => item.type === "BANK" && item.activeYn !== "N");
	const [bank, setBank] = useState(String(method.defaultFundingMethodId ?? ""));
	const [applyToExisting, setApply] = useState(false);
	const hasBank = banks.some(item => String(item.id) === bank);
	return <form className={s.form} onSubmit={event => {
		event.preventDefault();
		if (busy || (bank !== "" && !hasBank)) return;
		void save("/methods/" + method.id + "/default-funding", "PATCH", {fundingMethodId: bank || null, applyToExisting: hasBank && applyToExisting});
	}}>
		<label>기본 출금 계좌<select value={bank} onChange={event => setBank(event.target.value)}>
			<option value="">지정하지 않음</option>
			{bank && !hasBank && <option value={bank} disabled>현재 사용할 수 없는 계좌</option>}
			{banks.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
		</select></label>
		{banks.length === 0 && <p className={s.muted}>카드·결제수단 등록에서 은행 계좌를 먼저 추가해 주세요.</p>}
		<label className={s.check}><input type="checkbox" checked={hasBank && applyToExisting} disabled={!hasBank}
			onChange={event => setApply(event.target.checked)} />기존 미지정 내역에도 적용</label>
		{error && <p role="alert" className={s.formError}>{error}</p>}
		<button className={s.primary} type="submit" disabled={busy || (bank !== "" && !hasBank)}>{busy ? "저장 중…" : "기본 출금 계좌 저장"}</button>
	</form>;
}

export function EntryForm({data, day, methodId, kind, entry, busy, error, save, removeEntry}: State & {
	data: MonthData; day?: string; methodId?: number; kind: keyof typeof ENTRY_NAMES; entry?: Entry; removeEntry: (entry: Entry) => Promise<void>;
}) {
	const [type, setType] = useState<keyof typeof ENTRY_NAMES>(entry?.type ?? kind);
	const [confirmDelete, setConfirmDelete] = useState(false);
	const cancelDelete = useRef<HTMLButtonElement>(null);
	useEffect(() => {if (confirmDelete) cancelDelete.current?.focus();}, [confirmDelete]);
	const [amountText, setAmountText] = useState(() => entry ? groupWon(String(entry.amount)) : "");
	const isPurchase = type === "EXPENSE" || type === "REFUND";
	const methods = sortMethods(data.methods).filter(item => {
		if (item.id === entry?.methodId && type === entry.type) return true;
		return item.activeYn !== "N" && (type !== "TRANSFER" || ["BANK","WALLET","CASH"].includes(item.type)) && (type !== "CARD_PAYMENT"
			|| ["CREDIT","HIPASS"].includes(item.type) || item.type === "CHECK" && item.paymentDay != null);
	});
	const initialMethod = entry?.methodId ?? methodId;
	const [pickedMethod, setPickedMethod] = useState(String(initialMethod ?? ""));
	const [pickedFunding, setPickedFunding] = useState(entry ? String(entry.fromMethodId ?? "") : "default");
	const [toMethod, setToMethod] = useState(String(entry?.toMethodId ?? ""));
	const [fundingChanged, setFundingChanged] = useState(false);
	const picked = methods.find(item => String(item.id) === pickedMethod);
	const hasFunding = type === "CARD_PAYMENT" || Boolean(picked?.type === "CHECK" && isPurchase && !picked.paymentDay);
	const hasCashDate = type === "INCOME" || type === "CARD_PAYMENT" || Boolean(isPurchase && picked && !["CREDIT","HIPASS"].includes(picked.type) && !(picked.type === "CHECK" && picked.paymentDay));
	const current = ledgerToday();
	const chosenMonth = data.month.slice(0, 4) + "-" + data.month.slice(4);
	function changeAmount(event: ChangeEvent<HTMLInputElement>) {
		const input = event.currentTarget;
		const raw = input.value;
		const previousDigits = ungroupWon(amountText);
		let digits = ungroupWon(raw);
		let leftDigits = raw.slice(0, input.selectionStart ?? raw.length).replace(/\D/g, "").length;

		if (!/^\d*$/.test(digits) || digits.length > String(MAX_AMOUNT).length) {
			digits = previousDigits;
			leftDigits = Math.min(leftDigits, digits.length);
		} else if (raw !== amountText && digits === previousDigits) {
			// 쉼표만 지워졌다면 삭제 방향의 숫자를 지워 같은 위치에서 막히지 않게 한다.
			const inputType = (event.nativeEvent as InputEvent).inputType;
			if (inputType === "deleteContentBackward" && leftDigits > 0) {
				digits = digits.slice(0, leftDigits - 1) + digits.slice(leftDigits);
				leftDigits--;
			} else if (inputType === "deleteContentForward") {
				digits = digits.slice(0, leftDigits) + digits.slice(leftDigits + 1);
			}
		}

		const display = groupWon(digits);
		let caret = 0;
		for (let remaining = leftDigits; remaining > 0 && caret < display.length; caret++) {
			if (display[caret] !== ",") remaining--;
		}
		// React 값 반영 전에 표시와 커서를 함께 맞춰 중간 숫자도 수정할 수 있게 한다.
		if (input.value !== display) {
			input.value = display;
			input.setSelectionRange(caret, caret);
		}
		setAmountText(display);
	}
	function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (confirmDelete || busy) return;
		const form = new FormData(event.currentTarget);
		const date = value(form, "date");
		const amount = Number(ungroupWon(value(form, "amount")));
		if (!Number.isSafeInteger(amount) || amount < 1 || amount > MAX_AMOUNT || (type === "TRANSFER" && (!toMethod || toMethod === pickedMethod))) return;
		void save(entry ? "/entries/" + entry.id : "/entries", entry ? "PUT" : "POST", {
			methodId: Number(value(form, "methodId")), type, date,
			description: value(form, "description"), amount,
			...(type === "TRANSFER" ? {toMethodId: Number(toMethod)} : {}),
			...(hasCashDate && value(form, "cashDate") ? {cashDate: value(form, "cashDate")} : {}),
			billMonth: type === "CARD_PAYMENT" ? value(form, "billMonth").replace("-", "") || null : null,
			categoryCode: isPurchase ? value(form, "categoryCode") : null,
						business: isPurchase && form.has("business"), memo: value(form, "memo"),
			...(hasFunding && (!entry || fundingChanged || entry.methodId !== Number(pickedMethod) || entry.type !== type)
				? {fromMethodId: pickedFunding !== "default" && pickedFunding ? Number(pickedFunding) : null, useDefaultFunding: pickedFunding === "default"} : {}),
		}, entry ? undefined : date.slice(0, 7).replace("-", ""));
	}
	return <form className={s.form} onSubmit={submit}>
		<div className={s.formRow}>
			<label>내역 종류<select value={type} onChange={event => {setType(event.target.value as keyof typeof ENTRY_NAMES); setPickedMethod(""); setToMethod(""); setPickedFunding("default"); setFundingChanged(true);}}>
				{Object.entries(ENTRY_NAMES).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
			</select></label>
			<label>{type === "CARD_PAYMENT" ? "거래일" : type === "INCOME" ? "입금일" : type === "REFUND" ? "환불일" : "사용일"}
				<input name="date" type="date" min="1000-01-01" max={current} required
					defaultValue={entry?.date ?? (day && day <= current ? day : chosenMonth >= current.slice(0, 7) ? current : chosenMonth + "-01")} />
			</label>
		</div>
		<label>{type === "TRANSFER" ? "출금 수단" : "결제수단"}<select name="methodId" key={type} required value={picked ? pickedMethod : ""} onChange={event => {setPickedMethod(event.target.value); if (event.target.value === toMethod) setToMethod(""); setPickedFunding("default"); setFundingChanged(true);}}>
			<option value="" disabled>선택해 주세요</option>
			{methods.map(item => <option key={item.id} value={item.id}>{methodLabel(item)}</option>)}
		</select></label>
		{type === "TRANSFER" && <label>입금 수단<select value={toMethod} required onChange={event => setToMethod(event.target.value)}>
			<option value="" disabled>선택해 주세요</option>
			{methods.filter(item => String(item.id) !== pickedMethod).map(item => <option key={item.id} value={item.id}>{methodLabel(item)}</option>)}
		</select></label>}
		{methods.length === 0 && <p className={s.muted}>{type === "CARD_PAYMENT" ? "등록된 후불 카드가 없습니다." : "등록된 결제수단이 없습니다."}</p>}
		{hasCashDate && <label>실제 입출금일 (선택)<input name="cashDate" type="date" min="1000-01-01" max={current}
			defaultValue={entry?.cashDate && entry.cashDate !== entry.date ? entry.cashDate : ""} /></label>}
		{type === "CARD_PAYMENT" && <label>납부 대상 청구월<input name="billMonth" type="month" min="1000-01" max="9999-12" defaultValue={entry?.billMonth ? monthLabel(entry.billMonth).replace(".", "-") : chosenMonth} /></label>}
				{hasFunding && <label>실제 출금 계좌<select value={pickedFunding} onChange={event => {setPickedFunding(event.target.value); setFundingChanged(true);}}>
			<option value="default">카드 기본값{picked?.defaultFundingMethodId ? " · " + (data.methods.find(item => item.id === picked.defaultFundingMethodId)?.name ?? "") : " · 미지정"}</option>
            <option value="">지정하지 않음</option>
            {sortMethods(data.methods).filter(item => item.type === "BANK" && (item.activeYn !== "N" || item.id === entry?.fromMethodId))
                .map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>}
        <label>내역 제목<input name="description" required maxLength={200} defaultValue={entry?.description} placeholder="예: 장보기" /></label>
		<label>금액 (원)<input name="amount" type="text" inputMode="numeric" required pattern="[0-9,]*[1-9][0-9,]*"
			placeholder="0" value={amountText} onChange={changeAmount} /></label>
		{isPurchase && <div className={s.formRow}>
			<label>카테고리<select name="categoryCode" defaultValue={entry?.categoryCode ?? ""}><option value="">미분류</option>
				{entry?.categoryCode && !(entry.categoryCode in data.categories) && <option value={entry.categoryCode}>{entry.categoryCode}</option>}
				{Object.entries(data.categories).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
			</select></label>
			<label className={s.check}><input type="checkbox" name="business" defaultChecked={entry?.businessYn === "Y"} />업무 지출</label>
		</div>}
		<label>메모<textarea name="memo" maxLength={500} rows={2} defaultValue={entry?.memo ?? ""} /></label>
		{error && <p role="alert" className={s.formError}>{error}</p>}
		{entry && confirmDelete ? <div className={s.deleteConfirm} role="group" aria-label="내역 삭제 확인">
			<p role="alert"><strong>{entry.description}</strong> ({groupWon(String(entry.amount))}원)을 삭제할까요? 삭제하면 되돌릴 수 없습니다.</p>
			<div className={s.formActions}>
				<button type="button" ref={cancelDelete} className={s.secondary} disabled={busy} onClick={() => setConfirmDelete(false)}>삭제 취소</button>
				<button type="button" className={s.danger} disabled={busy} onClick={() => void removeEntry(entry)}>{busy ? "삭제 중…" : "삭제 확정"}</button>
			</div>
		</div> : <div className={s.formActions}>
			{entry && <button type="button" className={s.danger} disabled={busy} onClick={() => setConfirmDelete(true)}>내역 삭제</button>}
			<button className={s.primary} type="submit" disabled={busy || methods.length === 0}>{busy ? "저장 중…" : entry ? "수정 저장" : "내역 저장"}</button>
		</div>}
	</form>;
}
