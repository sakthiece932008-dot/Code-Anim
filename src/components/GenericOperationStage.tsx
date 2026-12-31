import { memo, useMemo } from 'react';
import {
  ArrowRight,
  Calculator,
  Database,
  GitBranch,
  ListPlus,
  Repeat,
  Terminal,
} from 'lucide-react';
import type { ReconstructedFrame } from '../lib/replayEngine';
import { formatValue } from '../lib/explain';

export interface ParsedArithmeticOperation {
  kind: 'expression';
  targetVar: string | null;
  leftLabel: string;
  leftValue: string;
  operatorSymbol: string;
  rightLabel: string;
  rightValue: string;
  resultValue: string;
}

export interface ParsedUnaryOperation {
  kind: 'transition';
  targetVar: string;
  beforeValue: string;
  afterValue: string;
  label: string;
}

export interface ParsedBranchOperation {
  kind: 'condition';
  expression: string;
  outcome: boolean | null;
}

export interface ParsedLoopOperation {
  kind: 'loop';
  summary: string;
}

export type GenericVisualOperation =
  | ParsedArithmeticOperation
  | ParsedUnaryOperation
  | ParsedBranchOperation
  | ParsedLoopOperation;

const OP_DISPLAY: Record<string, string> = {
  '*': '×',
  '/': '÷',
  '//': '÷',
  '+': '+',
  '-': '−',
  '%': 'mod',
  '**': '^',
  '^': '^',
  '.': '+',
};

const OP_WORD: Record<string, string> = {
  '×': 'Multiply',
  '÷': 'Divide',
  '+': 'Combine',
  '−': 'Subtract',
  mod: 'Find remainder',
  '^': 'Raise to power',
};

function cleanVarName(raw: string): string {
  return raw.replace(/^\$/, '').trim();
}

