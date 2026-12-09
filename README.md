# Misconception X-Ray

**Don't just find the mistake. Understand the mind behind it.**

**▶ Try it live: https://23f2004336.github.io/misconception-xray/** (free, no sign-up)

Most maths checkers tell a student *that* an answer is wrong. Misconception X-Ray finds the exact
line where the reasoning broke, names the hidden belief that caused it, proves with numbers the
student can play with that the belief is false, and then works out whether it was a one-off slip
or a habit.

It runs entirely in the browser. It needs no account, makes no AI service calls and costs nothing
to run. Student data never leaves the device. Every verdict comes from deterministic maths.

![Step X-Ray finds the line where the reasoning breaks](docs/screenshots/02-xray-result.png)

**Demo video:** [docs/demo.mp4](docs/demo.mp4) (52 seconds, captioned, no audio)

---

## The four features

### 1. Step X-Ray
Type a problem and your working, line by line. Each line is checked against the line before. The
first line that is not equivalent is marked **Breaks here**, and the change is matched against a
library of 23 known algebra misconceptions. A step can hold two mistakes at once, for example
squaring term by term *and* dropping a sign; both are found.

![A misconception explained](docs/screenshots/03-misconception-card.png)

### 2. Prove it
A misconception can feel right because it sometimes *does* give the right answer. Drag the sliders
and watch the two sides disagree, live. The app also searches for the values where the false rule
happens to work, such as `x = 0`, and explains that this coincidence is what makes the mistake
convincing.

![Prove it with numbers](docs/screenshots/04-prove-it.png)

### 3. Diagnostic Detective
One wrong answer could be a slip. The Detective asks a few short questions, each chosen so that
different beliefs predict different answers (it picks the question with the highest expected
information gain). After each answer it updates the probabilities of every explanation, shown live
on the case board, and stops once it is confident or the questions run out.

| Before answering | Case closed |
|---|---|
| ![Detective question](docs/screenshots/05-detective-question.png) | ![Detective verdict](docs/screenshots/06-detective-verdict.png) |

### 4. Personal Misconception Map
Every X-Ray and Detective answer adds evidence to a personal map: which misconceptions keep coming
back, which are improving, and which concepts are secure. There is also a learning-progress chart.
The map is stored in the browser's own database (IndexedDB). It can be exported to a file,
imported again, or deleted with one click.

| Overview | Topic map |
|---|---|
| ![Map overview](docs/screenshots/07-map.png) | ![Topic map](docs/screenshots/08-map-topics.png) |

It works on phones too:

<img src="docs/screenshots/09-mobile-xray.png" alt="Step X-Ray on a phone" width="320">

---

## How it works

```mermaid
flowchart LR
  UI["React UI<br/>(MathLive input)"] -- "steps as LaTeX" --> W
  subgraph W["Web Worker (off the main thread)"]
    P["Parser<br/>(Compute Engine, parse only)"] --> A["Our expression tree"]
    A --> E["Equivalence check<br/>(random identity testing)"]
    A --> M["Mal-rule matcher<br/>(23 misconceptions)"]
    M --> C["Counterexample &<br/>coincidence finder"]
    A --> D["Detective<br/>(Bayesian, info gain)"]
  end
  W -- "diagnosis, proofs" --> UI
  UI -- "evidence" --> DB[("IndexedDB<br/>on this device")]
```

1. **Parsing.** The CortexJS Compute Engine turns the LaTeX from the maths keyboard into a tree.
   We use it *only* as a parser and convert its output into our own small expression tree, so
   every later decision is made by code in this repository that we can test.
2. **Is this step correct?** Two expressions are compared by evaluating both at 24 random points
   (seeded, so results are repeatable). If two polynomial-like expressions differ, they almost
   never agree at random points (the Schwartz–Zippel lemma). A step counts as *equivalent* only
   if both sides agree to within 1 part in a billion at enough points. It is marked *wrong* only
   if they disagree at three or more points. Anything in between is reported as "couldn't check",
   never as wrong.
3. **Which misconception?** Each misconception is written as a *mal-rule*: a rewrite that applies
   the false belief, for example `(a+b)² → a² + b²`. The engine applies every mal-rule (and pairs
   of them, for double mistakes) to every part of the previous line. It then tests which rewritten
   versions are equivalent to what the student actually wrote.
4. **Proof.** For a matched misconception, the engine searches for a value where the two sides
   clearly differ (the counterexample) and for values where they happen to agree (the
   coincidences).
5. **Detective.** Each candidate belief, plus "no misconception, just a slip", has a probability.
   For each possible question the engine predicts every belief's answer. It then asks the question
   whose answer is expected to reduce uncertainty the most, and updates with Bayes' rule. Slips
   are allowed for: a student with a misconception doesn't show it every time, and anyone can
   make an unrelated mistake. So a single answer never "convicts" anyone. It stops at 90%
   confidence, or after at most 8 questions.
6. **Map.** For every misconception we count the times it was shown and the times it was avoided.
   How strongly it seems to be held is the smoothed ratio `(shown+1)/(shown+avoided+3)`. One
   wrong answer never labels a student, and avoiding the trap later brings the score down.

All the heavy work runs in a Web Worker, so typing stays smooth.

## Correctness first

The project rule was: **never mark correct mathematical work as incorrect.** It is enforced by tests,
not by hope.

