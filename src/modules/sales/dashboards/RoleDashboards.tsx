import Link from "next/link";
import type { SessionUser } from "@/lib/auth";
import { Icon } from "@/components/Icon";
import { compactMoney, dateTime, money, relTime, shortDate, timeOnly } from "@/lib/format";
import { hourInTz, monthRange } from "@/lib/tz";
import { PageHead, Avatar } from "../ui";
import { paymentModeLabel, sourceLabel, stageMeta } from "../constants";
import { daysInStage } from "../logic";
import { NewLeadButton } from "../NewLeadButton";
import { DistributeButton } from "../DistributeButton";
import { VerifyButton } from "../VerifyButton";
import { pace } from "./pace";
import { Alert, Goal, Kpi, Panel, Quiet } from "./widgets";
import { adminData, financeData, leadOpsData, managerAttention, onboardingData, repData, teamScoreboard } from "./data";
import { dashboard } from "../queries";

type People = { id: string; name: string }[];
const greeting = () => { const h = hourInTz(); return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; };
const first = (n: string) => n.split(" ")[0];
const kindLabel = (k: string) => (k === "MEETING" ? "Meeting" : k === "ONBOARDING" ? "Onboarding" : "");

type TaskRow = { id: string; title: string; kind: string; dueAt: Date; lead: { id: string; name: string; company: string | null }; assignee?: { name: string } | null };
function TaskList({ tasks, empty, showDate }: { tasks: TaskRow[]; empty: string; showDate?: boolean }) {
  if (!tasks.length) return <Quiet>{empty}</Quiet>;
  return <>{tasks.map((t) => (
    <Link key={t.id} href={`/sales/leads/${t.lead.id}`} className="list-row">
      <span className="tl-icon call"><Icon name={t.kind === "MEETING" ? "users" : t.kind === "ONBOARDING" ? "check" : "clock"} size={15} /></span>
      <span className="grow"><b className="ellip" style={{ display: "block", fontWeight: 500 }}>{t.lead.name}</b><span className="muted ellip" style={{ display: "block", fontSize: 12 }}>{[kindLabel(t.kind), t.kind === "FOLLOW_UP" ? t.title : t.lead.company].filter(Boolean).join(" · ")}</span></span>
      <span className="muted num" style={{ fontSize: 13 }}>{showDate ? `${shortDate(t.dueAt)} · ${timeOnly(t.dueAt)}` : timeOnly(t.dueAt)}</span>
    </Link>
  ))}</>;
}

