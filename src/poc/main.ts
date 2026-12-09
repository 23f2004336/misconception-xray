/**
 * Developer-only proof of concept: MathLive input -> full working analysis.
 * This page will be replaced by the real React UI.
 */
import { MathfieldElement, convertLatexToMarkup } from 'mathlive';
import 'mathlive/static.css'; // styles for math rendered outside an input field
import { variables } from '../engine/ast';
import { compareAt, findCoincidences, findCounterexample } from '../engine/counterexample';
import { analyzeWorking, type RuleApplication, type StepReport } from '../engine/diagnose';
import {
  answerQuestion,
  detectiveStatus,
  nextQuestion,
  NONE,
  rankedBeliefs,
  startFromSuspects,
  startFromTopic,
  type DetectiveState,
  type Question,
} from '../engine/detective';
import { frequentMisconceptions, overview, progressSeries, strengths } from '../engine/insights';
import { RULES_BY_ID, TOPICS, type Topic } from '../engine/malrules';
import { evidenceFromDiagnosis, recordEvidence, summarise, type Profile } from '../engine/profile';
import { openStore, type Store } from '../storage/store';

MathfieldElement.soundsDirectory = null; // no keypress sounds
// Fonts are copied into public/ by scripts/copy-mathlive-assets.mjs.
// BASE_URL keeps this working when deployed under a sub-path (e.g. GitHub Pages).
MathfieldElement.fontsDirectory = `${import.meta.env.BASE_URL}mathlive-fonts`;

const INITIAL = ['(x+3)^2-(x-1)', 'x^2+9-x-1', 'x^2-x+8', ''];
const fieldsEl = document.getElementById('fields')!;
const reportEl = document.getElementById('report')!;

// Create fields only AFTER configuration, so fonts load from the right place.
const fields = INITIAL.map((latex, i) => {
  const row = document.createElement('div');
  row.className = 'row';
  const label = document.createElement('label');
  label.textContent = i === 0 ? 'Problem' : `Step ${i}`;
  const field = new MathfieldElement();
  field.value = latex;
  field.setAttribute('aria-label', label.textContent);
  field.addEventListener('input', update);
  row.append(label, field);
  fieldsEl.append(row);
  return field;
});

const math = (latex: string): string => convertLatexToMarkup(latex);
const escape = (s: string): string => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

const fmt = (v: number): string => (Number.isInteger(v) ? String(v) : v.toFixed(3).replace(/0+$/, ''));
const assignment = (vals: Record<string, number>): string =>
  Object.entries(vals)
    .map(([k, v]) => `${k} = ${fmt(v)}`)
    .join(', ');

/** "Prove it" block for one mistake, with sliders. Sliders are wired up after render. */
const sliderJobs: (() => void)[] = [];
let proofId = 0;
function renderProof(app: RuleApplication): string {
  const c = findCounterexample(app.before, app.after);
  if (!c) return '';
  const id = `proof-${proofId++}`;
  const coincidences = findCoincidences(app.before, app.after);
  const vars = [...new Set([...variables(app.before), ...variables(app.after)])].sort();
  const sliders = vars
    .map((v) => `<label>${v} <input type="range" min="-5" max="10" step="1" value="${c.values[v]}" data-var="${v}"></label>`)
    .join(' ');
  sliderJobs.push(() => {
    const box = document.getElementById(id)!;
    const out = box.querySelector('.live')!;
    const refresh = () => {
      const values: Record<string, number> = {};
      box.querySelectorAll<HTMLInputElement>('input[data-var]').forEach((i) => (values[i.dataset.var!] = Number(i.value)));
      const r = compareAt(app.before, app.after, values);
      out.innerHTML = !r.defined
        ? `${assignment(values)}: undefined here (e.g. dividing by zero)`
        : `${assignment(values)}: ${math(app.beforeLatex)} = <b>${fmt(r.original)}</b> &nbsp; vs &nbsp; ${math(app.afterLatex)} = <b>${fmt(r.mistaken)}</b> &nbsp; ${r.equal ? '⚠️ equal here — a coincidence!' : '❌ different'}`;
    };
    box.querySelectorAll('input').forEach((i) => i.addEventListener('input', refresh));
    refresh();
  });
  const co = coincidences.length
    ? `<p class="muted"><b>Why it can seem to work:</b> it happens to give the right answer when ${coincidences.map(assignment).join(' or ')}.</p>`
    : '';
  return `<div class="proof" id="${id}">
      <p><b>Prove it:</b> try ${assignment(c.values)}.<br>
      ${math(c.original.substitutedLatex)} = <b>${fmt(c.original.value)}</b>, but ${math(c.mistaken.substitutedLatex)} = <b>${fmt(c.mistaken.value)}</b>.</p>
      ${co}
      <p class="muted">Try your own values: ${sliders}</p>
      <p class="live"></p>
    </div>`;
}

