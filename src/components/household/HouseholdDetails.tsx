import {groupDetailByDate, groupDetailByMethod, type Entry, type MonthData} from "./month";
import s from "./Household.module.css";

type Props = {rows: Entry[]; data: MonthData; onEdit: (entry: Entry) => void; hideCategory?: boolean};
const weekday = new Intl.DateTimeFormat("ko-KR", {weekday: "short", timeZone: "UTC"});
const formatAmount = (value: number) => value.toLocaleString("ko-KR") + "원";

export function DetailDate({date, short = false}: {date: string; short?: boolean}) {
	const label = (short ? date.slice(5) : date).replaceAll("-", ".");
	return <time dateTime={date}>{label}{!short && <span className={s.detailWeekday}> {weekday.format(new Date(date + "T00:00:00Z"))}</span>}</time>;
}

function TransactionRows({rows, data, onEdit, showDate, hideCategory}: Props & {showDate: boolean}) {
	return <ul className={s.transactionRows}>
		{rows.map(row => {
			const incoming = row.type === "INCOME" || row.type === "REFUND";
			const category = !hideCategory && row.categoryCode && (data.categories[row.categoryCode] ?? row.categoryCode);
			return <li key={row.id}>
				<button type="button" className={s.transactionRow} onClick={() => onEdit(row)}>
					<span className={s.transactionMain}>
						<span className={s.transactionTitle}>{row.description}</span>
						{(showDate || category || row.businessYn === "Y") && <span className={s.transactionMeta}>
							{showDate && <DetailDate date={row.date} short />}
							{category && <span>{category}</span>}
							{row.businessYn === "Y" && <span className={s.transactionBusiness}>업무</span>}
						</span>}
					</span>
					<span className={s.transactionAmount + " " + (incoming ? s.income : s.expense)}>{incoming ? "+" : "−"}{formatAmount(row.amount)}</span>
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