// ============================================================================================ SALES REP
export async function RepDashboard({ u, users, readOnly }: { u: SessionUser; users: People; readOnly?: boolean }) {
  const d = await repData(u);
  const { target, meetings, revenue, days, elapsed } = d.prog;
  const callsPct = target.callsPerDay ? Math.round((d.q.callsToday / target.callsPerDay) * 100) : 0;
  const callsState = !target.callsPerDay ? "none" : callsPct >= 100 ? "done" : callsPct >= 60 ? "on" : hourInTz() < 12 ? "on" : "slightly";
  const m = pace(meetings, target.meetings, elapsed, days), r = pace(revenue, target.revenue, elapsed, days);
  const queueTotal = d.q.items.length;
  const pipeTotal = d.pipeline.reduce((s, p) => s + p._count, 0);
  const stageRows = ["NEW", "CONTACTED", "QUALIFIED", "MEETING", "ONBOARDING", "PAYMENT"].map((k) => ({ ...stageMeta(k), count: d.pipeline.find((p) => p.stage === k)?._count ?? 0, value: d.pipeline.find((p) => p.stage === k)?._sum.value ?? 0 }));
  const maxStage = Math.max(1, ...stageRows.map((s) => s.count));

  return (
    <>
      <PageHead title={`${greeting()}, ${first(u.name)}`} sub={queueTotal ? `${queueTotal} lead${queueTotal === 1 ? "" : "s"} in your queue today.` : "Your queue is clear."}>
        {!readOnly && <>{u.caps.includes("callQueue") && <Link href="/sales/call" className="btn btn-primary"><Icon name="phone" size={15} /> Start calling</Link>}{u.caps.includes("editLeads") && <NewLeadButton users={users as never} canAssign={false} meId={u.id} />}</>}
      </PageHead>
      <section className="grid-kpi">
        <Kpi label="In your queue" value={queueTotal} sub={`${d.q.counts.due} due · ${d.q.counts.fresh} new · ${d.q.counts.retry} retries`} href={readOnly || !u.caps.includes("callQueue") ? undefined : "/sales/call"} />
        <Kpi label="Calls today" value={d.q.callsToday} sub={target.callsPerDay ? `target ${target.callsPerDay}` : d.q.callsToday ? `${Math.round((d.q.connectedToday / d.q.callsToday) * 100)}% connected` : "—"} />
        <Kpi label="Meetings booked" value={meetings} sub="this month" />
        <Kpi label="Revenue collected" value={compactMoney(revenue)} sub="this month" />
      </section>

      <div className="grid-60">
        <Panel title="Today" href="/sales/follow-ups" hrefLabel="Follow-ups">
          {d.pastSessions > 0 && <Link href="/sales/meetings" className="form-error" style={{ display: "block", marginBottom: 10 }}>{d.pastSessions} meeting{d.pastSessions === 1 ? "" : "s"} happened — log the result</Link>}
          {d.overdue > 0 && <Link href="/sales/follow-ups" className="form-error" style={{ display: "block", marginBottom: 10 }}>{d.overdue} overdue follow-up{d.overdue === 1 ? "" : "s"}</Link>}
          <TaskList tasks={d.today as never} empty="Nothing scheduled for today." />
        </Panel>
        <Panel title="My targets" aside={`day ${elapsed} of ${days}`}>
          <Goal label="Calls today" actual={d.q.callsToday} target={target.callsPerDay} pct={callsPct} state={callsState} />
          <Goal label="Meetings booked" actual={meetings} target={target.meetings} pct={m.pct} state={m.state} note={target.meetings ? `expected ${m.expected} by now` : undefined} />
          <Goal label="Revenue collected" actual={revenue} target={target.revenue} fmt={compactMoney} pct={r.pct} state={r.state} note={target.revenue ? `expected ${compactMoney(r.expected)} by now` : undefined} />
          {!target.callsPerDay && !target.meetings && !target.revenue && <p className="faint" style={{ fontSize: 12 }}>Your manager hasn’t set targets for this month yet.</p>}
        </Panel>
      </div>

      <div className="grid-eq cols-12">
        <Panel title="My pipeline" aside={`${pipeTotal} open`} href="/sales/pipeline" hrefLabel="Open board">
          {stageRows.map((s) => (
            <Link key={s.key} href={`/sales/leads?stage=${s.key}`} className="bar-row" style={{ gridTemplateColumns: "100px 1fr 90px" }}>
              <span>{s.label}</span>
              <span className="bar-track"><span className="bar-fill" style={{ width: `${(s.count / maxStage) * 100}%`, "--c": s.color } as React.CSSProperties} /></span>
              <span className="num muted" style={{ textAlign: "right" }}>{s.count}{s.value ? ` · ${compactMoney(s.value)}` : ""}</span>
            </Link>
          ))}
        </Panel>
        <div className="stack">
          <Panel title="Waiting for payment">
            {d.awaiting.length === 0 ? <Quiet>Nobody is waiting to pay.</Quiet> : d.awaiting.map((l) => (
              <Link key={l.id} href={`/sales/leads/${l.id}`} className="list-row"><span className="grow"><b style={{ fontWeight: 500 }}>{l.name}</b></span>
                <span className="num muted">{l.value ? money(l.value) : ""}</span><span className={daysInStage(l.stageChangedAt) >= 5 ? "overdue" : "faint"} style={{ fontSize: 12 }}>{daysInStage(l.stageChangedAt)}d</span></Link>
            ))}
          </Panel>
          <Panel title="Recently verified">
            {d.verified.length === 0 ? <Quiet>No verified payments yet.</Quiet> : d.verified.map((p) => (
              <Link key={p.id} href={`/sales/leads/${p.lead.id}`} className="list-row"><span className="tl-icon call"><Icon name="check" size={15} /></span><span className="grow">{p.lead.name}</span><b className="num">{money(p.amount)}</b></Link>
            ))}
          </Panel>
        </div>
      </div>
    </>
  );
}