function resolveOperandDisplay(
  token: string,
  prevVars: Record<string, unknown>,
  currVars: Record<string, unknown>
): { label: string; value: string } {
  const t = token.trim();
  const lookup = cleanVarName(t);
  if (/^-?\d+(?:\.\d+)?$/.test(t)) {
    return { label: 'number', value: t };
  }
  if (/^["'`].*["'`]$/.test(t)) {
    return { label: 'text', value: t };
  }
  if (/^(?:true|false|True|False)$/.test(t)) {
    return { label: 'flag', value: t.toLowerCase() === 'true' ? 'yes (true)' : 'no (false)' };
  }
  if (Object.prototype.hasOwnProperty.call(prevVars, lookup)) {
    return { label: t, value: formatValue(prevVars[lookup]) };
  }
  if (Object.prototype.hasOwnProperty.call(currVars, lookup)) {
    return { label: t, value: formatValue(currVars[lookup]) };
  }
  if (Object.prototype.hasOwnProperty.call(prevVars, t)) {
    return { label: t, value: formatValue(prevVars[t]) };
  }
  if (Object.prototype.hasOwnProperty.call(currVars, t)) {
    return { label: t, value: formatValue(currVars[t]) };
  }
  return { label: t, value: t };
}

/**
 * Pure, universal data-driven extractor that derives clear visual operations
 * directly from the active source line and live trace values across ANY language:
 * JavaScript, TypeScript, Python, Java, C, C++, Go, Rust, C#, Kotlin, Swift,
 * PHP, Ruby, SQL, R, Lua, Dart, Scala, Bash, and more.
 */
export function extractGenericVisualOperation(
  sourceLine: string,
  frame: ReconstructedFrame,
  prevFrame: ReconstructedFrame | null
): GenericVisualOperation | null {
  const line = sourceLine
    .trim()
    .replace(/;$/, '')
    .replace(/\s*(?:\/\/|#).*$/, '')
    .trim();
  if (!line) return null;

  const currVars = frame.step.vars || {};
  const prevVars = prevFrame?.step.vars || {};

  // 1. Compound assignment across languages: total += i, $count *= 2, score .= "!"
  const compoundMatch = line.match(
    /^(?:(?:let|const|var|mut|int|double|float|long|short|auto|String|string|val)\s+)*(\$?[A-Za-z_]\w*)\s*(\/\/|\*\*|[+\-*/%.])=\s*(.+)$/
  );
  if (compoundMatch) {
    const target = cleanVarName(compoundMatch[1]);
    const op = compoundMatch[2];
    const rhs = compoundMatch[3];
    if (Object.prototype.hasOwnProperty.call(currVars, target)) {
      const left = resolveOperandDisplay(compoundMatch[1], prevVars, currVars);
      const right = resolveOperandDisplay(rhs, prevVars, currVars);
      return {
        kind: 'expression',
        targetVar: target,
        leftLabel: left.label,
        leftValue: left.value,
        operatorSymbol: OP_DISPLAY[op] || op,
        rightLabel: right.label,
        rightValue: right.value,
        resultValue: formatValue(currVars[target]),
      };
    }
  }

  // 2. Universal assignment across C-like, Python, JS/TS, Go (:=), Rust (let mut), Kotlin/Swift (val/var), PHP ($x)
  const assignMatch = line.match(
    /^(?:(?:final|const|let|var|val|mut|static|public|private|protected|unsigned|local|my|export)\s+)*(?:(?:int|long|short|float|double|number|string|String|boolean|bool|char|auto|var|let|const|val|i32|i64|f64|f32|usize|str|Decimal)\s+)*(\$?[A-Za-z_]\w*)(?:\s*:\s*[A-Za-z_][\w<>,[\]\s?|]*)?\s*(?::=|<-|=)(?!=)\s*(.+)$/
  );
  if (assignMatch) {
    const rawTarget = assignMatch[1];
    const target = cleanVarName(rawTarget);
    const rhs = assignMatch[2].trim();

    if (Object.prototype.hasOwnProperty.call(currVars, target)) {
      // Binary expression: <left> <op> <right>
      const binMatch = rhs.match(
        /^(-?\$?[A-Za-z_]\w*|-?\d+(?:\.\d+)?|"[^"]*"|'[^']*')\s*(\/\/|\*\*|[+\-*/%])\s*(-?\$?[A-Za-z_]\w*|-?\d+(?:\.\d+)?|"[^"]*"|'[^']*')$/
      );
      if (binMatch) {
        const [, leftTok, op, rightTok] = binMatch;
        const left = resolveOperandDisplay(leftTok, prevVars, currVars);
        const right = resolveOperandDisplay(rightTok, prevVars, currVars);
        return {
          kind: 'expression',
          targetVar: target,
          leftLabel: left.label,
          leftValue: left.value,
          operatorSymbol: OP_DISPLAY[op] || op,
          rightLabel: right.label,
          rightValue: right.value,
          resultValue: formatValue(currVars[target]),
        };
      }

      // Multi-term expression (e.g. (a + b) * c or f-strings / concatenation)
      if (/[+\-*/%]/.test(rhs) && !/^["'].*["']$/.test(rhs)) {
        const substituted = rhs.replace(/\$?\b([A-Za-z_]\w*)\b/g, (full, id) => {
          if (Object.prototype.hasOwnProperty.call(prevVars, id)) {
            return formatValue(prevVars[id]);
          }
          if (Object.prototype.hasOwnProperty.call(currVars, id)) {
            return formatValue(currVars[id]);
          }
          return full;
        });
        return {
          kind: 'transition',
          targetVar: target,
          beforeValue: substituted,
          afterValue: formatValue(currVars[target]),
          label: `Calculate ${target}`,
        };
      }

      // Plain update where previous value existed and changed
      if (
        Object.prototype.hasOwnProperty.call(prevVars, target) &&
        formatValue(prevVars[target]) !== formatValue(currVars[target])
      ) {
        return {
          kind: 'transition',
          targetVar: target,
          beforeValue: formatValue(prevVars[target]),
          afterValue: formatValue(currVars[target]),
          label: `Update ${target}`,
        };
      }

      // Newly created simple value (friendly first-time card!)
      if (!Object.prototype.hasOwnProperty.call(prevVars, target)) {
        return {
          kind: 'transition',
          targetVar: target,
          beforeValue: 'not set yet',
          afterValue: formatValue(currVars[target]),
          label: `Save starting value in ${target}`,
        };
      }
    }
  }

  // 3. Increment / decrement: i++, ++i, count--
  const incMatch = line.match(/^(?:(\+\+|--)\s*(\$?[A-Za-z_]\w*)|(\$?[A-Za-z_]\w*)\s*(\+\+|--))$/);
  if (incMatch) {
    const varName = cleanVarName(incMatch[2] || incMatch[3]);
    if (varName && Object.prototype.hasOwnProperty.call(currVars, varName)) {
      const before = Object.prototype.hasOwnProperty.call(prevVars, varName)
        ? formatValue(prevVars[varName])
        : '0';
      const isInc = (incMatch[1] || incMatch[4]) === '++';
      return {
        kind: 'transition',
        targetVar: varName,
        beforeValue: before,
        afterValue: formatValue(currVars[varName]),
        label: isInc ? `Add 1 to ${varName}` : `Subtract 1 from ${varName}`,
      };
    }
  }

  // 4. Branch / condition check (if / elif / else if / when / match / case)
  if (
    frame.eventType === 'branch_decision' ||
    /^(?:if|else\s+if|elif|elsif|when)\b/.test(line)
  ) {
    const condMatch = line.match(/^(?:if|else\s+if|elif|elsif|when)\s*\(?([^:{]+?)\)?\s*(?:\{|:|then|$)/i);
    const expr = condMatch ? condMatch[1].trim() : line;
    const outcome =
      typeof frame.event.metadata?.taken === 'boolean' ? frame.event.metadata.taken : null;
    return {
      kind: 'condition',
      expression: expr,
      outcome,
    };
  }

  // 5. Loop iteration (for / while / foreach / loop / repeat / do)
  if (
    frame.eventType === 'loop_iteration' ||
    /^(?:for|while|foreach|loop|repeat|until)\b/i.test(line)
  ) {
    return {
      kind: 'loop',
      summary: line.length > 68 ? `${line.slice(0, 65)}…` : line,
    };
  }

  return null;
}

interface ExtraLineAction {
  kind: 'collection' | 'query' | 'return';
  title: string;
  detail: string;
}

function detectExtraLanguageAction(sourceLine: string): ExtraLineAction | null {
  const t = sourceLine.trim().replace(/;$/, '');
  if (!t) return null;

  if (/^(?:SELECT|INSERT|UPDATE|DELETE|CREATE\s+TABLE)\b/i.test(t)) {
    const upper = t.split(/\s+/)[0].toUpperCase();
    const verbMap: Record<string, string> = {
      SELECT: 'Finding matching rows',
      INSERT: 'Adding a new row',
      UPDATE: 'Changing existing rows',
      DELETE: 'Removing matching rows',
      CREATE: 'Setting up a table',
    };
    return {
      kind: 'query',
      title: verbMap[upper] || 'Working with data',
      detail: t.length > 76 ? `${t.slice(0, 73)}…` : t,
    };
  }

  const colMatch = t.match(/(\$?[A-Za-z_]\w*)\.(push|append|add|pop|remove|shift|unshift|insert|clear)\s*\((.*)\)/);
  if (colMatch) {
    const [, name, method, arg] = colMatch;
    const cleanName = cleanVarName(name);
    const verbs: Record<string, string> = {
      push: `Add ${arg || 'item'} to the end of ${cleanName}`,
      append: `Add ${arg || 'item'} to the end of ${cleanName}`,
      add: `Add ${arg || 'item'} to ${cleanName}`,
      pop: `Take off the last item from ${cleanName}`,
      remove: `Remove ${arg || 'item'} from ${cleanName}`,
      shift: `Take off the first item from ${cleanName}`,
      unshift: `Put ${arg || 'item'} at the front of ${cleanName}`,
      insert: `Put an item inside ${cleanName}`,
      clear: `Empty out ${cleanName}`,
    };
    return {
      kind: 'collection',
      title: 'Changing a list',
      detail: verbs[method] || `Updated ${cleanName}`,
    };
  }

  if (/^return\b/i.test(t)) {
    const expr = t.replace(/^return\s*/i, '').trim();
    return {
      kind: 'return',
      title: 'Sending answer back',
      detail: expr ? `Returns ${expr}` : 'Finishes this function',
    };
  }

  return null;
}

interface GenericOperationStageProps {
  sourceCode: string;
  frame: ReconstructedFrame;
  prevFrame: ReconstructedFrame | null;
}

export const GenericOperationStage = memo(function GenericOperationStage({
  sourceCode,
  frame,
  prevFrame,
}: GenericOperationStageProps) {
  const sourceLine = useMemo(() => {
    const lines = sourceCode.split('\n');
    return lines[frame.line - 1] || '';
  }, [sourceCode, frame.line]);

  const visualOp = useMemo(
    () => extractGenericVisualOperation(sourceLine, frame, prevFrame),
    [sourceLine, frame, prevFrame]
  );

  const extraAction = useMemo(
    () => (!visualOp ? detectExtraLanguageAction(sourceLine) : null),
    [visualOp, sourceLine]
  );

  const printedNow = (frame.print || '').trim();
  const isCallOrReturn =
    frame.eventType === 'function_call' || frame.eventType === 'function_return';

  if (!visualOp && !extraAction && !printedNow && !isCallOrReturn) {
    return null;
  }

  return (
    <div className="space-y-3" data-testid="generic-operation-stage">
      {/* Arithmetic / Combine Visual */}
      {visualOp?.kind === 'expression' && (
        <div className="rounded-xl border border-indigo-500/35 bg-indigo-500/8 dark:bg-indigo-500/10 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300 mb-3">
            <Calculator className="w-4 h-4 shrink-0" />
            <span>{OP_WORD[visualOp.operatorSymbol] || 'Work out'} on line {frame.line}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="rounded-lg border ca-surface px-3.5 py-2 text-center min-w-[68px]">
              <div className="text-[11px] ca-text-muted">{visualOp.leftLabel}</div>
              <div className="text-base font-semibold font-mono tabular-nums mt-0.5">
                {visualOp.leftValue}
              </div>
            </div>
            <span
              className="text-lg font-bold text-indigo-600 dark:text-indigo-300 px-1"
              aria-label="operator"
            >
              {visualOp.operatorSymbol}
            </span>
            <div className="rounded-lg border ca-surface px-3.5 py-2 text-center min-w-[68px]">
              <div className="text-[11px] ca-text-muted">{visualOp.rightLabel}</div>
              <div className="text-base font-semibold font-mono tabular-nums mt-0.5">
                {visualOp.rightValue}
              </div>
            </div>
            <span className="text-lg font-bold text-indigo-600 dark:text-indigo-300 px-1">=</span>
            <div className="rounded-lg border border-emerald-500/60 bg-emerald-500/12 px-3.5 py-2 text-center min-w-[74px] ca-anim-new">
              <div className="text-[11px] text-emerald-700 dark:text-emerald-300">answer</div>
              <div className="text-base font-bold font-mono text-emerald-800 dark:text-emerald-200 tabular-nums mt-0.5">
                {visualOp.resultValue}
              </div>
            </div>
            {visualOp.targetVar && (
              <>
                <ArrowRight className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <div className="rounded-lg border border-amber-500/60 bg-amber-500/12 px-3.5 py-2 text-center min-w-[88px] ca-anim-chg">
                  <div className="text-[11px] text-amber-800 dark:text-amber-300">
                    saved in {visualOp.targetVar}
                  </div>
                  <div className="text-base font-bold font-mono text-amber-900 dark:text-amber-100 tabular-nums mt-0.5">
                    {visualOp.resultValue}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Simple Value Change / First-time Value */}
      {visualOp?.kind === 'transition' && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/8 dark:bg-amber-500/10 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300 mb-3">
            <Calculator className="w-4 h-4 shrink-0" />
            <span>{visualOp.label}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 text-sm">
            <div className="rounded-lg border ca-surface px-3 py-2 font-mono text-xs ca-text-muted">
              {visualOp.beforeValue}
            </div>
            <ArrowRight className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <div className="rounded-lg border border-emerald-500/60 bg-emerald-500/12 px-3.5 py-2 font-mono text-sm font-semibold text-emerald-800 dark:text-emerald-200 ca-anim-chg">
              {visualOp.targetVar} = {visualOp.afterValue}
            </div>
          </div>
        </div>
      )}

      {/* Decision Check */}
      {visualOp?.kind === 'condition' && (
        <div className="rounded-xl border border-sky-500/40 bg-sky-500/8 dark:bg-sky-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 text-sm">
          <div className="flex items-center gap-2 min-w-0">
            <GitBranch className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
            <span className="font-medium">Checking:</span>
            <code className="font-mono text-xs ca-surface border px-2 py-0.5 rounded truncate">
              {visualOp.expression}
            </code>
          </div>
          {visualOp.outcome !== null && (
            <span
              className={`text-xs font-semibold ${
                visualOp.outcome
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : 'text-amber-800 dark:text-amber-300'
              }`}
            >
              {visualOp.outcome ? 'Yes — run the steps inside' : 'No — skip ahead'}
            </span>
          )}
        </div>
      )}

      {/* Loop Step */}
      {visualOp?.kind === 'loop' && (
        <div className="rounded-xl border border-indigo-500/35 bg-indigo-500/8 dark:bg-indigo-500/10 px-4 py-3 flex items-center gap-2.5 text-sm">
          <Repeat className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
          <span className="font-medium shrink-0">Repeating a loop:</span>
          <code className="font-mono text-xs ca-text-muted truncate">{visualOp.summary}</code>
        </div>
      )}

      {/* Collection / Database / Return */}
      {extraAction && (
        <div className="rounded-xl border border-sky-500/35 bg-sky-500/8 dark:bg-sky-500/10 px-4 py-3 flex flex-wrap items-center gap-2.5 text-sm">
          {extraAction.kind === 'query' ? (
            <Database className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
          ) : extraAction.kind === 'collection' ? (
            <ListPlus className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
          ) : (
            <ArrowRight className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />
          )}
          <span className="font-semibold">{extraAction.title}</span>
          <span aria-hidden="true" className="ca-text-muted">·</span>
          <span className="font-mono text-xs ca-text-muted break-all">{extraAction.detail}</span>
        </div>
      )}

      {/* Function Call / Return */}
      {isCallOrReturn && !extraAction && (
        <div className="rounded-xl border border-violet-500/35 bg-violet-500/8 dark:bg-violet-500/10 px-4 py-3 text-sm flex items-center gap-2.5">
          <ArrowRight className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />
          <span>
            {frame.eventType === 'function_call'
              ? `Jumping into ${frame.event.functionName || 'helper function'}()`
              : `Finishing ${frame.event.functionName || 'helper function'}() and going back`}
          </span>
        </div>
      )}

      {/* Output Shown on Screen */}
      {printedNow && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 flex flex-wrap items-center gap-2.5 text-sm ca-anim-new">
          <Terminal className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
          <span className="font-medium text-emerald-800 dark:text-emerald-300">Shown on screen</span>
          <ArrowRight className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
          <code className="font-mono text-sm font-semibold text-emerald-900 dark:text-emerald-100 break-all">
            {printedNow}
          </code>
        </div>
      )}
    </div>
  );
});