- **496 automated tests** (Vitest), including a golden set of 19 buggy workings that must each be
  diagnosed correctly, and 17 correct workings that must **never** be flagged.
- Every one of the 23 mal-rules has examples that must be detected, and non-examples that must not.
- The Detective is tested by simulating students. With a 10% random-slip rate it names the right
  misconception in **92.2%** of simulated cases (106 of 115: 23 misconceptions × 5 seeds), after
  **3.1 questions** on average. Without slips, it finds every misconception, and it always clears
  a student who has none.
- Worst-case diagnosis time in the tests: **16 ms**.
- Stored data is validated on import: unknown misconceptions are dropped and malformed files are
  rejected.

## Privacy

- No account, no login, no cookies, no analytics, no tracking.
- Nothing is ever sent to a server. The page loads only its own files, and all the maths runs on
  the device.
- The map lives only in this browser's IndexedDB. Export, import and delete are on the map page.

## Limitations (honest list)

- **Expressions only.** It checks simplification and expansion steps, not equations (`2x + 3 = 7`)
  or inequalities yet.
- **23 misconceptions in algebra**: brackets, powers, fractions, roots, negative signs and
  collecting terms. An unrecognised mistake is still marked as a break, with a numeric proof, but
  is not named.
- **One misconception per Detective investigation.** It looks for the single belief that best
  explains the answers. A student with two misconceptions in one topic needs a second
  investigation.
- The Detective's 92% figure comes from simulated students, not a classroom study.
- English only. Not yet tested on real phones (only in a phone-sized browser) or with screen
  readers, although the interface uses labelled controls, status text paired with icons, and a
  table view for the chart.

## Run it locally

Needs Node.js 20.19+ or 22.12+.

```bash
npm install        # also copies MathLive's fonts into public/
npm run dev        # http://localhost:5173
npm test           # 496 tests
npm run build      # type-check + production build into dist/
```

The build uses relative paths, so `dist/` can be served from any folder, including GitHub Pages.
`.github/workflows/ci-and-pages.yml` runs the tests and the build on every push. On `main` it
publishes `dist/` to GitHub Pages (enable *Settings → Pages → Source: GitHub Actions* once).

### Regenerating the screenshots and video

```bash
npm run build
node scripts/serve-subpath.mjs                 # serves dist/ at http://localhost:4173/misconception-x-ray/
node scripts/capture-demo.mjs                  # docs/screenshots/*.png
node scripts/capture-demo.mjs --video          # docs/demo.mp4 (needs ffmpeg on PATH)
```

These scripts drive headless Chrome or Edge with a fresh temporary profile. They need no extra
packages.

## Project structure

```
src/
  engine/      pure TypeScript maths, no UI (fully unit-tested)
    parse.ts          LaTeX → our expression tree (Compute Engine as parser only)
    ast.ts, tree.ts   the expression tree and helpers to walk and rewrite it
    evaluate.ts       numeric evaluation
    equivalence.ts    random identity testing
    malrules.ts       the 23 misconceptions: rewrite, explanation, fix
    diagnose.ts       finds the broken step and the mal-rules that explain it
    counterexample.ts counterexamples and coincidences ("Prove it")
    detective.ts      Bayesian question selection and updating
    problems.ts       question templates for the Detective
    profile.ts, insights.ts  the Misconception Map's evidence and trends
  worker/      runs the engine in a Web Worker (api.ts, client.ts)
  storage/     IndexedDB store, export/import validation
  app/         React screens and components
scripts/       MathLive asset copy, sub-path server, demo capture
docs/          screenshots, demo video, demo script
```

`poc.html` (with `src/poc/`) is a developer page from the early engine prototype. It works with
`npm run dev`, but it is not part of the production build.

## Key decisions, in plain words

- **No AI model for the maths.** A language model can sound confident and be wrong. A student
  told that their correct work is wrong loses trust quickly. Evaluating expressions at numbers
  gives an answer we can test and repeat. It is also free, works offline and keeps data private.
- **Our own expression tree.** Mal-rules need to "misapply" algebra on purpose. Doing that on a
  small tree we control is simpler and easier to test than doing it inside a computer algebra
  system.
- **Numbers as proof.** "Try x = 2: you get 25 and 13" convinces a student more than a rule
  quoted at them, and it is exactly what the equivalence check already computes.
- **A Web Worker.** The parser is large (about 5 MB). Loading it in the background keeps the page
  responsive from the first second.

## Research roots

- J. S. Brown & R. R. Burton (1978), *Diagnostic models for procedural bugs in basic mathematical
  skills*, Cognitive Science: the BUGGY model of systematic errors.
- D. Sleeman (1984), *An attempt to understand students' understanding of basic algebra*,
  Cognitive Science: mal-rules.
- J. T. Schwartz (1980) and R. Zippel (1979): probabilistic polynomial identity testing.

## Credits and licences

Built with [React](https://react.dev) (MIT), [Vite](https://vite.dev) (MIT),
[Tailwind CSS](https://tailwindcss.com) (MIT), [MathLive](https://cortexjs.io/mathlive/) (MIT),
[CortexJS Compute Engine](https://cortexjs.io/compute-engine/) (MIT),
[idb](https://github.com/jakearchibald/idb) (ISC) and [Vitest](https://vitest.dev) (MIT).
Fonts: Fraunces and Inter (SIL Open Font License 1.1), via Fontsource.

This project is released under the [MIT License](LICENSE).