// ================================================================================== ONBOARDING SPECIALIST
export async function OnboardingDashboard({ u }: { u: SessionUser }) {
  const d = await onboardingData(u);
  const held = d.meetingsHeld;
  return (
    <>
      <PageHead title={`${greeting()}, ${first(u.name)}`} sub={d.today.length ? `${d.today.length} session${d.today.length === 1 ? "" : "s"} on today.` : "No sessions today."}>
        <Link href="/sales/meetings" className="btn btn-primary"><Icon name="calendar" size={15} /> Open schedule</Link>
      </PageHead>
      <section className="grid-kpi">
        <Kpi label="Today" value={d.today.length} sub="meetings & onboarding calls" href="/sales/meetings" />
        <Kpi label="Result not logged" value={d.unlogged.length} sub={d.unlogged.length ? "happened, waiting for you" : "all up to date"} tone={d.unlogged.length ? "bad" : "good"} href="/sales/meetings" />
        <Kpi label="Onboarded this month" value={d.onboarded} sub={d.noShows ? `${d.noShows} no-show${d.noShows === 1 ? "" : "s"}` : "no no-shows"} />
        <Kpi label="Awaiting payment" value={d.awaiting.length} sub="after my onboarding" />
      </section>
      <div className="grid-60">
        <Panel title="Today’s schedule" href="/sales/meetings" hrefLabel="Full agenda"><TaskList tasks={d.today as never} empty="Nothing on today." /></Panel>
        <div className="stack">
          <Panel title="Needs a result" aside={d.unlogged.length ? "log how it went" : undefined}>
            {d.unlogged.length === 0 ? <Quiet>Everything is logged. 🎉</Quiet> : <TaskList tasks={d.unlogged as never} empty="" showDate />}
          </Panel>
          <Panel title="This month">
            <div className="list-row"><span className="grow">Meetings held</span><b className="num">{held}</b></div>
            <div className="list-row"><span className="grow">Went ahead to onboarding</span><b className="num">{d.proceeded}{held ? <span className="faint"> · {Math.round((d.proceeded / held) * 100)}%</span> : null}</b></div>
            <div className="list-row"><span className="grow">Onboarding calls done</span><b className="num">{d.onboarded}</b></div>
          </Panel>
        </div>
      </div>
      <div className="grid-eq">
        <Panel title="Coming up" aside="next 3 days"><TaskList tasks={d.upcoming as never} empty="Nothing booked for the next few days." showDate /></Panel>
        <Panel title="Waiting for payment">
          {d.awaiting.length === 0 ? <Quiet>Nobody is waiting on payment.</Quiet> : d.awaiting.map((l) => (
            <Link key={l.id} href={`/sales/leads/${l.id}`} className="list-row"><span className="grow"><b style={{ fontWeight: 500 }}>{l.name}</b><div className="muted" style={{ fontSize: 12 }}>{l.owner?.name ?? ""}</div></span>
              <span className="num muted">{l.value ? money(l.value) : ""}</span><span className={daysInStage(l.stageChangedAt) >= 5 ? "overdue" : "faint"} style={{ fontSize: 12 }}>{daysInStage(l.stageChangedAt)}d</span></Link>
          ))}
        </Panel>
      </div>
    </>
  );
}