function renderStep(s: StepReport): string {
  const head = `<div class="status">Step ${s.index} · ${s.status}</div>`;
  if (s.status !== 'error' || !s.diagnosis) {
    const msg = s.parse.ok ? '' : `<p class="muted">${escape(s.parse.message)}</p>`;
    return `<div class="step ${s.status}">${head}${msg}</div>`;
  }
  if (s.diagnosis.kind === 'unrecognised') {
    return `<div class="step error">${head}<p class="title">This step doesn't follow from the previous one.</p>
      <p class="muted">We can't name the exact misconception for this one yet.</p></div>`;
  }
  const [best, ...others] = s.diagnosis.explanations;
  const parts = best!.applications.map((app) => {
    const rule = RULES_BY_ID.get(app.ruleId)!;
    return `<p class="title">${escape(rule.title)}</p>
      <p>${math(app.beforeLatex)} &nbsp;became&nbsp; ${math(app.afterLatex)}</p>
      ${renderProof(app)}
      <p class="muted"><b>Wrong rule:</b> ${math(rule.wrongLatex)} &nbsp; <b>Correct:</b> ${math(rule.correctLatex)}</p>
      <p class="muted"><b>Why it feels right:</b> ${escape(rule.whyItFeelsRight)}</p>
      <p class="muted"><b>How to fix it:</b> ${escape(rule.howToFix)}</p>`;
  });
  const suspects = [...new Set(s.diagnosis.explanations.filter((e) => e.applications.length === 1).map((e) => e.applications[0]!.ruleId))];
  const alt = others.length
    ? `<p class="alt">Other possible explanations: ${others
        .map((e) => e.applications.map((a) => RULES_BY_ID.get(a.ruleId)!.title).join(' + '))
        .map(escape)
        .join('; ')}</p>
       ${suspects.length > 1 ? `<button data-suspects="${suspects.join(',')}">🔎 Investigate which one it is</button>` : ''}`
    : '';
  return `<div class="step error">${head}${parts.join('')}${alt}</div>`;
}

function update(): void {
  const latex = fields.map((f) => f.value).filter((v, i) => i === 0 || v.trim() !== '');
  const t0 = performance.now();
  const a = analyzeWorking(latex);
  const ms = (performance.now() - t0).toFixed(0);
  const summary =
    a.firstErrorIndex === null
      ? '✅ No broken steps found.'
      : `❌ The reasoning breaks at step ${a.firstErrorIndex}.`;
  const final = a.finalAnswerCorrect === null ? '' : a.finalAnswerCorrect ? ' Final answer is correct.' : ' Final answer is not equal to the problem.';
  sliderJobs.length = 0;
  reportEl.innerHTML = `<p><b>${summary}</b>${final} <span class="alt">(${ms} ms)</span></p>${a.steps.map(renderStep).join('')}`;
  sliderJobs.forEach((job) => job());
  reportEl.querySelectorAll<HTMLButtonElement>('button[data-suspects]').forEach((b) =>
    b.addEventListener('click', () => startDetective(startFromSuspects(b.dataset.suspects!.split(',')))),
  );
}

