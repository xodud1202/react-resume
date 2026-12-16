import {useMemo, useState} from "react";
import {groupDetailByDate, groupDetailByMethod, groupUsageDetails, methodLabel, type Entry, type MonthData} from "./month";
import s from "./Household.module.css";

type Props = {rows: Entry[]; data: MonthData; onEdit: (entry: Entry) => void; hideCategory?: boolean; cashMethodId?: number};
const weekday = new Intl.DateTimeFormat("ko-KR", {weekday: "short", timeZone: "UTC"});
const formatAmount = (value: number) => value.toLocaleString("ko-KR") + "원";

export function DetailDate({date, short = false}: {date: string; short?: boolean}) {
	const label = (short ? date.slice(5) : date).replaceAll("-", ".");
	return <time dateTime={date}>{label}{!short && <span className={s.detailWeekday}> {weekday.format(new Date(date + "T00:00:00Z"))}</span>}</time>;
}

function TransactionRows({rows, data, onEdit, showDate, hideCategory, cashMethodId}: Props & {showDate: boolean}) {
	return <ul className={s.transactionRows}>
		{rows.map(row => {
			const incoming = cashMethodId != null && row.cashFlow ? row.cashFlow === "IN" : row.type === "INCOME" || row.type === "REFUND";
			const original = cashMethodId != null && row.methodId !== cashMethodId
				? data.methods.find(item => item.id === row.methodId)?.name : null;
			const destination = row.type === "TRANSFER" ? data.methods.find(item => item.id === row.toMethodId) : null;
			const category = !hideCategory && row.categoryCode && (data.categories[row.categoryCode] ?? row.categoryCode);
			return <li key={row.id}>
				<button type="button" className={s.transactionRow} onClick={() => onEdit(row)}>
					<span className={s.transactionMain}>
						<span className={s.transactionTitle}>{row.description}</span>
						{(showDate || category || original || destination || row.businessYn === "Y") && <span className={s.transactionMeta}>
							{showDate && <DetailDate date={row.date} short />}
							{category && <span>{category}</span>}{destination && <span>이체 → {methodLabel(destination)}</span>}{original && <span>{original}{row.type === "CARD_PAYMENT" ? " 대금" : ""}</span>}
							{row.businessYn === "Y" && <span className={s.transactionBusiness}>업무</span>}
						</span>}
					</span>
					<span className={s.transactionAmount + " " + (row.type === "TRANSFER" ? s.muted : incoming ? s.income : s.expense)}>{row.type === "TRANSFER" ? "" : incoming ? "+" : "−"}{formatAmount(row.amount)}</span>
				</button>
			</li>;
		})}
	</ul>;
}

export function GroupedDetails({groupBy, showDate = false, ...props}: Props & {groupBy: "method" | "date"; showDate?: boolean}) {
	if (props.rows.length === 0) return <p className={s.detailEmpty}>등록된 내역이 없습니다.</p>;
	return <ul className={s.transactionGroups}>
		{groupBy === "method" ? groupDetailByMethod(props.rows, props.data.methods).map(group =>
			<li key={group.id}>
				<div className={s.transactionGroupHeader}><strong>{group.name}</strong><small>{group.rows.length}건</small></div>
				<TransactionRows {...props} rows={group.rows} showDate={showDate} />
			</li>
		) : groupDetailByDate(props.rows).map(group =>
			<li key={group.date}>
				<div className={s.transactionGroupHeader}><strong><DetailDate date={group.date} /></strong><small>{group.rows.length}건</small></div>
				<TransactionRows {...props} rows={group.rows} showDate={false} />
			</li>
		)}
	</ul>;
}

export function MonthlyUsageDetails({days, data, onEdit}: Omit<Props, "rows"> & {days: ReadonlyMap<string, Entry[]>}) {
	const [expanded, setExpanded] = useState(false);
	const groups = useMemo(() => groupUsageDetails(days, data.methods), [days, data.methods]);
	return <section className={s.monthlyUsageDetails} aria-label="월별 전체 사용 내역">
		<button type="button" className={s.monthlyUsageToggle} aria-expanded={expanded}
			aria-controls="monthly-usage-details" onClick={() => setExpanded(value => !value)}>
			{expanded ? "리스트 접기" : "전체 리스트 보기"}
			<svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5">
				<path d="m4 6 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
			</svg>
		</button>
		<div id="monthly-usage-details" className={s.monthlyUsageReveal} data-expanded={expanded} aria-hidden={!expanded} inert={!expanded}>
			<div className={s.monthlyUsageClip}>
				{groups.length === 0 ? <p className={s.detailEmpty}>해당 월에 등록된 사용 내역이 없습니다.</p> :
					<ol className={s.transactionGroups}>{groups.map(group => <li key={group.date}>
						<div className={s.transactionGroupHeader}>
							<strong><DetailDate date={group.date} /></strong><small>{group.count}건</small>
						</div>
						<ul className={s.monthlyUsageMethods}>{group.methods.map(method => <li key={method.id}>
							<h3 className={s.monthlyUsageMethodName}>{method.name}</h3>
							<TransactionRows rows={method.rows} data={data} onEdit={onEdit} showDate={false} />
						</li>)}</ul>
					</li>)}</ol>}
			</div>
		</div>
	</section>;
}