// =================================================================================== SALES MANAGER / ADMIN
export async function ManagerDashboard({ u, users, range, onViewAs }: { u: SessionUser; users: People; range: 7 | 30 | 90; onViewAs: boolean }) {
  const [d, score, attn] = await Promise.all([dashboard(u, range), teamScoreboard(), managerAttention()]);
  const { days, elapsed } = monthRange();
  const sum = (f: (s: (typeof score)[number]) => number) => score.reduce((a, s) => a + f(s), 0);
  const tRevenue = sum((s) => s.target.revenue), tMeet = sum((s) => s.target.meetings), tCalls = sum((s) => s.target.callsPerDay);
  const revenue = sum((s) => s.revenue), meetings = sum((s) => s.meetings), callsToday = sum((s) => s.callsToday);
  const rp = pace(revenue, tRevenue, elapsed, days), mp = pace(meetings, tMeet, elapsed, days);
  const callsPct = tCalls ? Math.round((callsToday / tCalls) * 100) : 0;
  const maxStage = Math.max(1, ...d.funnel.map((f) => f.count));

  return (
    <>
      <PageHead title={`${greeting()}, ${first(u.name)}`} sub="How the team is doing this month.">
        <NewLeadButton users={users as never} canAssign meId={u.id} />
      </PageHead>
      <section className="grid-kpi">
        <Kpi label="Revenue this month" value={compactMoney(revenue)} sub={tRevenue ? `${rp.pct}% of ${compactMoney(tRevenue)} target` : "no target set"} href="/sales/payments" />
        <Kpi label="Meetings booked" value={meetings} sub={tMeet ? `${mp.pct}% of ${tMeet} target` : "this month"} />
        <Kpi label="Calls today" value={callsToday} sub={tCalls ? `${callsPct}% of ${tCalls}` : "team total"} />
        <Kpi label="Waiting for a first call" value={d.untouched} sub="leads nobody has called yet" href="/sales/leads?view=untouched" tone={d.untouched > 30 ? "bad" : undefined} />
      </section>

      <div className="grid-60">
        <Panel title="Team targets" aside={`day ${elapsed} of ${days}`}>
          <Goal label="Revenue collected" actual={revenue} target={tRevenue} fmt={compactMoney} pct={rp.pct} state={rp.state} note={tRevenue ? `expected ${compactMoney(rp.expected)} by now` : undefined} />
          <Goal label="Meetings booked" actual={meetings} target={tMeet} pct={mp.pct} state={mp.state} note={tMeet ? `expected ${mp.expected} by now` : undefined} />
          <Goal label="Calls today" actual={callsToday} target={tCalls} pct={callsPct} state={!tCalls ? "none" : callsPct >= 100 ? "done" : callsPct >= 60 ? "on" : "slightly"} />
          {!tRevenue && !tMeet && !tCalls && <p className="faint" style={{ fontSize: 12 }}>Set monthly targets on the <Link className="link" href="/sales/team">Team</Link> page to see progress here.</p>}
        </Panel>
        <Panel title="Needs your attention">
          <Alert n={attn.unassigned} text="unassigned leads in the pool" href="/sales/leads?view=unassigned" good="Every lead has an owner" />
          <Alert n={attn.stuck} text="leads stuck 7+ days in a stage" href="/sales/leads?view=stuck" good="Nothing is stuck" />
          <Alert n={attn.unlogged} text="meetings or onboarding calls with no result logged" href="/sales/meetings" good="All sessions logged" />
          <Alert n={attn.unverified} text="payments waiting for Finance to verify" href="/sales/payments" good="All payments verified" />
          <Alert n={d.overdue} text="overdue follow-ups across the team" href="/sales/follow-ups" good="No overdue follow-ups" />
        </Panel>
      </div>

      <section className="card" style={{ overflow: "hidden", marginBottom: 16 }} aria-label="Team scoreboard">
        <div className="card-pad" style={{ paddingBottom: 0 }}><div className="card-title"><span>Team scoreboard</span><span className="faint">today · month to date</span></div></div>
        <div className="table-wrap"><table>
          <thead><tr><th>Person</th><th>Calls today</th><th>Connected</th><th>Meetings (month)</th><th>Revenue (month)</th><th className="hide-sm">Waiting</th><th className="hide-sm">Overdue</th><th aria-label="View" /></tr></thead>
          <tbody>
            {score.length === 0 && <tr><td colSpan={8}><div className="empty">No reps yet — add people on the Team page.</div></td></tr>}
            {score.map((s) => {
              const cp = pace(s.callsToday, s.target.callsPerDay, 1, 1), mpp = pace(s.meetings, s.target.meetings, elapsed, days), rpp = pace(s.revenue, s.target.revenue, elapsed, days);
              return (
                <tr key={s.id}>
                  <td><span style={{ display: "inline-flex", gap: 10, alignItems: "center" }}><Avatar name={s.name} /><span><span className="primary">{s.name}</span><div className="secondary">{s.roleName}</div></span></span></td>
                  <td className="num"><b>{s.callsToday}</b>{s.target.callsPerDay ? <span className="faint"> / {s.target.callsPerDay}</span> : null}{s.target.callsPerDay ? <div className={`pace ${cp.state === "none" ? "none" : cp.pct >= 100 ? "done" : cp.pct >= 60 ? "on" : "slightly"}`} style={{ fontSize: 11 }}>{cp.pct}%</div> : null}</td>
                  <td className="num">{s.connectedToday}{s.callsToday ? <span className="faint"> · {Math.round((s.connectedToday / s.callsToday) * 100)}%</span> : null}</td>
                  <td className="num">{s.meetings}{s.target.meetings ? <span className="faint"> / {s.target.meetings}</span> : null}{s.target.meetings ? <div className={`pace ${mpp.state}`} style={{ fontSize: 11 }}>{mpp.pct}%</div> : null}</td>
                  <td className="num">{compactMoney(s.revenue)}{s.target.revenue ? <span className="faint"> / {compactMoney(s.target.revenue)}</span> : null}{s.target.revenue ? <div className={`pace ${rpp.state}`} style={{ fontSize: 11 }}>{rpp.pct}%</div> : null}</td>
                  <td className="num hide-sm">{s.waiting}</td><td className={`num hide-sm ${s.overdue ? "overdue" : ""}`}>{s.overdue}</td>
                  <td style={{ textAlign: "right" }}><Link className="btn btn-sm btn-plain" href={`/sales?as=${s.id}`}>View</Link></td>
                </tr>);
            })}
          </tbody></table></div>
      </section>

      <div className="grid-eq cols-12">
        <Panel title="Pipeline by stage" href="/sales/pipeline" hrefLabel="Open board">
          {d.funnel.map((f) => (
            <Link key={f.key} href={`/sales/leads?stage=${f.key}`} className="bar-row" style={{ gridTemplateColumns: "100px 1fr 100px" }}>
              <span>{f.label}</span><span className="bar-track"><span className="bar-fill" style={{ width: `${(f.count / maxStage) * 100}%`, "--c": f.color } as React.CSSProperties} /></span>
              <span className="num muted" style={{ textAlign: "right" }}>{f.count} · {compactMoney(f.value)}</span>
            </Link>))}
        </Panel>
        <Panel title="Stuck leads" aside="7+ days in a stage" href="/sales/leads?view=stuck">
          {attn.stuckList.length === 0 ? <Quiet>Nothing is stuck. 👏</Quiet> : attn.stuckList.map((l) => (
            <Link key={l.id} href={`/sales/leads/${l.id}`} className="list-row">
              <span className="grow"><b style={{ fontWeight: 500 }}>{l.name}</b><div className="muted" style={{ fontSize: 12 }}>{stageMeta(l.stage).label} · {l.owner?.name ?? "Unassigned"}</div></span>
              <span className="overdue num" style={{ fontSize: 13 }}>{daysInStage(l.stageChangedAt)}d</span></Link>))}
        </Panel>
      </div>
      <div className="grid-eq">
        <Panel title="Top earners" aside={`last ${range}d`}>
          {d.leaderboard.length === 0 ? <Quiet>No payments yet in this period.</Quiet> : d.leaderboard.map((l, i) => (
            <div key={l.name} className="list-row"><span className="faint num" style={{ width: 16 }}>{i + 1}</span><Avatar name={l.name} /><span className="grow ellip">{l.name}<span className="muted"> · {l.count} paid</span></span><b className="num">{money(l.value)}</b></div>))}
        </Panel>
        <Panel title="Lead sources" aside={`last ${range}d`}>
          {d.bySource.length === 0 ? <Quiet>No new leads in this period.</Quiet> : d.bySource.slice(0, 6).map((s) => (
            <div key={s.source} className="bar-row" style={{ gridTemplateColumns: "110px 1fr 28px" }}><span className="ellip">{sourceLabel(s.source)}</span>
              <span className="bar-track"><span className="bar-fill" style={{ width: `${(s.count / Math.max(1, d.bySource[0].count)) * 100}%` }} /></span><span className="num muted" style={{ textAlign: "right" }}>{s.count}</span></div>))}
        </Panel>
      </div>
      {onViewAs && null}
    </>
  );
}

