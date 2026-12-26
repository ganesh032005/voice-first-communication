// Runs the candidate's code away from the page, so a mistake (or an endless loop) can't freeze or reach the app.
// The page stops this worker when a run takes too long. The server gives this file its own, looser security policy,
// because running code someone typed needs eval (JavaScript) and WebAssembly (Python).

const MAX_LOGS = 200;
const MAX_TEXT = 2000;
let pyodide = null;
let pyLoading = null;

const short = (s) => (s.length > MAX_TEXT ? `${s.slice(0, MAX_TEXT)}…` : s);

self.onmessage = async ({ data }) => {
  const { id, type } = data;
  try {
    if (type === 'warm') {
      if (data.language === 'python') await loadPython();
      self.postMessage({ id, ok: true });
      return;
    }
    const out = data.language === 'python' ? await runPython(data) : runJavaScript(data);
    self.postMessage({ id, ok: true, ...out });
  } catch (e) {
    self.postMessage({ id, ok: false, error: short(String(e?.message || e)) });
  }
};

// ---------- JavaScript ----------
function show(value) {
  if (typeof value === 'string') return value;
  if (value === undefined) return 'undefined';
  try { return JSON.stringify(value); } catch { return String(value); }
}

// Values that can be sent back to the page and compared. Anything else is shown as text.
function plain(value, depth = 0) {
  if (value === undefined) return { undefined: true };
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : String(value);
  if (typeof value === 'bigint') return Number(value);
  if (depth > 20) return '…';
  if (Array.isArray(value)) return value.map((v) => plain(v, depth + 1));
  if (value instanceof Set) return [...value].map((v) => plain(v, depth + 1));
  if (value instanceof Map) return Object.fromEntries([...value].map(([k, v]) => [String(k), plain(v, depth + 1)]));
  if (typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plain(v, depth + 1)]));
  return String(value);
}

function errorText(e) {
  const line = String(e?.stack || '').match(/<anonymous>:(\d+):\d+/);
  // The code is wrapped in a function with two lines of its own above it.
  const at = line ? Number(line[1]) - 2 : 0;
  return `${e?.name || 'Error'}: ${e?.message || e}${at > 0 ? ` (line ${at})` : ''}`;
}

function runJavaScript({ code, fn, tests }) {
  const logs = [];
  const log = (...args) => { if (logs.length < MAX_LOGS) logs.push(short(args.map(show).join(' '))); };
  const fakeConsole = { log, info: log, warn: log, error: log, debug: log, table: log };
  let solution;
  try {
    // eslint-disable-next-line no-new-func
    const factory = new Function('console', `"use strict";\n${code}\n;return typeof ${fn} === 'function' ? ${fn} : undefined;`);
    solution = factory(fakeConsole);
  } catch (e) {
    return { fatal: errorText(e), logs };
  }
  if (typeof solution !== 'function') return { fatal: `Define a function called ${fn}.`, logs };
  const results = tests.map((args) => {
    const start = performance.now();
    try {
      const got = solution(...structuredClone(args));
      return { got: plain(got), ms: Math.round((performance.now() - start) * 10) / 10 };
    } catch (e) {
      return { error: short(errorText(e)) };
    }
  });
  return { results, logs };
}

// ---------- Python ----------
function loadPython() {
  if (pyodide) return pyodide;
  pyLoading ||= (async () => {
    const { loadPyodide } = await import('/vendor/pyodide/pyodide.mjs');
    pyodide = await loadPyodide({ indexURL: '/vendor/pyodide/', stdout: () => {}, stderr: () => {} });
    return pyodide;
  })();
  return pyLoading;
}

// Runs every test inside Python and sends back JSON, so values keep their Python meaning (tuples become lists).
const HARNESS = `
import json, time, traceback

def _cs_where(e):
    frames = [f for f in traceback.extract_tb(e.__traceback__) if f.filename == 'solution.py']
    return f" (line {frames[-1].lineno})" if frames else ""

def _cs_plain(o):
    if isinstance(o, (set, frozenset)):
        return list(o)
    if isinstance(o, dict):
        return {str(k): v for k, v in o.items()}
    return repr(o)

_cs_user = {'__name__': '__main__'}
try:
    exec(compile(_cs_code, 'solution.py', 'exec'), _cs_user)
except BaseException as e:
    _cs_out = json.dumps({'fatal': ''.join(traceback.format_exception_only(type(e), e)).strip()})
else:
    _cs_f = _cs_user.get(_cs_fn)
    if not callable(_cs_f):
        _cs_out = json.dumps({'fatal': f'Define a function called {_cs_fn}.'})
    else:
        _cs_res = []
        for _cs_args in json.loads(_cs_tests):
            _cs_t = time.perf_counter()
            try:
                _cs_got = _cs_f(*_cs_args)
                _cs_ms = round((time.perf_counter() - _cs_t) * 1000, 1)
                try:
                    json.dumps(_cs_got, default=_cs_plain)
                    _cs_res.append({'got': _cs_got, 'ms': _cs_ms, 'none': _cs_got is None})
                except (TypeError, ValueError):
                    _cs_res.append({'got': repr(_cs_got), 'ms': _cs_ms})
            except BaseException as e:
                _cs_res.append({'error': f"{type(e).__name__}: {e}{_cs_where(e)}"})
        _cs_out = json.dumps({'results': _cs_res}, default=_cs_plain)
`;

async function runPython({ code, fn, tests }) {
  const py = await loadPython();
  const logs = [];
  const log = (line) => { if (logs.length < MAX_LOGS) logs.push(short(line)); };
  py.setStdout({ batched: log });
  py.setStderr({ batched: log });
  const scope = py.globals.get('dict')();
  try {
    scope.set('_cs_code', code);
    scope.set('_cs_fn', fn);
    scope.set('_cs_tests', JSON.stringify(tests));
    await py.runPythonAsync(HARNESS, { globals: scope });
    const out = JSON.parse(scope.get('_cs_out'));
    if (out.results) for (const r of out.results) { if (r.none) r.got = { none: true }; delete r.none; }
    return { ...out, logs };
  } finally {
    scope.destroy();
  }
}
