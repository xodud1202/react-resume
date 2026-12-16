import {useState, type FormEvent} from "react";
import {groupWon, ledgerToday, type SaveLedger} from "./HouseholdForms";
import {issuerLabels, methodLabel, type Entry, type MonthData, type PendingNotice} from "./month";
import s from "./Household.module.css";

const types: Record<Entry["type"],string> = {EXPENSE:"사용·지출", INCOME:"입금", REFUND:"환불", TRANSFER:"내 돈 이동", CARD_PAYMENT:"카드 대금"};
const accountTypes = ["BANK","WALLET","CASH"];
const cardTypes = ["CREDIT","CHECK","HIPASS"];
const reasons: Record<string,string> = {
	NO_MATCH:"연결할 수단 없음", AMBIGUOUS:"분류 확인 필요", MULTIPLE_MATCHES:"같은 끝자리의 수단이 여러 개예요.",
	UNSUPPORTED:"알림 형식 확인 필요", INCOMPLETE:"누락된 항목 확인 필요", DUPLICATE_CANDIDATE:"중복 여부 확인 필요",
};
const issuer = (notice: PendingNotice) => notice.issuerCode ? issuerLabels[notice.issuerCode] ?? notice.issuerCode : "금융사 미확인";
const stamped = (notice: PendingNotice) => [notice.date, issuer(notice), notice.last4 ? "•••" + notice.last4 : null].filter(Boolean).join(" · ");

export function ReviewQueue({pending, open}: {pending: PendingNotice[]; open: (notice: PendingNotice) => void}) {
	return pending.length === 0 ? <p className={s.empty}>확인할 알림이 없어요.</p> :
		<ul className={s.transactionRows} aria-label="확인할 알림">{pending.map(notice => <li key={notice.id}>
			<button className={s.transactionRow} type="button" onClick={() => open(notice)}>
				<span className={s.transactionMain}>
					<strong className={s.transactionTitle}>{notice.title || "거래 알림"}</strong>
					<span className={s.transactionMeta}>{stamped(notice)} · {reasons[notice.reason ?? ""] ?? "등록 전 확인"}</span>
				</span>
				<span className={s.transactionAmount}>{notice.amount == null ? "금액 미확인" : groupWon(String(notice.amount)) + "원"}</span>
			</button>
		</li>)}</ul>;
}