// ======================================================================================== LEAD MANAGER
export async function LeadOpsDashboard({ u }: { u: SessionUser }) {
  const d = await leadOpsData();
  const maxWait = Math.max(1, ...d.balance.map((b) => b.waiting));
  const avg = d.balance.length ? d.balance.reduce((s, b) => s + b.waiting, 0) / d.balance.length : 0;
  const lopsided = d.balance.some((b) => b.waiting > avg * 1.5 + 3);
  const ag = d.aging;
  return (
    <>
      <PageHead title={`${greeting()}, ${first(u.name)}`} sub="Collect leads, hand them out fairly, and keep nothing waiting.">
        <Link href="/sales/import" className="btn"><Icon name="upload" size={15} /> Import leads</Link>
        <DistributeButton pool={d.poolTotal} people={d.balance.map((b) => ({ id: b.id, name: b.name, waiting: b.waiting }))} />
      </PageHead>
      <section className="grid-kpi">
        <Kpi label="Unassigned pool" value={d.poolTotal} sub={d.poolTotal ? "ready to distribute" : "everything is assigned"} href="/sales/leads?view=unassigned" tone={d.poolTotal > 0 ? "warn" : "good"} />
        <Kpi label="Waiting for a first call" value={d.untouchedTotal} sub={`${ag.over7 + ag.d3to7} waiting 3+ days`} href="/sales/leads?view=untouched" tone={ag.over7 ? "bad" : undefined} />
        <Kpi label="Imported this month" value={d.importedMonth} sub={`${d.batchesMonth} batch${d.batchesMonth === 1 ? "" : "es"}`} />
        <Kpi label="Time to first call" value={d.speedHours === null ? "—" : d.speedHours < 24 ? `${d.speedHours.toFixed(1)}h` : `${(d.speedHours / 24).toFixed(1)}d`} sub="average, last 7 days" />
      </section>

      <div className="grid-60">
        <section className="card" style={{ overflow: "hidden" }} aria-label="Distribution balance">
          <div className="card-pad" style={{ paddingBottom: 0 }}><div className="card-title"><span>Who has what waiting</span>{lopsided && <span className="overdue">Uneven — consider redistributing</span>}</div></div>
          <div className="table-wrap"><table>
            <thead><tr><th>Person</th><th>Waiting for first call</th><th>Open leads</th><th className="hide-sm">Oldest waiting</th></tr></thead>
            <tbody>
              {d.balance.length === 0 && <tr><td colSpan={4}><div className="empty">No reps yet.</div></td></tr>}
              {d.balance.map((b) => (
                <tr key={b.id}>
                  <td><span style={{ display: "inline-flex", gap: 10, alignItems: "center" }}><Avatar name={b.name} /><span className="primary">{b.name}</span></span></td>
                  <td style={{ minWidth: 160 }}><span className="bar-track" style={{ display: "inline-block", width: 90, verticalAlign: "middle", marginRight: 8 }}><span className="bar-fill" style={{ width: `${(b.waiting / maxWait) * 100}%` }} /></span><b className="num">{b.waiting}</b></td>
                  <td className="num">{b.open}</td><td className={`num hide-sm ${b.oldest >= 3 ? "overdue" : "muted"}`}>{b.waiting ? `${b.oldest.toFixed(1)}d` : "—"}</td>
                </tr>))}
            </tbody></table></div>
        </section>
        <div className="stack">
          <Panel title="How long leads have waited" aside="not yet called">
            {([["Under a day", ag.under1], ["1–3 days", ag.d1to3], ["3–7 days", ag.d3to7], ["Over a week", ag.over7]] as const).map(([l, n], i) => (
              <div key={l} className="bar-row" style={{ gridTemplateColumns: "96px 1fr 34px" }}><span>{l}</span>
                <span className="bar-track"><span className="bar-fill" style={{ width: `${d.untouchedTotal ? (n / d.untouchedTotal) * 100 : 0}%`, background: i === 3 ? "var(--red)" : i === 2 ? "var(--orange)" : "var(--accent)" }} /></span><span className="num muted" style={{ textAlign: "right" }}>{n}</span></div>))}
          </Panel>
          <Panel title="Data health" aside="open leads">
            <Alert n={d.noPhone} text="have no phone number" href="/sales/leads?stage=OPEN" good="Every open lead has a phone" />
            <Alert n={d.skippedMonth} text="duplicates skipped in imports this month" good="No duplicates skipped" />
            <Alert n={d.invalidMonth} text="invalid rows rejected in imports this month" good="No rejected rows" />
          </Panel>
        </div>
      </div>

      <div className="grid-eq cols-13">
        <section className="card" style={{ overflow: "hidden" }} aria-label="Source quality">
          <div className="card-pad" style={{ paddingBottom: 0 }}><div className="card-title"><span>Source quality</span><span className="faint">leads collected, last 30 days</span></div></div>
          <div className="table-wrap"><table>
            <thead><tr><th>Source</th><th>Leads</th><th>Contacted</th><th>Qualified</th><th>Meeting</th><th>Paid</th></tr></thead>
            <tbody>
              {d.sources.length === 0 && <tr><td colSpan={6}><div className="empty">No leads collected in this period</div></td></tr>}
              {d.sources.map((s) => (<tr key={s.source}><td className="primary">{sourceLabel(s.source)}</td><td className="num">{s.total}</td><td className="num">{s.contactedPct}%</td><td className="num">{s.qualifiedPct}%</td><td className="num">{s.meetingPct}%</td><td className="num"><b>{s.paidPct}%</b></td></tr>))}
            </tbody></table></div>
        </section>
        <Panel title="Recent imports" href="/sales/import" hrefLabel="Import">
          {d.batches.length === 0 ? <Quiet>No imports yet.</Quiet> : d.batches.slice(0, 5).map((b) => (
            <Link key={b.id} href={`/sales/leads?batch=${b.id}`} className="list-row"><span className="grow ellip"><b style={{ fontWeight: 500 }}>{b.name}</b><div className="muted" style={{ fontSize: 12 }}>{shortDate(b.createdAt)} · {b.total} leads</div></span>
              <span className="num muted" style={{ fontSize: 12, textAlign: "right" }}>{b.contactedPct}% worked<div>{b.winPct}% paid</div></span></Link>))}
        </Panel>
      </div>
      {d.pool.length > 0 && (
        <Panel title="Oldest in the pool" aside="unassigned">
          {d.pool.map((l) => (<Link key={l.id} href={`/sales/leads/${l.id}`} className="list-row"><span className="grow"><b style={{ fontWeight: 500 }}>{l.name}</b></span><span className="muted">{sourceLabel(l.source)}</span><span className="faint" style={{ fontSize: 12 }}>{relTime(l.createdAt)}</span></Link>))}
        </Panel>
      )}
    </>
  );
}