// ---------------------------------------------------------------------------
// Diagnostic Detective panel
// ---------------------------------------------------------------------------

const detectiveEl = document.getElementById('detective')!;
const topicSelect = document.getElementById('topic') as HTMLSelectElement;
for (const [id, t] of Object.entries(TOPICS)) topicSelect.add(new Option(t.label, id));
document.getElementById('start-topic')!.addEventListener('click', () =>
  startDetective(startFromTopic(topicSelect.value as Topic, { seed: Date.now() % 100000 })),
);

let dState: DetectiveState | null = null;
let dQuestion: Question | null = null;
let dFeedback = '';

const label = (id: string): string => (id === NONE ? 'No misconception (just a slip)' : RULES_BY_ID.get(id)!.title);

function startDetective(state: DetectiveState): void {
  dState = state;
  dFeedback = '';
  dQuestion = nextQuestion(state);
  renderDetective();
}

function renderDetective(): void {
  if (!dState) return;
  const status = detectiveStatus(dState);
  const bars = rankedBeliefs(dState)
    .slice(0, 6)
    .map(
      (b) => `<div class="bar"><span>${escape(label(b.id))}</span>
        <div class="track"><div class="fill" style="width:${(b.probability * 100).toFixed(1)}%"></div></div>
        <span>${(b.probability * 100).toFixed(0)}%</span></div>`,
    )
    .join('');
  const finished = status.done || !dQuestion;
  const body = finished
    ? `<p class="title">${status.leader === NONE ? '✅ No misconception found — the earlier mistake looks like a slip.' : `🔎 Verdict: ${escape(label(status.leader))}`}
       <span class="alt">(${(status.confidence * 100).toFixed(0)}% confident after ${dState.history.length} question${dState.history.length === 1 ? '' : 's'})</span></p>`
    : `<p class="muted">Question ${dState.history.length + 1} — ${dQuestion!.instruction}:</p>
       <div class="question">${math(dQuestion!.problemLatex)}</div>
       <div id="answer-slot"></div> <button id="submit-answer">Check</button>`;
  detectiveEl.innerHTML = `${dFeedback ? `<p>${dFeedback}</p>` : ''}${body}<div style="margin-top:12px">${bars}</div>`;

  if (!finished) {
    const field = new MathfieldElement();
    field.setAttribute('aria-label', 'Your answer');
    document.getElementById('answer-slot')!.append(field);
    const submit = () => submitAnswer(field.value);
    document.getElementById('submit-answer')!.addEventListener('click', submit);
    field.addEventListener('keydown', (e) => e.key === 'Enter' && submit());
  }
}

function submitAnswer(latex: string): void {
  if (!dState || !dQuestion) return;
  const r = answerQuestion(dState, dQuestion, latex);
  switch (r.outcome.kind) {
    case 'invalid':
      dFeedback = `⚠️ ${escape(r.outcome.message)}`;
      renderDetective();
      return;
    case 'unchanged':
      dFeedback = '⚠️ That is the question itself — try to simplify it.';
      renderDetective();
      return;
    case 'correct':
      dFeedback = `✅ Correct: ${math(dQuestion.answerLatex)}`;
      break;
    case 'predicted':
      dFeedback = `❌ Not quite — the answer is ${math(dQuestion.answerLatex)}. Your answer matches: <b>${r.outcome.ruleIds.map(label).map(escape).join(' / ')}</b>`;
      break;
    case 'other':
      dFeedback = `❌ Not quite — the answer is ${math(dQuestion.answerLatex)}.`;
      break;
  }
  dState = r.state;
  dQuestion = detectiveStatus(dState).done ? null : nextQuestion(dState);
  renderDetective();
  void saveEvidence(r.evidence, {
    at: Date.now(),
    kind: 'detective',
    latex: [r.state.history.at(-1)!.question.problemLatex, latex],
    ruleIds: r.evidence.filter((e) => e.exhibited).map((e) => e.ruleId),
    correct: r.outcome.kind === 'correct',
  });
}

