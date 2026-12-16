const assert = require("node:assert/strict");
const {calendar, categorySpending, groupDetailByDate, groupDetailByMethod, groupUsageDetails, moveMonth, summarize, sortMethods} = require("../src/components/household/month.ts");
assert.equal(moveMonth("202612", 1), "202701");
assert.ok(calendar("202802").includes("2028-02-29"));
assert.ok(!calendar("202702").includes("2027-02-29"));
assert.deepEqual(sortMethods([{id: 1, displayOrder: 10}, {id: 3, displayOrder: 2}, {id: 2, displayOrder: 2}]).map(method => method.id), [2,3,1]);
const methods = [{id: 1, name: "Card"}, {id: 2, name: "Cash"}];
const make = (id, methodId, type, date, amount, billMonth = null) =>
	({id, methodId, type, date, amount, billMonth});
const entries = [
	make(1, 1, "EXPENSE", "2026-11-19", 30000, "202612"),
	make(2, 1, "CARD_PAYMENT", "2026-12-16", 30000, "202612"),
	make(3, 2, "EXPENSE", "2026-12-02", 5000),
	make(4, 2, "INCOME", "2026-12-02", 12000),
	make(5, 1, "EXPENSE", "2026-12-03", 6000, "202701"),
	make(6, 1, "EXPENSE", "2026-12-04", 9000, "202701"),
	make(7, 1, "REFUND", "2026-12-05", 1000, "202701"),
	make(8, 2, "REFUND", "2026-12-06", 2000),
	make(9, 1, "CARD_PAYMENT", "2027-02-02", 4000, "202701"),
];
const nov = summarize({month:"202611", methods, entries});
assert.deepEqual(nov.monthlyUsage, {income: 0, expense: 30000});
assert.equal(nov.monthlyCash.expense, 0);
const dec = summarize({month:"202612", methods, entries});
assert.deepEqual(dec.monthlyUsage, {income: 12000, expense: 17000});
assert.deepEqual(dec.monthlyCash, {income: 14000, expense: 35000, pending: 0});
assert.deepEqual(dec.days.get("2026-12-02").map(row => row.id), [3, 4]);
assert.ok(!dec.days.has("2026-12-16"));
assert.deepEqual(dec.methods[0].bill.map(row => row.id), [1]);
const jan = summarize({month:"202701", methods, entries});
assert.equal(jan.monthlyCash.pending, 10000);
assert.equal(jan.monthlyCash.expense, 0);
const feb = summarize({month:"202702", methods, entries});
assert.equal(feb.monthlyCash.expense, 4000);
assert.deepEqual(feb.methods[0].bill.map(row => row.id), [5,6,7]);
const categories = {FOOD:"외식", SHOP:"쇼핑", TRAVEL:"교통"};
const categoryEntries = entries.map(row => ({...row, categoryCode: ({1:"FOOD",3:"SHOP",5:"TRAVEL",6:"TRAVEL",7:"TRAVEL"})[row.id] ?? null}));
const grouped = categorySpending({month:"202612", methods, entries:categoryEntries, categories});
assert.deepEqual(grouped.map(({label, amount, rows}) => [label, amount, rows.map(row => row.id)]), [
	["교통",14000,[7,6,5]], ["쇼핑",5000,[3]], ["미분류",-2000,[8]],
]);
assert.deepEqual(categorySpending({month:"202611", methods, entries:categoryEntries, categories}).map(row => [row.code,row.amount]), [["FOOD",30000]]);
assert.deepEqual(categorySpending({month:"202701", methods, entries:categoryEntries, categories}), []);

const mixed = [entries[2], entries[0], entries[3], {...entries[4],methodId:99}, entries[5]];
const before = mixed.map(row => row.id);
assert.deepEqual(groupDetailByMethod(mixed, [{...methods[0],displayOrder:8},{...methods[1],displayOrder:2}])
  .map(({id, name, rows}) => [id,name,rows.map(row=>row.id)]), [[2,"Cash",[4,3]],[1,"Card",[6,1]],[99,"결제수단 #99",[5]]]);
assert.deepEqual(groupDetailByDate(mixed).map(({date,rows})=>[date,rows.map(row=>row.id)]),
  [["2026-12-04",[6]],["2026-12-03",[5]],["2026-12-02",[4,3]],["2026-11-19",[1]]]);
assert.deepEqual(mixed.map(row => row.id), before);
assert.deepEqual(groupDetailByDate([]), []);
assert.deepEqual(groupDetailByMethod([], methods), []);
console.log("Household month, totals, category spending and detail groups verified.");