// ============================================================================================= FINANCE
export async function FinanceDashboard({ u }: { u: SessionUser }) {
  const d = await financeData();
  const qa = d.queueAging, wa = d.awaitingAging;
  return (
    <>
      <PageHead title={`${greeting()}, ${first(u.name)}`} sub={d.queue.length ? `${d.queue.length} payment${d.queue.length === 1 ? "" : "s"} to verify.` : "Everything received has been verified."}>
        <Link href="/sales/payments" className="btn"><Icon name="card" size={15} /> All payments</Link>
        {d.queue.length > 0 && <VerifyButton ids={d.queue.map((p) => p.id)} label={`Verify all ${d.queue.length}`} primary />}
      </PageHead>
      <section className="grid-kpi">
        <Kpi label="To verify" value={d.queue.length} sub={money(d.queueAmount)} href="/sales/payments" tone={qa.over7 ? "bad" : undefined} />
        <Kpi label="Collected this month" value={compactMoney(d.collected)} sub={`${d.collectedCount} payment${d.collectedCount === 1 ? "" : "s"}`} />
        <Kpi label="Verified this month" value={compactMoney(d.verifiedMonth)} sub={d.collected ? `${Math.round((d.verifiedMonth / d.collected) * 100)}% of collected` : "—"} />
        <Kpi label="Still to come in" value={compactMoney(d.awaitingValue)} sub={`${d.awaitingCount} lead${d.awaitingCount === 1 ? "" : "s"} awaiting payment`} />
      </section>

      <div className="grid-60">
        <section className="card" style={{ overflow: "hidden" }} aria-label="Verification queue">
          <div className="card-pad" style={{ paddingBottom: 0 }}><div className="card-title">Verification queue <span className="faint">oldest first</span></div></div>
          <div className="table-wrap"><table>
            <thead><tr><th>Lead</th><th>Amount</th><th>Reference</th><th className="hide-sm">Paid</th><th aria-label="Verify" /></tr></thead>
            <tbody>
              {d.queue.length === 0 && <tr><td colSpan={5}><div className="empty"><b>All verified</b>New payments show up here as reps record them.</div></td></tr>}
              {d.queue.slice(0, 10).map((p) => (
                <tr key={p.id}>
                  <td><Link className="link primary" href={`/sales/leads/${p.lead.id}`}>{p.lead.name}</Link><div className="secondary">{p.recordedBy?.name ? `recorded by ${p.recordedBy.name}` : ""}</div></td>
                  <td className="num"><b>{money(p.amount)}</b></td><td className="muted">{p.reference ?? <span className="overdue">none</span>}</td>
                  <td className="muted hide-sm">{shortDate(p.paidAt)}</td><td style={{ textAlign: "right" }}><VerifyButton ids={[p.id]} /></td>
                </tr>))}
            </tbody></table></div>
          {d.queue.length > 10 && <div className="pager"><span>{d.queue.length - 10} more</span><Link className="btn btn-sm" href="/sales/payments">See all</Link></div>}
        </section>
        <div className="stack">
          <Panel title="How long payments have waited" aside="to be verified">
            {([["Under a day", qa.under1], ["1–3 days", qa.d1to3], ["3–7 days", qa.d3to7], ["Over a week", qa.over7]] as const).map(([l, n], i) => (
              <div key={l} className="bar-row" style={{ gridTemplateColumns: "96px 1fr 34px" }}><span>{l}</span>
                <span className="bar-track"><span className="bar-fill" style={{ width: `${d.queue.length ? (n / d.queue.length) * 100 : 0}%`, background: i === 3 ? "var(--red)" : i === 2 ? "var(--orange)" : "var(--accent)" }} /></span><span className="num muted" style={{ textAlign: "right" }}>{n}</span></div>))}
          </Panel>
          <Panel title="By payment mode" aside="this month">
            {d.byMode.length === 0 ? <Quiet>No payments this month.</Quiet> : d.byMode.sort((a, b) => (b._sum.amount ?? 0) - (a._sum.amount ?? 0)).map((m) => (
              <div key={m.mode} className="list-row"><span className="grow">{paymentModeLabel(m.mode)}</span><span className="muted">{m._count}</span><b className="num">{money(m._sum.amount ?? 0)}</b></div>))}
          </Panel>
        </div>
      </div>

      <div className="grid-eq">
        <Panel title="Waiting to pay" aside={`${d.awaitingCount} lead${d.awaitingCount === 1 ? "" : "s"} · ${wa.over7} over a week`}>
          {d.awaiting.length === 0 ? <Quiet>Nobody is waiting to pay.</Quiet> : d.awaiting.map((l) => (
            <Link key={l.id} href={`/sales/leads/${l.id}`} className="list-row"><span className="grow"><b style={{ fontWeight: 500 }}>{l.name}</b><div className="muted" style={{ fontSize: 12 }}>{l.owner?.name ?? "Unassigned"}</div></span>
              <span className="num muted">{l.value ? money(l.value) : "—"}</span><span className={daysInStage(l.stageChangedAt) >= 5 ? "overdue" : "faint"} style={{ fontSize: 12 }}>{daysInStage(l.stageChangedAt)}d</span></Link>))}
        </Panel>
        <div className="stack">
          <Panel title="Recently verified">
            {d.recent.length === 0 ? <Quiet>Nothing verified yet.</Quiet> : d.recent.map((p) => (
              <Link key={p.id} href={`/sales/leads/${p.lead.id}`} className="list-row"><span className="tl-icon call"><Icon name="check" size={15} /></span><span className="grow">{p.lead.name}<div className="muted" style={{ fontSize: 12 }}>{p.verifiedBy?.name ? `by ${p.verifiedBy.name}` : ""}</div></span><b className="num">{money(p.amount)}</b></Link>))}
          </Panel>
          <Panel title="Voided this month"><div className="list-row"><span className="grow">{d.voidedCount} payment{d.voidedCount === 1 ? "" : "s"}</span><b className="num">{money(d.voidedAmount)}</b></div></Panel>
        </div>
      </div>
    </>
  );
}