export function ReviewForm({notice,data,busy,error,save,registerMethod,editMethod}: {
	notice:PendingNotice; data:MonthData; busy:boolean; error:string; save:SaveLedger; registerMethod:()=>void; editMethod:(id:number)=>void;
}) {
	const explicitType = ["EXPENSE","INCOME","REFUND"].includes(notice.type) ? notice.type as Entry["type"] : "";
	const [type,setType] = useState<Entry["type"] | "">(explicitType);
	const [methodId,setMethodId] = useState("");
	const [toMethodId,setToMethodId] = useState("");
	const [fromMethodId,setFromMethodId] = useState("");
	const [amount,setAmount] = useState(notice.amount == null ? "" : groupWon(String(notice.amount)));
	const [existingEntryId,setExistingEntryId] = useState("");
	const [remember,setRemember] = useState(false);
	const [bindHint,setBindHint] = useState(false);
	const [confirmIgnore,setConfirmIgnore] = useState(false);
	const mutationRoute = "/imports/" + notice.id + "/resolve";
	const activeMethods = data.methods.filter(method => method.activeYn !== "N");
	const isBankNotice = notice.methodKind === "BANK" || notice.issuerCode?.endsWith("_BANK");
	const methods = activeMethods.filter(method =>
		type === "CARD_PAYMENT" ? cardTypes.includes(method.type) :
			(type === "TRANSFER" || isBankNotice) ? accountTypes.includes(method.type) : true);
	const selected = methods.find(method => String(method.id) === methodId);
	const parsedAmount = Number(amount.replaceAll(",",""));
	const sameBinding = selected && selected.issuerCode === notice.issuerCode && selected.last4 === notice.last4;
	const compatibleKind = selected && (isBankNotice ? ["BANK","WALLET"].includes(selected.type) : cardTypes.includes(selected.type));
	const canBind = Boolean(compatibleKind && selected && ["EXPENSE","INCOME","REFUND"].includes(type) && notice.issuerCode && notice.last4 && !sameBinding &&
		(!selected.issuerCode || selected.issuerCode === notice.issuerCode) && (!selected.last4 || selected.last4 === notice.last4) &&
		!activeMethods.some(other => other.id !== selected.id && other.issuerCode === notice.issuerCode && other.last4 === notice.last4 &&
			(isBankNotice ? ["BANK","WALLET"].includes(other.type) : cardTypes.includes(other.type))));
	const canRemember = Boolean(isBankNotice && notice.last4 && notice.title && (type === "EXPENSE" || type === "INCOME") && selected && sameBinding);
	const transferDestination = type === "TRANSFER" ? toMethodId : null;
	const fundingSource = type === "CARD_PAYMENT" ? fromMethodId : null;
	const candidates = type ? data.entries.filter(entry => String(entry.methodId) === methodId && entry.type === type && entry.date === notice.date && entry.amount === notice.amount && entry.amount === parsedAmount) : [];
	const attaching = candidates.some(entry => String(entry.id) === existingEntryId);
	const canSubmit = Boolean(type && selected && Number.isSafeInteger(parsedAmount) && parsedAmount > 0 && parsedAmount <= 999999999999999 &&
		(type !== "TRANSFER" || toMethodId && toMethodId !== methodId) && (type !== "CARD_PAYMENT" || fromMethodId));

	function submit(event:FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (busy || !canSubmit || confirmIgnore) return;
		const form = new FormData(event.currentTarget);
		const value = (name:string) => String(form.get(name) ?? "").trim();
		void save(mutationRoute,"POST",{
			methodId, reviewedType:type, date:value("date"), title:value("title"), amount:parsedAmount, category:value("category") || null,
			toMethodId:transferDestination, fromMethodId:fundingSource, memo:value("memo") || null, business:form.has("business"),
			billMonth:type === "CARD_PAYMENT" && value("billMonth") ? value("billMonth").replace("-","") : null,
			cashDate:type !== "TRANSFER" ? value("cashDate") || null : null, existingEntryId:attaching ? existingEntryId : null, remember:!attaching && canRemember && remember, bindHint:!attaching && canBind && bindHint,
		});
	}
	return <form className={s.form} onSubmit={submit}>
		<p className={s.muted}>{stamped(notice)} · {reasons[notice.reason ?? ""] ?? "알림 확인"}</p>
		<div className={s.formRow}>
			<label>거래 종류<select value={type} required onChange={event => {
				setType(event.target.value as Entry["type"] | ""); setMethodId(""); setToMethodId(""); setFromMethodId(""); setExistingEntryId(""); setRemember(false); setBindHint(false);
			}}><option value="">선택해 주세요</option>{Object.entries(types).map(([value,label]) =>
				<option key={value} value={value}>{label}</option>)}</select></label>
			<label>거래 날짜<input name="date" type="date" required min="1000-01-01" max={ledgerToday()} defaultValue={notice.date ?? ledgerToday()} /></label>
		</div>
		<label>{type === "TRANSFER" ? "출금 수단" : type === "CARD_PAYMENT" ? "납부 카드" : "계좌·카드"}<select value={methodId} required onChange={event => {
			setMethodId(event.target.value); setExistingEntryId(""); setRemember(false); setBindHint(false);
			if (event.target.value === toMethodId) setToMethodId("");
		}}><option value="">선택해 주세요</option>{methods.map(method => <option value={method.id} key={method.id}>{methodLabel(method)}</option>)}</select></label>
		<div className={s.formActions}>
			<button type="button" className={s.secondary} disabled={busy} onClick={registerMethod}>새 수단 등록</button>
			{selected && <button type="button" className={s.secondary} disabled={busy} onClick={() => editMethod(selected.id)}>선택 수단의 연결 정보 수정</button>}
		</div>
		{type === "TRANSFER" && <label>입금 수단<select value={toMethodId} required onChange={event => setToMethodId(event.target.value)}>
			<option value="">선택해 주세요</option>{activeMethods.filter(method => accountTypes.includes(method.type) && String(method.id) !== methodId)
				.map(method => <option value={method.id} key={method.id}>{methodLabel(method)}</option>)}
		</select></label>}
		{type === "CARD_PAYMENT" && <label>실제 출금 계좌<select value={fromMethodId} required onChange={event => setFromMethodId(event.target.value)}>
			<option value="">선택해 주세요</option>{activeMethods.filter(method => method.type === "BANK")
				.map(method => <option value={method.id} key={method.id}>{methodLabel(method)}</option>)}
		</select></label>}
		<div className={s.formRow}>
			<label>거래 상대·제목<input name="title" maxLength={200} required defaultValue={notice.title ?? ""} /></label>
			<label>금액 (원)<input name="amount" value={amount} inputMode="numeric" required onChange={event =>
				setAmount(groupWon(event.target.value.replace(/\D/g,"").slice(0,15)))} /></label>
		</div>
		{type === "CARD_PAYMENT" && <label>납부 대상 청구월<input name="billMonth" type="month" defaultValue={notice.date?.slice(0,7) ?? ledgerToday().slice(0,7)} required /></label>}
		{type && type !== "TRANSFER" && <label>실제 입출금일 (선택)<input name="cashDate" type="date" min="1000-01-01" max={ledgerToday()} /></label>}
		{(type === "EXPENSE" || type === "INCOME" || type === "REFUND") && <label>카테고리<select name="category" defaultValue="">
			<option value="">미분류</option>{Object.entries(data.categories).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
		</select></label>}
		{(type === "EXPENSE" || type === "REFUND") && <label className={s.check}><input name="business" type="checkbox" />업무 지출</label>}
		<label>메모<textarea name="memo" maxLength={500} rows={2} /></label>
		{candidates.length > 0 && <label>이미 등록한 내역과 연결<select value={existingEntryId} onChange={event => setExistingEntryId(event.target.value)}>
			<option value="">새 거래로 등록</option>{candidates.map(entry => <option key={entry.id} value={entry.id}>{entry.description} · {groupWon(String(entry.amount))}원</option>)}
		</select></label>}
		{canBind && !attaching && <label className={s.check}><input type="checkbox" checked={bindHint} onChange={event => setBindHint(event.target.checked)} />이 금융사와 끝자리를 선택한 수단에 연결</label>}
		{canRemember && !attaching && <label className={s.check}><input type="checkbox" checked={remember} onChange={event => setRemember(event.target.checked)} />같은 계좌와 거래 상대의 알림은 다음부터 자동 등록</label>}
		{error && <p className={s.formError} role="alert">{error}</p>}
		{confirmIgnore ? <div className={s.deleteConfirm}>
			<p>이 알림은 거래로 등록하지 않을까요?</p>
			<div className={s.formActions}>
				<button type="button" className={s.secondary} disabled={busy} onClick={() => setConfirmIgnore(false)}>돌아가기</button>
				<button type="button" className={s.danger} disabled={busy} onClick={() => void save(mutationRoute,"POST",{reviewedType:"IGNORE"})}>제외 확정</button>
			</div>
		</div> : <div className={s.formActions}>
			<button type="button" className={s.secondary} disabled={busy} onClick={() => setConfirmIgnore(true)}>제외</button>
			<button type="submit" className={s.primary} disabled={busy || !canSubmit}>{busy ? "처리 중…" : "거래 등록"}</button>
		</div>}
	</form>;
}
