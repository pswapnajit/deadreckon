/**
 * Recursive-descent parser: formula string → ASTNode.
 * No eval, no new Function.
 *
 * Grammar:
 *   expr         = additive
 *   additive     = multiplicative ( ('+' | '-') multiplicative )*
 *   multiplicative = unary ( ('*' | '/') unary )*
 *   unary        = '-' unary | power
 *   power        = primary ( '^' unary )*        // right-associative
 *   primary      = NUMBER | IDENT '(' expr ')' | IDENT | '(' expr ')'
 *
 * Invariant (R1.4): parse(toString(ast)) is structurally equal to ast.
 */

import type { ASTNode, Result } from './ast';
import { type Call } from './ast';

type FnName = Call['fn'];
const SUPPORTED_FNS: Set<string> = new Set(['ln', 'log', 'sqrt', 'abs', 'sin', 'cos', 'tan', 'exp']);

export function parse(source: string): Result<ASTNode> {
  const p = new Parser(source);
  const result = p.parseExpr();
  if (!result.ok) return result;
  if (!p.atEnd()) {
    return { ok: false, error: `Unexpected token '${p.peek()}' at position ${p.pos}. Expected end of expression.` };
  }
  return result;
}

class Parser {
  public pos = 0;
  private readonly src: string;

  constructor(src: string) {
    this.src = src;
  }

  atEnd(): boolean {
    this.skipWs();
    return this.pos >= this.src.length;
  }

  peek(): string {
    this.skipWs();
    return this.src[this.pos] ?? '';
  }

  skipWs(): void {
    while (this.pos < this.src.length && /[ \t]/.test(this.src[this.pos]!)) {
      this.pos++;
    }
  }

  // Consume a specific character, return false if it doesn't match
  consume(ch: string): boolean {
    this.skipWs();
    if (this.src[this.pos] === ch) {
      this.pos++;
      return true;
    }
    return false;
  }

  parseExpr(): Result<ASTNode> {
    return this.parseAdditive();
  }

  parseAdditive(): Result<ASTNode> {
    let left = this.parseMultiplicative();
    if (!left.ok) return left;

    while (true) {
      this.skipWs();
      const ch = this.src[this.pos];
      if (ch === '+' || ch === '-') {
        // Don't consume a '-' that is immediately after 'e'/'E' in a number
        this.pos++;
        const right = this.parseMultiplicative();
        if (!right.ok) return right;
        left = { ok: true, value: { kind: 'BinOp', op: ch, left: left.value, right: right.value } };
      } else {
        break;
      }
    }
    return left;
  }

  parseMultiplicative(): Result<ASTNode> {
    let left = this.parseUnary();
    if (!left.ok) return left;

    while (true) {
      this.skipWs();
      const ch = this.src[this.pos];
      if (ch === '*' || ch === '/') {
        this.pos++;
        const right = this.parseUnary();
        if (!right.ok) return right;
        left = { ok: true, value: { kind: 'BinOp', op: ch, left: left.value, right: right.value } };
      } else {
        break;
      }
    }
    return left;
  }

  parseUnary(): Result<ASTNode> {
    this.skipWs();
    if (this.src[this.pos] === '-') {
      this.pos++;
      const inner = this.parseUnary();
      if (!inner.ok) return inner;
      return { ok: true, value: { kind: 'UnaryOp', op: '-', operand: inner.value } };
    }
    return this.parsePower();
  }

  parsePower(): Result<ASTNode> {
    const base = this.parsePrimary();
    if (!base.ok) return base;

    this.skipWs();
    if (this.src[this.pos] === '^') {
      this.pos++;
      // Right-associative: recurse into unary, not power
      const exp = this.parseUnary();
      if (!exp.ok) return exp;
      return { ok: true, value: { kind: 'BinOp', op: '^', left: base.value, right: exp.value } };
    }
    return base;
  }

  parsePrimary(): Result<ASTNode> {
    this.skipWs();
    if (this.pos >= this.src.length) {
      return { ok: false, error: `Unexpected end of expression at position ${this.pos}. Expected a number, variable, or '('.` };
    }

    // Parenthesised sub-expression
    if (this.src[this.pos] === '(') {
      this.pos++;
      const inner = this.parseExpr();
      if (!inner.ok) return inner;
      if (!this.consume(')')) {
        return { ok: false, error: `Expected ')' at position ${this.pos}, but found '${this.src[this.pos] ?? 'end of input'}'.` };
      }
      return inner;
    }

    // Number literal
    const numMatch = this.src.slice(this.pos).match(/^[0-9]+(\.[0-9]+)?([eE][+-]?[0-9]+)?/);
    if (numMatch) {
      const raw = numMatch[0]!;
      this.pos += raw.length;
      return { ok: true, value: { kind: 'Num', value: parseFloat(raw) } };
    }

    // Identifier (function call or variable)
    const identMatch = this.src.slice(this.pos).match(/^[a-zA-Z_][a-zA-Z0-9_]*/);
    if (identMatch) {
      const name = identMatch[0]!;
      this.pos += name.length;
      this.skipWs();

      if (this.src[this.pos] === '(') {
        // Function call
        if (!SUPPORTED_FNS.has(name)) {
          return { ok: false, error: `Unknown function '${name}' at position ${this.pos - name.length}. Supported functions: ln, log, sqrt, abs, sin, cos, tan, exp.` };
        }
        this.pos++; // consume '('
        const arg = this.parseExpr();
        if (!arg.ok) return arg;
        if (!this.consume(')')) {
          return { ok: false, error: `Expected ')' after argument of '${name}' at position ${this.pos}.` };
        }
        return { ok: true, value: { kind: 'Call', fn: name as FnName, arg: arg.value } };
      }

      // Variable
      return { ok: true, value: { kind: 'Var', name } };
    }

    return { ok: false, error: `Unexpected token '${this.src[this.pos]}' at position ${this.pos}. Expected a number, variable, or '('.` };
  }
}