// ---------------------------------------------------------------------------
// Profile + on-device storage
// ---------------------------------------------------------------------------

let store: Store | null = null;
let profile: Profile | null = null;
const mapEl = document.getElementById('map')!;

async function saveEvidence(evidence: Parameters<typeof recordEvidence>[1], activity: Parameters<Store['addActivity']>[0]) {
  if (!store || !profile) return;
  profile = recordEvidence(profile, evidence, activity.at);
  await store.saveProfile(profile);
  await store.addActivity(activity);
  await renderMap();
}

async function renderMap(): Promise<void> {
  if (!store || !profile) return;
  const o = overview(profile);
  const topics = summarise(profile)
    .map((t) => `${escape(t.label)}: ${t.mastery === null ? 'not tested yet' : `${Math.round(t.mastery * 100)}% handled correctly`}`)
    .join(' · ');
  const freq = frequentMisconceptions(profile)
    .map((r) => `<li>${escape(r.title)} — shown ${r.exhibited}×, avoided ${r.avoided}× <span class="alt">(${r.trend})</span></li>`)
    .join('');
  const good = strengths(profile).map((r) => escape(r.title)).join(', ');
  const series = progressSeries(profile).map((p) => '▁▂▃▄▅▆▇█'[Math.min(7, Math.floor(p.accuracy * 8))]).join('');
  const recent = await store.listActivity(5);
  mapEl.innerHTML = `
    <p class="muted">${store.persistent ? '💾 Saved on this device (IndexedDB)' : '⚠️ Storage unavailable — progress will be lost when this tab closes'}</p>
    <p><b>${o.opportunities}</b> chances recorded · <b>${o.misconceptionsSeen}</b> misconceptions seen · <b>${o.secure}</b> secure · <b>${o.overcome}</b> overcome</p>
    <p class="muted">${topics}</p>
    <p><b>Work on:</b></p><ul>${freq || '<li class="alt">nothing yet</li>'}</ul>
    <p><b>Strengths:</b> ${good || '<span class="alt">none yet</span>'}</p>
    <p><b>Progress:</b> <span style="font-size:20px;letter-spacing:1px">${series || '—'}</span></p>
    <p class="alt">Recent activity: ${recent.map((a) => `${a.kind}${a.correct ? ' ✅' : a.correct === false ? ' ❌' : ''}`).join(', ') || 'none'}</p>`;
}

document.getElementById('save-check')!.addEventListener('click', () => {
  const latex = fields.map((f) => f.value).filter((v, i) => i === 0 || v.trim() !== '');
  const a = analyzeWorking(latex);
  const evidence = a.steps.flatMap((s) => evidenceFromDiagnosis(s.diagnosis));
  void saveEvidence(evidence, {
    at: Date.now(),
    kind: 'xray',
    latex,
    ruleIds: evidence.map((e) => e.ruleId),
    correct: a.finalAnswerCorrect,
  });
});

document.getElementById('export')!.addEventListener('click', async () => {
  if (!store) return;
  const blob = new Blob([await store.exportAll()], { type: 'application/json' });
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'misconception-x-ray.json' });
  link.click();
  URL.revokeObjectURL(link.href);
});

document.getElementById('delete')!.addEventListener('click', async () => {
  if (!store || !confirm('Delete all your Misconception X-Ray data from this device? This cannot be undone.')) return;
  await store.clearAll();
  profile = await store.loadProfile();
  await renderMap();
});

void (async () => {
  store = await openStore();
  profile = await store.loadProfile();
  await renderMap();
})();

update();