// ============================================================================================== ADMIN
export async function AdminDashboard({ u }: { u: SessionUser }) {
  const d = await adminData();
  const total = d.roles.reduce((s, r) => s + r._count, 0);
  const linked = d.sessions.find((s) => s.status === "CONNECTED")?._count ?? 0;
  const status = (ok: boolean, good: string, bad: string) => <span className={`badge ${ok ? "up" : "overdue"}`}>● {ok ? good : bad}</span>;
  return (
    <>
      <PageHead title={`${greeting()}, ${first(u.name)}`} sub="System health, people and data quality at a glance.">
        <Link href="/sales/access" className="btn btn-primary"><Icon name="shield" size={15} /> Users &amp; access</Link>
        <Link href="/sales/settings" className="btn"><Icon name="cog" size={15} /> Settings</Link>
      </PageHead>
      <section className="grid-kpi">
        <Kpi label="Active people" value={total} sub={d.usersNeverSignedIn ? `${d.usersNeverSignedIn} never signed in` : "everyone has signed in"} href="/sales/team" />
        <Kpi label="Revenue this month" value={compactMoney(d.revenue)} sub={`${d.paidCount} payment${d.paidCount === 1 ? "" : "s"}`} href="/sales/payments" />
        <Kpi label="Open pipeline" value={compactMoney(d.pipelineValue)} sub={`${d.openCount} active leads`} href="/sales/pipeline" />
        <Kpi label="Failed sign-ins (24h)" value={d.failedLogins} sub={d.failedLogins > 10 ? "unusual — check the audit log" : "normal"} tone={d.failedLogins > 10 ? "bad" : undefined} href="/sales/audit" />
      </section>

      <div className="grid-60">
        <Panel title="System status">
          <div className="list-row"><span className="grow">Database</span>{status(true, "Connected", "Down")}</div>
          <div className="list-row"><span className="grow">WhatsApp service</span>{status(d.workerOnline, d.workerMode === "fake" ? "Online (simulated)" : "Online", "Offline")}<span className="faint" style={{ fontSize: 12 }}>{linked} linked</span></div>
          <div className="list-row"><span className="grow">Email sending (SMTP)</span>{status(d.smtp, "Configured", "Not set up")}</div>
          <div className="list-row"><span className="grow">Last import</span><span className="muted">{d.lastImport ? `${d.lastImport.name} · ${relTime(d.lastImport.createdAt)}` : "none yet"}</span></div>
        </Panel>
        <Panel title="People & access" href="/sales/access" hrefLabel="Manage">
          {d.roles.sort((a, b) => b._count - a._count).map((r) => (<div key={r.role} className="list-row"><span className="role-pill">{d.roleNames[r.role] ?? r.role}</span><span className="grow" /><b className="num">{r._count}</b></div>))}
          <div style={{ marginTop: 10 }}>
            <Alert n={d.adminCount === 1 ? 1 : 0} text="administrator only — add a second so you can’t be locked out." href="/sales/access?tab=review" good={`${d.adminCount} administrators`} />
            <Alert n={d.usersNeverSignedIn} text="never signed in" href="/sales/access?tab=users" good="Everyone has signed in" />
            <Alert n={d.staleLogins} text="haven’t signed in for 30+ days" href="/sales/access?tab=review" good="No dormant accounts" />
            <Alert n={d.tempPw} text="still on a temporary password" good="No temporary passwords left" />
          </div>
        </Panel>
      </div>

      <div className="grid-eq">
        <Panel title="Data health">
          <Alert n={d.unassigned} text="open leads have no owner" href="/sales/leads?view=unassigned" good="Every open lead has an owner" />
          <Alert n={d.noPhone} text="open leads have no phone number" href="/sales/leads?stage=OPEN" good="Every open lead has a phone" />
          <Alert n={d.stuck} text="leads stuck 14+ days in a stage" href="/sales/leads?view=stuck" good="Nothing stuck for 2 weeks" />
          <Alert n={d.unverifiedOld} text="payments unverified for 3+ days" href="/sales/payments" good="Payments are being verified promptly" />
          <Alert n={d.unloggedOld} text="sessions with no result for a day+" href="/sales/meetings" good="Sessions are being logged" />
        </Panel>
        <div className="stack">
        <Panel title="Recent access changes" href="/sales/audit" hrefLabel="Audit log">
          {d.accessChanges.length === 0 ? <Quiet>No access changes yet.</Quiet> : d.accessChanges.map((a) => (
            <div key={a.id} className="list-row"><span className="grow ellip"><span className="badge">{a.action.replace("access.", "").replace("user.", "").replace(/_/g, " ")}</span> <span className="muted">{(a.detail as { name?: string } | null)?.name ?? ""} · by {a.userName ?? "system"}</span></span><span className="faint" style={{ fontSize: 12 }}>{relTime(a.createdAt)}</span></div>))}
        </Panel>
        <Panel title="Recent activity" href="/sales/audit" hrefLabel="Audit log">
          {d.recentAudit.length === 0 ? <Quiet>Nothing yet.</Quiet> : d.recentAudit.map((a) => (
            <div key={a.id} className="list-row"><span className="grow ellip"><span className="badge">{a.action}</span> <span className="muted">{a.userName ?? "system"}</span></span><span className="faint" style={{ fontSize: 12 }}>{relTime(a.createdAt)}</span></div>))}
        </Panel>
        </div>
      </div>
      <p className="faint" style={{ fontSize: 12 }}>Tip: use “View as” above to open any person’s dashboard and see exactly what they see. {dateTime(new Date())}</p>
    </>
  );
}