const usageMethods = [{...methods[0], displayOrder: 10}, {...methods[1], displayOrder: 1}];
const usageData = summarize({month: "202612", methods: usageMethods, entries: [
	...entries, make(12, 99, "EXPENSE", "2026-12-02", 14000), make(11, 1, "EXPENSE", "2026-12-02", 22000),
]});
assert.deepEqual(groupUsageDetails(usageData.days, usageMethods).map(({date, count, methods: groups}) =>
	[date, count, groups.map(group => [group.id, group.rows.map(row => row.id)])]), [
	["2026-12-06", 1, [[2, [8]]]], ["2026-12-05", 1, [[1, [7]]]],
	["2026-12-04", 1, [[1, [6]]]], ["2026-12-03", 1, [[1, [5]]]],
	["2026-12-02", 4, [[2, [4, 3]], [1, [11]], [99, [12]]]],
]);
assert.deepEqual(groupUsageDetails(new Map(), usageMethods), []);
console.log("Monthly usage details follow calendar scope, newest date and configured payment order.");
const timing = summarize({month:"202611", methods, categories:{}, entries:[
 {...make(379,1,"CARD_PAYMENT","2026-12-01",95000,"202611"),cashFlow:"OUT",cashDate:"2026-11-16"},
 {...make(380,1,"EXPENSE","2026-11-03",100000,"202611"),cashFlow:"NONE",cashDate:null}
]});
assert.equal(timing.monthlyCash.expense,95000);
assert.equal(timing.monthlyUsage.expense,100000);
assert.equal(timing.methods[0].cash[0].date,"2026-11-16");

const linked = summarize({month:"202612", categories:{}, methods:[
 {id:1, name:"국민신용카드", type:"CREDIT"}, {id:2, name:"국민체크카드", type:"CHECK"},
 {id:3, name:"국민은행 계좌", type:"BANK"}
],entries:[
 {...make(20,1,"EXPENSE","2026-11-19",100000,"202612"),cashFlow:"NONE",cashDate:null},
 {...make(21,1,"CARD_PAYMENT","2026-12-16",95000,"202612"),cashFlow:"OUT",cashDate:"2026-12-16",fromMethodId:3},
 {...make(22,2,"EXPENSE","2026-12-16",17000),cashFlow:"OUT",cashDate:"2026-12-16",fromMethodId:3},
 {...make(23,2,"REFUND","2026-12-17",2000),cashFlow:"IN",cashDate:"2026-12-17",fromMethodId:3},
 {...make(24,2,"EXPENSE","2026-12-17",1000),cashFlow:"OUT",cashDate:"2026-12-17",fromMethodId:null},
 {...make(25,2,"EXPENSE","2026-12-18",3000),cashFlow:"INTERNAL",cashDate:"2026-12-18",fromMethodId:3}
]});
assert.deepEqual(linked.methods.map(item => item.cash.map(row => [row.id,row.methodId])), [[],[[24,2]],[[21,1],[22,2],[23,2]]]);
assert.deepEqual(linked.monthlyCash, {expense:113000,income:2000,pending:5000});
assert.deepEqual(linked.methods[0].bill.map(row => row.id), [20]);
assert.deepEqual(linked.days.get("2026-12-16").map(row => row.id), [22]);
console.log("Cash uses assigned bank without duplicate payments or changing use calendar.");
const internal = {id: 49, methodId: 3, toMethodId: 4, type: "TRANSFER", date: "2026-12-02", amount: 50000, cashFlow: "INTERNAL"};
const transferMethods = [{id: 3, type: "BANK", name: "주거래", last4: "003"}, {id: 4, type: "WALLET", name: "간편결제"}];
const transferMonth = {month:"202612", methods:transferMethods, entries: [internal], categories:{}};
const transferred = summarize(transferMonth);
assert.deepEqual(transferred.monthlyUsage, {income:0,expense:0});
assert.deepEqual(transferred.monthlyCash, {income:0,expense:0,pending:0});
assert.deepEqual(transferred.methods.map(item => item.transfers.map(row => row.id)), [[49],[49]]);
assert.equal(transferred.days.get("2026-12-02").length, 1);
assert.deepEqual(categorySpending(transferMonth), []);
assert.equal(groupDetailByMethod([internal],transferMethods)[0].name, "주거래 (•••003)");
console.log("Transfer remains one entry, displays under both accounts without changing totals, and retains leading-zero aliases.");
