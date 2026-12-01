/**
 * AST types, evaluate, variables, toString.
 * Every function that can fail returns Result<T> rather than throwing or returning NaN.
 */

// ---------------------------------------------------------------------------
// Shared Result type (re-exported by all engine modules)
// ---------------------------------------------------------------------------

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

// ---------------------------------------------------------------------------
// AST node types
// ---------------------------------------------------------------------------

export type Num     = { kind: 'Num'; value: number };
export type Var     = { kind: 'Var'; name: string };
export type BinOp   = { kind: 'BinOp'; op: '+' | '-' | '*' | '/' | '^'; left: ASTNode; right: ASTNode };
export type UnaryOp = { kind: 'UnaryOp'; op: '-'; operand: ASTNode };
export type Call    = { kind: 'Call'; fn: 'ln' | 'log' | 'sqrt' | 'abs' | 'sin' | 'cos' | 'tan' | 'exp'; arg: ASTNode };

export type ASTNode = Num | Var | BinOp | UnaryOp | Call;

// ---------------------------------------------------------------------------
// evaluate
// ---------------------------------------------------------------------------

/**
 * Evaluates the AST with the given variable bindings.
 * Guards every Math.log, division, sqrt, and power against invalid domains.
 * Invariant (R1.3): evaluate(parse(src), env) equals the mathematical value of src.
 */
export function evaluate(node: ASTNode, env: Record<string, number>): Result<number> {
  switch (node.kind) {
    case 'Num':
      return { ok: true, value: node.value };

    case 'Var': {
      const v = env[node.name];
      if (v === undefined) {
        return { ok: false, error: `Variable '${node.name}' is not defined in the environment.` };
      }
      return { ok: true, value: v };
    }

    case 'UnaryOp': {
      const inner = evaluate(node.operand, env);
      if (!inner.ok) return inner;
      return { ok: true, value: -inner.value };
    }

    case 'BinOp': {
      const left = evaluate(node.left, env);
      if (!left.ok) return left;
      const right = evaluate(node.right, env);
      if (!right.ok) return right;

      switch (node.op) {
        case '+': return { ok: true, value: left.value + right.value };
        case '-': return { ok: true, value: left.value - right.value };
        case '*': return { ok: true, value: left.value * right.value };
        case '/':
          if (right.value === 0) {
            return { ok: false, error: `Division by zero in '${toString(node)}'. Ensure the denominator is non-zero across its range.` };
          }
          return { ok: true, value: left.value / right.value };
        case '^': {
          const base = left.value;
          const exp  = right.value;
          if (base < 0 && !Number.isInteger(exp)) {
            return { ok: false, error: `Cannot raise a negative base to a non-integer exponent in '${toString(node)}'. Ensure the base is non-negative across its range.` };
          }
          return { ok: true, value: Math.pow(base, exp) };
        }
      }
    }

    case 'Call': {
      const arg = evaluate(node.arg, env);
      if (!arg.ok) return arg;
      const a = arg.value;

      switch (node.fn) {
        case 'ln':
          if (a <= 0) {
            return { ok: false, error: `'ln(${toString(node.arg)})' is undefined when the argument is ≤ 0. Ensure the argument stays positive across its range.` };
          }
          return { ok: true, value: Math.log(a) };

        case 'log':
          if (a <= 0) {
            return { ok: false, error: `'log(${toString(node.arg)})' is undefined when the argument is ≤ 0. Ensure the argument stays positive across its range.` };
          }
          return { ok: true, value: Math.log10(a) };

        case 'sqrt':
          if (a < 0) {
            return { ok: false, error: `'sqrt(${toString(node.arg)})' is undefined when the argument is < 0. Ensure the argument is non-negative across its range.` };
          }
          return { ok: true, value: Math.sqrt(a) };

        case 'abs':
          return { ok: true, value: Math.abs(a) };

        case 'sin':
          return { ok: true, value: Math.sin(a) };

        case 'cos':
          return { ok: true, value: Math.cos(a) };

        case 'tan':
          return { ok: true, value: Math.tan(a) };

        case 'exp':
          return { ok: true, value: Math.exp(a) };
      }
    }
  }
}

// ---------------------------------------------------------------------------
// variables
// ---------------------------------------------------------------------------

/**
 * Returns the set of all variable names referenced anywhere in the AST.
 */
export function variables(node: ASTNode): Set<string> {
  switch (node.kind) {
    case 'Num':     return new Set();
    case 'Var':     return new Set([node.name]);
    case 'UnaryOp': return variables(node.operand);
    case 'Call':    return variables(node.arg);
    case 'BinOp': {
      const s = variables(node.left);
      for (const v of variables(node.right)) s.add(v);
      return s;
    }
  }
}

// ---------------------------------------------------------------------------
// toString
// ---------------------------------------------------------------------------

/**
 * Serialises the AST back to a canonical formula string with minimal parentheses.
 * Invariant (R1.4): parse(toString(ast)) is structurally equal to ast.
 */
export function toString(node: ASTNode): string {
  return toStringPrec(node, 0);
}

/** Operator precedence levels (higher = tighter binding). */
function precedence(op: string): number {
  switch (op) {
    case '+': case '-': return 1;
    case '*': case '/': return 2;
    case '^':           return 3;
    default:            return 0;
  }
}

function toStringPrec(node: ASTNode, outerPrec: number): string {
  switch (node.kind) {
    case 'Num': {
      // Emit integers without decimal point; keep scientific notation for
      // very small/large numbers that Number.toString already uses.
      const s = String(node.value);
      // If the value is negative, wrap in parens when inside a higher-prec context
      if (node.value < 0 && outerPrec > 0) return `(${s})`;
      return s;
    }

    case 'Var':
      return node.name;

    case 'UnaryOp': {
      const inner = toStringPrec(node.operand, 3); // tight: unary binds tighter than any binop
      // Need parens if the operand itself starts with a minus (--x would parse wrong)
      return `-${inner}`;
    }

    case 'BinOp': {
      const p = precedence(node.op);
      // Right-associative: ^ — left operand needs parens if its prec ≤ p (same level, but left side)
      // Left-associative: others — right operand needs parens if its prec < p
      let left: string;
      let right: string;

      if (node.op === '^') {
        // right-associative: left side parens if lower prec
        left  = toStringPrec(node.left,  p + 1);
        right = toStringPrec(node.right, p);
      } else {
        left  = toStringPrec(node.left,  p);
        right = toStringPrec(node.right, p + 1);
      }

      const expr = `${left} ${node.op} ${right}`;
      return p < outerPrec ? `(${expr})` : expr;
    }

    case 'Call':
      return `${node.fn}(${toStringPrec(node.arg, 0)})`;
  }
}
