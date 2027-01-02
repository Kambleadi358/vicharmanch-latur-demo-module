import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { printDocument } from "@/lib/print";
import { recoverableAmount } from "@/lib/donationBalance";
import { escapeReportHtml, matchesAnnualYear } from "@/lib/annualDataExport";
import { PDF_ATTRIBUTION_HTML } from "@/lib/attribution";
import logo from "@/assets/vicharmanch-logo.jpeg";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Download, FileDown, Loader2, ShieldCheck } from "lucide-react";

type Row = Record<string, unknown>;
interface AnnualReportData {
  programs: Row[];
  winners: Row[];
  competitions: Row[];
  entries: Row[];
  participants: Row[];
  prizeAllocations: Row[];
  prizeItems: Row[];
  voteTallies: Record<string, Row[]>;
  payments: Row[];
  assignments: Row[];
  homeDonations: Row[];
  ledgerExpenses: Row[];
  accounts: Row[];
  accountExpenses: Row[];
  annualReports: Row[];
  notices: Row[];
  archives: Row[];
  households: Row[];
  members: Row[];
  quizSessions: Row[];
  suggestions: Row[];
  constitutionActivity: Row[];
}
interface QueryBuilder {
  select(columns: string): QueryBuilder;
  order(column: string, options: { ascending: boolean }): QueryBuilder;
  range(from: number, to: number): Promise<{ data: unknown[] | null; error: { message: string } | null }>;
}
interface QueryClient {
  from(table: string): QueryBuilder;
  rpc(name: string, args: Record<string, string>): Promise<{ data: unknown; error: { message: string } | null }>;
}
const queryClient = supabase as unknown as QueryClient;
const PAGE_SIZE = 1000;
const CURRENT_YEAR = new Intl.DateTimeFormat("en", { year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date());

async function fetchAllRows(table: string, columns: string): Promise<Row[]> {
  const rows: Row[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await queryClient.from(table)
      .select(columns)
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    const page = (data ?? []) as Row[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

const safe = escapeReportHtml;
const amount = (value: unknown) => `₹${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(Number(value) || 0)}`;

function dateLabel(value: unknown) {
  const text = String(value ?? "");
  if (!text) return "—";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(text) ? new Date(`${text}T12:00:00+05:30`) : new Date(text);
  return Number.isNaN(date.getTime()) ? safe(text) : date.toLocaleDateString("mr-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric" });
}

function emptyRow(columns: number, message = "या वर्षासाठी नोंद उपलब्ध नाही") {
  return `<tr><td colspan="${columns}" class="empty">${message}</td></tr>`;
}

function table(headers: string[], rows: string[]) {
  return `<div class="table-wrap"><table><thead><tr>${headers.map((header) => `<th>${header}</th>`).join("")}</tr></thead><tbody>${rows.length ? rows.join("") : emptyRow(headers.length)}</tbody></table></div>`;
}

function section(title: string, content: string) {
  return `<section class="section"><h2>${title}</h2>${content}</section>`;
}

function buildAnnualReportHtml(year: string, data: AnnualReportData) {
  const programIds = new Set(data.programs.map((program: Row) => String(program.id)));
  const competitionIds = new Set(data.competitions.map((competition: Row) => String(competition.id)));
  const prizeNames = new Map(data.prizeItems.map((item: Row) => [String(item.id), item.item_name]));
  const expenseByAccount = new Map<string, Row[]>();
  data.accountExpenses.forEach((expense: Row) => {
    const accountId = String(expense.account_id);
    const values = expenseByAccount.get(accountId) ?? [];
    values.push(expense);
    expenseByAccount.set(accountId, values);
  });
  const totalAssigned = data.assignments.reduce((sum: number, row: Row) => sum + Number(row.assigned_amount || 0), 0);
  const totalCollected = data.payments.reduce((sum: number, row: Row) => sum + Number(row.amount || 0), 0);
  const totalLedgerExpenses = data.ledgerExpenses.reduce((sum: number, row: Row) => sum + Number(row.amount || 0), 0);
  const totalAccountIncome = data.accounts.reduce((sum: number, row: Row) => sum + Number(row.total_income || 0), 0);
  const totalAccountExpense = data.accounts.reduce((sum: number, row: Row) => sum + Number(row.total_expense || 0), 0);
  const summaryCards = [
    ["कार्यक्रम", data.programs.length],
    ["स्पर्धा", data.competitions.length],
    ["विजेता नोंदी", data.winners.length + data.prizeAllocations.length],
    ["देणगी व्यवहार", data.payments.length],
    ["सूचना", data.notices.length],
    ["कुटुंबे", data.households.length],
    ["प्रश्नमंजुषा प्रयत्न", data.quizSessions.length],
    ["सुझाव नोंदी", data.suggestions.length],
    ["संविधान वापर नोंदी", data.constitutionActivity.length],
  ].map(([label, value]) => `<div class="metric"><span>${label}</span><b>${value}</b></div>`).join("");

  const programSections = data.programs.map((program: Row) => {
    const programWinners = data.winners.filter((winner: Row) => String(winner.program_id) === String(program.id));
    const allocatedPrizes = data.prizeAllocations.filter((allocation: Row) => String(allocation.program_id) === String(program.id));
    const winnerRows = programWinners.map((winner: Row) => `<tr>
      <td>${safe(winner.category || "—")}</td>
      <td>${safe(winner.first_place || "—")}</td><td>${safe(winner.second_place || "—")}</td><td>${safe(winner.third_place || "—")}</td>
      <td>${winner.show_on_ui === false ? "अप्रकाशित · प्रशासकीय नोंद" : "नोंदवले"}</td>
    </tr>`);
    const prizeRows = allocatedPrizes.map((allocation: Row) => `<tr>
      <td>${safe(allocation.group_name || "—")}</td><td>${safe(allocation.rank || "—")}</td>
      <td>${safe(allocation.winner_name || "—")}</td><td>${safe(prizeNames.get(String(allocation.prize_item_id)) || "—")}</td>
    </tr>`);
    const winnersContent = programWinners.length
      ? `<h3>निकाल</h3>${table(["गट / प्रकार", "प्रथम", "द्वितीय", "तृतीय", "दृश्यता"], winnerRows)}`
      : `<h3>निकाल</h3><p class="empty-note">विजेत्यांची नोंद नाही</p>`;
    const prizesContent = allocatedPrizes.length
      ? `<h3>बक्षीस वितरण</h3>${table(["गट", "क्रम", "विजेता", "बक्षीस"], prizeRows)}`
      : "";
    return `<article class="program">
      <div class="program-head"><h3>${safe(program.name)}</h3><span>${dateLabel(program.date)} · ${safe(program.time || "वेळ नोंद नाही")}</span></div>
      <p><b>स्थळ:</b> ${safe(program.location || "नोंद नाही")}</p>
      <p><b>विषय / स्वरूप:</b> ${safe(program.description || "वर्णन नोंदवलेले नाही")}</p>
      ${winnersContent}${prizesContent}
    </article>`;
  }).join("");

  const competitionSections = data.competitions.map((competition: Row) => {
    const entries = data.entries.filter((entry: Row) => String(entry.competition_id) === String(competition.id));
    const participantCount = data.participants.filter((participant: Row) => String(participant.competition_id) === String(competition.id)).length;
    const ranking = (data.voteTallies[String(competition.id)] ?? []).slice().sort((a: Row, b: Row) => Number(b.votes || 0) - Number(a.votes || 0));
    const voteRows = ranking.map((row: Row, index: number) => `<tr>
      <td>${index + 1}</td><td>${safe(row.entry_code || "—")}</td><td>${safe(row.category || "—")}</td><td>${Number(row.votes || 0)}</td>
    </tr>`);
    return `<article class="program">
      <div class="program-head"><h3>${safe(competition.name)}</h3><span>${safe(competition.type || "स्पर्धा")}</span></div>
      <p><b>नोंदणीकृत प्रवेश:</b> ${entries.length} · <b>सहभागी नोंदी:</b> ${participantCount}</p>
      ${table(["क्रम", "प्रवेश क्रमांक", "गट", "मते"], voteRows)}
    </article>`;
  }).join("");

  const accountSections = data.accounts.map((account: Row) => {
    const expenses = expenseByAccount.get(String(account.id)) ?? [];
    const rows = expenses.map((expense: Row) => `<tr><td>${safe(expense.item)}</td><td class="money">${amount(expense.amount)}</td></tr>`);
    return `<article class="program">
      <div class="program-head"><h3>वार्षिक खाते ${safe(account.year)}</h3><span>${account.is_visible ? "सार्वजनिक खाते" : "प्रशासकीय खाते"}</span></div>
      <div class="financial-line"><span>जमा ${amount(account.total_income)}</span><span>खर्च ${amount(account.total_expense)}</span><b>शिल्लक ${amount(Number(account.total_income || 0) - Number(account.total_expense || 0))}</b></div>
      <h3>खर्च नोंदी</h3>${table(["खर्चाचा तपशील", "रक्कम"], rows)}
    </article>`;
  }).join("");

  const donationRows = data.payments.map((payment: Row) => `<tr><td>${dateLabel(payment.payment_date)}</td><td>${payment.payment_mode === "online" ? "ऑनलाइन" : payment.payment_mode === "cash" ? "रोख" : "—"}</td><td class="money">${amount(payment.amount)}</td><td>${payment.is_archived ? "संग्रहित" : "सक्रिय"}</td></tr>`);
  const assignmentSummary = `<div class="financial-line"><span>नियुक्त रक्कम ${amount(totalAssigned)}</span><span>जमा रक्कम ${amount(totalCollected)}</span><b>वसुली बाकी ${amount(recoverableAmount(totalAssigned, totalCollected))}</b></div>`;
  const paymentContent = `${assignmentSummary}<p class="privacy-note">देणगी व्यवहारांतून घर क्रमांक, नाव, मोबाईल आणि वैयक्तिक टीप वगळली आहे.</p>${table(["दिनांक", "पद्धत", "रक्कम", "स्थिती"], donationRows)}`;

  const homeDonationAssigned = data.homeDonations.reduce((sum: number, row: Row) => sum + Number(row.assigned_amount || 0), 0);
  const homeDonationPaid = data.homeDonations.reduce((sum: number, row: Row) => sum + Number(row.paid_amount || 0), 0);
  const legacyHomeContent = `<div class="financial-line"><span>नियुक्त ${amount(homeDonationAssigned)}</span><span>जमा ${amount(homeDonationPaid)}</span><b>बाकी ${amount(recoverableAmount(homeDonationAssigned, homeDonationPaid))}</b></div><p class="privacy-note">घरांची ओळख व वैयक्तिक टिपा समाविष्ट नाहीत.</p>`;

  const ledgerExpenseRows = data.ledgerExpenses.map((expense: Row) => `<tr><td>${safe(expense.title)}</td><td>${dateLabel(expense.created_at)}</td><td class="money">${amount(expense.amount)}</td></tr>`);
  const noticeRows = data.notices.map((notice: Row) => `<tr><td>${dateLabel(notice.date)}</td><td>${safe(notice.notice_type || "सूचना")}</td><td><b>${safe(notice.title)}</b>${notice.description ? `<br/>${safe(notice.description)}` : ""}</td><td>${notice.is_visible === false ? "लपवलेली" : "दृश्यमान"}</td></tr>`);
  const annualReportRows = data.annualReports.map((report: Row) => `<tr><td>${safe(report.title)}</td><td class="money">${amount(report.total_jama)}</td><td class="money">${amount(report.total_expense)}</td></tr>`);
  const archiveRows = data.archives.map((archive: Row) => {
    const summary = typeof archive.summary === "object" && archive.summary !== null
      ? archive.summary as Record<string, unknown>
      : {};
    const totals = typeof summary.totals === "object" && summary.totals !== null
      ? summary.totals as Record<string, unknown>
      : {};
    return `<tr><td>${dateLabel(archive.archive_date)}</td><td>${Number(summary.programs ?? totals.programs ?? 0)}</td><td>${Number(summary.participants ?? totals.participants ?? 0)}</td><td class="money">${amount(summary.donations_total ?? totals.donations ?? 0)}</td><td class="money">${amount(summary.expenses_total ?? totals.expenses ?? 0)}</td></tr>`;
  });
  const membersByGender = data.members.reduce((counts: Record<string, number>, member: Row) => {
    const gender = String(member.gender || "other");
    counts[gender] = (counts[gender] || 0) + 1;
    return counts;
  }, {});
  const membersByEducation = data.members.reduce((counts: Record<string, number>, member: Row) => {
    const education = String(member.education_level || "other");
    counts[education] = (counts[education] || 0) + 1;
    return counts;
  }, {});
  const suggestionsByType = data.suggestions.reduce((counts: Record<string, number>, suggestion: Row) => {
    const type = String(suggestion.category || "other");
    counts[type] = (counts[type] || 0) + 1;
    return counts;
  }, {});
  const quizPercentages = data.quizSessions
    .filter((session: Row) => Number(session.total_marks) > 0)
    .map((session: Row) => (Number(session.score || 0) / Number(session.total_marks)) * 100);
  const averageQuizPercent = quizPercentages.length
    ? `${(quizPercentages.reduce((sum: number, value: number) => sum + value, 0) / quizPercentages.length).toFixed(1)}%`
    : "—";
  const genderLabels: Record<string, string> = { male: "पुरुष", female: "महिला", other: "इतर" };
  const suggestionLabels: Record<string, string> = { suggestion: "सूचना", complaint: "तक्रार", feedback: "अभिप्राय", other: "इतर" };
  const memberCountContent = `<div class="financial-line"><span>नोंदणीकृत कुटुंबे ${data.households.length}</span><b>सदस्य नोंदी ${data.members.length}</b></div>
    <h3>लिंगानुसार एकत्रित संख्या</h3>${table(["वर्ग", "संख्या"], Object.entries(membersByGender).map(([key, count]) => `<tr><td>${genderLabels[key] || "इतर"}</td><td>${count}</td></tr>`))}
    <h3>शैक्षणिक पातळीनुसार एकत्रित संख्या</h3>${table(["शैक्षणिक पातळी", "संख्या"], Object.entries(membersByEducation).map(([key, count]) => `<tr><td>${safe(key.replace(/_/g, " "))}</td><td>${count}</td></tr>`))}
    <p class="privacy-note">नावे, पत्ते, दूरध्वनी आणि वैयक्तिक ओळख समाविष्ट नाही.</p>`;
  const quizContent = `<div class="financial-line"><span>एकूण प्रयत्न ${data.quizSessions.length}</span><b>सरासरी गुण टक्केवारी ${averageQuizPercent}</b></div><p class="privacy-note">प्रयत्नकर्त्यांची नावे, जन्मतारीख, वैयक्तिक गुणपत्रिका आणि प्रयत्न तपशील समाविष्ट नाहीत.</p>`;
  const suggestionsContent = `<p>एकूण सूचना पेटी नोंदी: <b>${data.suggestions.length}</b></p>${table(["प्रकार", "संख्या"], Object.entries(suggestionsByType).map(([key, count]) => `<tr><td>${suggestionLabels[key] || "इतर"}</td><td>${count}</td></tr>`))}<p class="privacy-note">नावे, मोबाइल क्रमांक व संदेश समाविष्ट नाहीत.</p>`;
  const constitutionCounts = data.constitutionActivity.reduce((counts: Record<string, number>, event: Row) => {
    const type = String(event.event_type || "other");
    counts[type] = (counts[type] || 0) + 1;
    return counts;
  }, {});
  const constitutionContent = `<div class="financial-line"><span>वापर नोंदी ${data.constitutionActivity.length}</span><b>नोंदींमध्ये शोध मजकूर समाविष्ट नाही</b></div>${table(["वापर प्रकार", "संख्या"], Object.entries(constitutionCounts).map(([key, count]) => `<tr><td>${safe(key)}</td><td>${count}</td></tr>`))}`;

  const otherSections = [
    section("समाज नोंदणी — एकत्रित आकडे", memberCountContent),
    section("प्रश्नमंजुषा — एकत्रित प्रगती", quizContent),
    section("सूचना पेटी — एकत्रित आकडे", suggestionsContent),
    section("संविधान साक्षरता — एकत्रित वापर", constitutionContent),
    section("वार्षिक खाते आणि खर्च", `<div class="financial-line"><span>खात्यांतील एकूण जमा ${amount(totalAccountIncome)}</span><b>खात्यांतील एकूण खर्च ${amount(totalAccountExpense)}</b></div>${accountSections || `<p class="empty-note">वार्षिक खाते उपलब्ध नाही.</p>`}`),
    section("देणगी खातावही", paymentContent),
    section("जुनी घर देणगी नोंद", legacyHomeContent),
    section("खर्च नोंदी", `${table(["तपशील", "दिनांक", "रक्कम"], ledgerExpenseRows)}<p class="total-line">एकूण खर्च: ${amount(totalLedgerExpenses)}</p>`),
    section("सूचना", table(["दिनांक", "प्रकार", "मथळा आणि तपशील", "स्थिती"], noticeRows)),
    section("जतन केलेले वार्षिक अहवाल", table(["अहवाल", "जमा", "खर्च"], annualReportRows)),
    section("अभिलेख सारांश", table(["अभिलेख दिनांक", "कार्यक्रम", "सहभागी नोंदी", "देणगी", "खर्च"], archiveRows)),
  ].join("");

  return `<!doctype html><html lang="mr"><head><meta charset="utf-8"/><title>${safe(year)} वर्षनिहाय माहिती अहवाल</title>
  <style>
    @page{size:A4 portrait;margin:13mm 12mm 18mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}
    body{margin:0;color:#172033;font-family:'Noto Sans Devanagari','Tiro Devanagari Marathi',sans-serif;font-size:10px;line-height:1.55}
    .header{display:flex;align-items:center;gap:12px;border-bottom:3px double #12345a;padding-bottom:10px;margin-bottom:12px}
    .header img{width:58px;height:58px;object-fit:contain;border-radius:50%;border:1px solid #c9a84c}
    .header h1{margin:0;color:#12345a;font-size:17px}.header p{margin:2px 0 0;color:#64748b;font-size:10px}
    .title{text-align:center;margin:10px 0 4px;color:#12345a;font-size:19px}.subtitle{text-align:center;color:#64748b;margin:0 0 12px}
    .privacy-note{color:#64748b;font-size:9px;margin:6px 0}.notice{border:1px solid #e8cf8a;background:#fff9e9;padding:7px 10px;border-radius:5px;margin:10px 0}
    .metrics{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin:10px 0 16px}.metric{border:1px solid #dbe3ed;border-radius:5px;padding:7px;text-align:center}.metric span{display:block;color:#64748b;font-size:9px}.metric b{font-size:14px;color:#12345a}
    .section{margin-top:16px;page-break-inside:auto}.section>h2{font-size:14px;color:#12345a;border-left:4px solid #c9a84c;padding-left:8px;margin:0 0 8px;page-break-after:avoid}
    .program{border:1px solid #dbe3ed;border-radius:6px;padding:9px;margin:8px 0;page-break-inside:avoid}.program-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;background:#eff5fb;margin:-9px -9px 7px;padding:8px 9px;border-bottom:1px solid #dbe3ed}.program-head h3{margin:0;color:#12345a;font-size:12px}.program-head span{font-size:9px;color:#64748b;text-align:right}.program p{margin:3px 0}
    h3{font-size:10px;color:#334155;margin:8px 0 4px}.table-wrap{overflow:visible}table{width:100%;border-collapse:collapse;font-size:9px;margin:5px 0 8px}th,td{border:1px solid #cbd5e1;padding:4px 5px;text-align:left;vertical-align:top}th{background:#12345a;color:#fff;font-weight:600}tbody tr:nth-child(even){background:#f8fafc}.money{text-align:right;white-space:nowrap}.empty{text-align:center;color:#64748b;padding:9px}.empty-note{color:#64748b;font-style:italic}.financial-line{display:flex;flex-wrap:wrap;justify-content:space-between;gap:5px;padding:7px 8px;background:#f1f5f9;border-radius:4px;margin:6px 0}.financial-line b{color:#12345a}.total-line{text-align:right;font-weight:700;color:#12345a}
    @media print{.section>h2{break-after:avoid}.program{break-inside:avoid}tr{break-inside:avoid}}
  </style></head><body>
  <header class="header"><img src="${logo}" alt="विचारमंच चिन्ह"/><div><h1>भारतरत्न डॉ. बाबासाहेब आंबेडकर विचारमंच, लातूर</h1><p>समता · स्वातंत्र्य · बंधुता · न्याय</p></div></header>
  <h1 class="title">${safe(year)} वर्षनिहाय संपूर्ण माहिती अहवाल</h1><p class="subtitle">तयार दिनांक: ${dateLabel(new Date().toISOString())}</p>
  <div class="notice"><b>वैयक्तिक माहिती संरक्षण:</b> घर / सदस्य संपर्क, मतदारांची ओळख, सूचना पेटीतील संदेश आणि वैयक्तिक प्रश्नमंजुषा प्रयत्न या PDF मध्ये समाविष्ट नाहीत. स्पर्धा निकालात प्रवेश क्रमांक व एकूण मतेच आहेत.</div>
  <div class="metrics">${summaryCards}</div>
  ${section("कार्यक्रम आणि विजेते", programSections || `<p class="empty-note">या वर्षासाठी कार्यक्रम नोंद उपलब्ध नाही.</p>`)}
  ${section("स्पर्धा आणि एकत्रित मतदान निकाल", competitionSections || `<p class="empty-note">या वर्षासाठी स्पर्धा नोंद उपलब्ध नाही.</p>`)}
  ${otherSections}
  <p class="privacy-note">हा अहवाल प्रशासकीय वापरासाठी तयार केला आहे. जतन केलेल्या मूळ अपलोड PDF ची पाने या एकत्रित अहवालात जोडलेली नाहीत; उपलब्ध नोंदींचा सारांश व तपशील समाविष्ट आहे.</p>
  ${PDF_ATTRIBUTION_HTML}
  </body></html>`;
}

async function loadAnnualData(year: string): Promise<AnnualReportData> {
  const [programRows, winnerRows, competitionRows, entryRows, participantRows, prizeAllocationRows, prizeItemRows,
    paymentRows, assignmentRows, homeDonationRows, ledgerExpenseRows, accountRows, accountExpenseRows,
    annualReportRows, noticeRows, archiveRows, householdRows, memberRows, quizRows, suggestionRows, constitutionRows] = await Promise.all([
    fetchAllRows("programs", "id,name,date,time,location,description,is_archived,archived_year,created_at"),
    fetchAllRows("program_winners", "id,program_id,category,first_place,second_place,third_place,show_on_ui,created_at"),
    fetchAllRows("competitions", "id,program_id,name,type,status,is_visible,created_at"),
    fetchAllRows("competition_entries", "id,competition_id,entry_code,category,is_archived,archived_year,created_at"),
    fetchAllRows("participants", "id,competition_id,is_archived,archived_year,created_at"),
    fetchAllRows("prize_allocations", "id,program_id,prize_item_id,group_name,winner_name,rank,is_archived,archived_year,created_at"),
    fetchAllRows("prize_items", "id,item_name"),
    fetchAllRows("donation_payments", "id,year,amount,payment_date,payment_mode,is_archived,archived_year,created_at"),
    fetchAllRows("household_year_assignments", "id,year,assigned_amount,created_at"),
    fetchAllRows("home_donations", "id,year,assigned_amount,paid_amount,payment_date,created_at"),
    fetchAllRows("ledger_expenses", "id,year,title,amount,created_at,is_archived,archived_year"),
    fetchAllRows("yearly_accounts", "id,year,total_income,total_expense,is_visible,created_at"),
    fetchAllRows("account_expenses", "id,account_id,item,amount,created_at"),
    fetchAllRows("annual_reports", "id,year,title,total_jama,total_expense,created_at"),
    fetchAllRows("notices", "id,title,description,date,notice_type,is_visible,created_at,is_archived,archived_year"),
    fetchAllRows("archives", "id,year,archive_date,summary,created_at"),
    fetchAllRows("households", "id,active_year,is_archived,archived_year"),
    fetchAllRows("household_members", "id,household_id,gender,education_level,is_archived,archived_year"),
    fetchAllRows("quiz_sessions", "id,score,total_marks,created_at,is_archived,archived_year"),
    fetchAllRows("suggestions", "id,category,created_at,is_archived,archived_year"),
    fetchAllRows("constitution_events", "id,event_type,created_at"),
  ]);

  const programs = programRows.filter((row) => matchesAnnualYear(row, year));
  const programIds = new Set(programs.map((row) => row.id));
  const competitions = competitionRows.filter((row) => programIds.has(row.program_id));
  const competitionIds = new Set(competitions.map((row) => row.id));
  const tallyResults = await Promise.all(competitions.map(async (competition) => {
    const { data, error } = await queryClient.rpc("get_vote_tally", { _competition_id: String(competition.id) });
    if (error) throw new Error(`मतमोजणी: ${error.message}`);
    return [competition.id, (data ?? []) as Row[]] as const;
  }));

  const accounts = accountRows.filter((row) => matchesAnnualYear(row, year));
  const accountIds = new Set(accounts.map((row) => String(row.id)));
  const households = householdRows.filter((row) => String(row.active_year || "") === year || String(row.archived_year || "") === year);
  const householdIds = new Set(households.map((row) => String(row.id)));
  const members = memberRows.filter((row) => householdIds.has(String(row.household_id))
    && (!row.is_archived || String(row.archived_year || "") === year));
  const inSelectedYear = (row: Row) => matchesAnnualYear(row, year);
  return {
    programs,
    winners: winnerRows.filter((row) => programIds.has(String(row.program_id))),
    competitions,
    entries: entryRows.filter((row) => competitionIds.has(String(row.competition_id))),
    participants: participantRows.filter((row) => competitionIds.has(String(row.competition_id))),
    prizeAllocations: prizeAllocationRows.filter((row) => programIds.has(String(row.program_id)) || row.archived_year === year),
    prizeItems: prizeItemRows,
    voteTallies: Object.fromEntries(tallyResults),
    payments: paymentRows.filter(inSelectedYear),
    assignments: assignmentRows.filter(inSelectedYear),
    homeDonations: homeDonationRows.filter(inSelectedYear),
    ledgerExpenses: ledgerExpenseRows.filter(inSelectedYear),
    accounts,
    accountExpenses: accountExpenseRows.filter((row) => accountIds.has(String(row.account_id))),
    annualReports: annualReportRows.filter(inSelectedYear),
    notices: noticeRows.filter(inSelectedYear),
    archives: archiveRows.filter(inSelectedYear),
    households,
    members,
    quizSessions: quizRows.filter(inSelectedYear),
    suggestions: suggestionRows.filter(inSelectedYear),
    constitutionActivity: constitutionRows.filter(inSelectedYear),
  };
}

const AnnualDataExport = () => {
  const [year, setYear] = useState(CURRENT_YEAR);
  const [busy, setBusy] = useState(false);

  const exportPdf = async () => {
    if (!/^\d{4}$/.test(year)) {
      toast.error("कृपया चार अंकी वर्ष निवडा");
      return;
    }
    setBusy(true);
    try {
      const data = await loadAnnualData(year);
      const success = await printDocument(buildAnnualReportHtml(year, data), { filename: `vicharmanch-${year}-annual-data` });
      if (!success) toast.info("PDF जतन करणे रद्द झाले.");
    } catch (error: unknown) {
      toast.error(`वर्षनिहाय PDF तयार होऊ शकली नाही: ${error instanceof Error ? error.message : "माहिती लोड करताना त्रुटी"}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="border-primary/20">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><FileDown className="h-5 w-5 text-primary" /> वर्षनिहाय संपूर्ण माहिती PDF</CardTitle>
        <CardDescription>कार्यक्रम, विषय, विजेते, स्पर्धा निकाल, खाते, देणगी, खर्च, सूचना आणि अभिलेख एका PDF मध्ये काढा.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="space-y-1.5 w-full sm:max-w-48">
            <Label htmlFor="annual-data-year">अहवाल वर्ष</Label>
            <Input id="annual-data-year" type="number" inputMode="numeric" min="1956" max={CURRENT_YEAR} value={year}
              onChange={(event) => setYear(event.target.value.slice(0, 4))} />
          </div>
          <Button onClick={exportPdf} disabled={busy || !/^\d{4}$/.test(year)}>
            {busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Download className="h-4 w-4 mr-2" />}
            {busy ? "माहिती एकत्र करत आहे…" : "सर्व माहिती PDF मध्ये काढा"}
          </Button>
        </div>
        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" /> हा अहवाल प्रशासकीय पॅनेलमधूनच तयार होतो; वैयक्तिक संपर्क, मतदार ओळख, सूचना पेटी संदेश आणि वैयक्तिक प्रश्नमंजुषा प्रयत्न वगळले जातात.
        </p>
      </CardContent>
    </Card>
  );
};

export default AnnualDataExport;