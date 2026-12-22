const KexCompilerVM = (() => {
  'use strict';

  // ===========================================================================
  // 1. ISA SPECIFICATION (32-BIT FIXED-WIDTH INSTRUCTION WORDS: [OP, A, B, C])
  // ===========================================================================
  const ISA = Object.freeze({
    NOP:       0x00, // [0x00, 0,    0,    0   ] No-op
    TL_MODE:   0x01, // [0x01, mode, 0,    0   ] Set active transport layer (0=TL, 1=TL1, 2=TL2)
    MOVI:      0x10, // [0x10, rd,   immH, immL] rd = sign/zero-extended imm16
    MOV:       0x11, // [0x11, rd,   rs,   0   ] rd = rs
    LD8:       0x12, // [0x12, rd,   addrH,addrL] rd = mem[imm16] (1 byte)
    LD16:      0x13, // [0x13, rd,   addrH,addrL] rd = (mem[imm16]<<8) | mem[imm16+1]
    LD32:      0x14, // [0x14, rd,   addrH,addrL] rd = big-endian 32-bit word at mem[imm16]
    ST8:       0x15, // [0x15, rs,   addrH,addrL] mem[imm16] = rs & 0xFF
    ST16:      0x16, // [0x16, rs,   addrH,addrL] mem[imm16..+1] = rs & 0xFFFF
    ST32:      0x17, // [0x17, rs,   addrH,addrL] mem[imm16..+3] = rs
    LDI8:      0x18, // [0x18, rd,   ra,   off8] rd = mem[(ra + off8) & 0xFFFF]
    STI8:      0x19, // [0x19, rs,   ra,   off8] mem[(ra + off8) & 0xFFFF] = rs & 0xFF
    ADD:       0x20, // [0x20, rd,   rs,   0   ] rd = (rd + rs) >>> 0; update ZF, CF
    ADDI:      0x21, // [0x21, rd,   immH, immL] rd = (rd + imm16) >>> 0; update ZF, CF
    SUB:       0x22, // [0x22, rd,   rs,   0   ] rd = (rd - rs) >>> 0; update ZF, CF
    SUBI:      0x23, // [0x23, rd,   immH, immL] rd = (rd - imm16) >>> 0; update ZF, CF
    MUL:       0x24, // [0x24, rd,   rs,   0   ] rd = Math.imul(rd, rs) >>> 0; update ZF
    DIV:       0x25, // [0x25, rd,   rs,   0   ] rd = (rs !== 0) ? ((rd / rs) >>> 0) : 0; update ZF
    AND:       0x26, // [0x26, rd,   rs,   0   ] rd = (rd & rs) >>> 0; update ZF
    OR:        0x27, // [0x27, rd,   rs,   0   ] rd = (rd | rs) >>> 0; update ZF
    XOR:       0x28, // [0x28, rd,   rs,   0   ] rd = (rd ^ rs) >>> 0; update ZF
    SHL:       0x29, // [0x29, rd,   imm8, 0   ] rd = (rd << imm8) >>> 0; update ZF
    SHR:       0x2A, // [0x2A, rd,   imm8, 0   ] rd = (rd >>> imm8); update ZF
    CMP:       0x30, // [0x30, ra,   rb,   0   ] flags from (ra - rb)
    CMPI:      0x31, // [0x31, ra,   immH, immL] flags from (ra - imm16)
    JMP:       0x40, // [0x40, 0,    addrH,addrL] pc = imm16
    JZ:        0x41, // [0x41, 0,    addrH,addrL] if (ZF === 1) pc = imm16
    JNZ:       0x42, // [0x42, 0,    addrH,addrL] if (ZF === 0) pc = imm16
    JLT:       0x43, // [0x43, 0,    addrH,addrL] if (CF === 1) pc = imm16
    JGT:       0x44, // [0x44, 0,    addrH,addrL] if (ZF === 0 && CF === 0) pc = imm16
    CALL:      0x45, // [0x45, 0,    addrH,addrL] push pc; pc = imm16
    RET:       0x46, // [0x46, 0,    0,    0   ] pop pc
    PUSH:      0x47, // [0x47, rs,   0,    0   ] stack[--sp] = rs
    POP:       0x48, // [0x48, rd,   0,    0   ] rd = stack[sp++]
    WIRE_TX:   0x50, // [0x50, lenR, addrH,addrL] emit mem[addr..addr+R[lenR]] to HAL
    WIRE_RX:   0x51, // [0x51, lenR, addrH,addrL] read HAL rx into mem[addr..]; R[lenR] = bytesRead
    WIRE_XCHG: 0x52, // [0x52, len,  txH,  txL ] atomic TX len bytes from txAddr -> RX at 0x0200; R7=rxLen
    HALT:      0xFF  // [0xFF, code, 0,    0   ] terminate execution with exit code
  });

  const REV_ISA = Object.fromEntries(Object.entries(ISA).map(([k, v]) => [v, k]));

  // ===========================================================================
  // 2. STAGE 1: DETERMINISTIC LEXER (HIGH-LEVEL KEX-TL LANGUAGE)
  // ===========================================================================
  const KEYWORDS = new Set([
    'protocol', 'var', 'const', 'fn', 'if', 'else', 'while', 'return',
    'tx_wire', 'rx_wire', 'xchg_wire', 'mem8', 'mem16', 'halt', 'tl', 'tl1', 'tl2'
  ]);

  function tokenize(source) {
    const tokens = [];
    let i = 0;
    let line = 1;
    let col = 1;

    while (i < source.length) {
      const ch = source[i];

      // Whitespace
      if (ch === ' ' || ch === '\t' || ch === '\r') {
        i++; col++; continue;
      }
      if (ch === '\n') {
        i++; line++; col = 1; continue;
      }

      // Single-line comments (// or ;)
      if (ch === '/' && source[i + 1] === '/') {
        while (i < source.length && source[i] !== '\n') { i++; col++; }
        continue;
      }

      // Hex or Decimal Integer Literals
      if (/[0-9]/.test(ch)) {
        let start = i;
        if (ch === '0' && (source[i + 1] === 'x' || source[i + 1] === 'X')) {
          i += 2; col += 2;
          while (i < source.length && /[0-9a-fA-F]/.test(source[i])) { i++; col++; }
          const raw = source.slice(start, i);
          tokens.push({ type: 'NUM', value: parseInt(raw, 16), raw, line, col });
        } else {
          while (i < source.length && /[0-9]/.test(source[i])) { i++; col++; }
          const raw = source.slice(start, i);
          tokens.push({ type: 'NUM', value: parseInt(raw, 10), raw, line, col });
        }
        continue;
      }

      // Identifiers & Keywords
      if (/[a-zA-Z_]/.test(ch)) {
        let start = i;
        while (i < source.length && /[a-zA-Z0-9_]/.test(source[i])) { i++; col++; }
        const word = source.slice(start, i);
        const type = KEYWORDS.has(word) ? 'KW' : 'ID';
        tokens.push({ type, value: word, line, col });
        continue;
      }

      // Two-character operators
      const two = source.slice(i, i + 2);
      if (['==', '!=', '<=', '>=', '<<', '>>', '&&', '||'].includes(two)) {
        tokens.push({ type: 'OP', value: two, line, col });
        i += 2; col += 2; continue;
      }

      // Single-character punctuation & operators
      if ('+-*/%&|^=<>!(){}[];,:'.includes(ch)) {
        tokens.push({ type: 'SYM', value: ch, line, col });
        i++; col++; continue;
      }

      throw new SyntaxError(`[LEXER] Unexpected character '${ch}' at line ${line}:${col}`);
    }

    tokens.push({ type: 'EOF', value: 'EOF', line, col });
    return tokens;
  }

  // ===========================================================================
  // 3. STAGE 2: RECURSIVE-DESCENT AST PARSER
  // ===========================================================================
  function parse(tokens) {
    let pos = 0;
    const peek = (offset = 0) => tokens[Math.min(pos + offset, tokens.length - 1)];
    const consume = (type, value) => {
      const t = peek();
      if (type && t.type !== type) {
        throw new SyntaxError(`[PARSER] Expected token type ${type}, got ${t.type} ('${t.value}') at line ${t.line}`);
      }
      if (value && t.value !== value) {
        throw new SyntaxError(`[PARSER] Expected '${value}', got '${t.value}' at line ${t.line}`);
      }
      pos++;
      return t;
    };
    const match = (type, value) => {
      const t = peek();
      if (t.type === type && (!value || t.value === value)) {
        pos++;
        return t;
      }
      return null;
    };

    function parseProgram() {
      const body = [];
      while (peek().type !== 'EOF') {
        body.push(parseStatement());
      }
      return { kind: 'Program', body };
    }

    function parseBlock() {
      consume('SYM', '{');
      const stmts = [];
      while (!(peek().type === 'SYM' && peek().value === '}')) {
        if (peek().type === 'EOF') throw new SyntaxError('[PARSER] Unclosed block "}"');
        stmts.push(parseStatement());
      }
      consume('SYM', '}');
      return stmts;
    }

    function parseStatement() {
      const t = peek();

      // protocol tl1;
      if (match('KW', 'protocol')) {
        const layer = consume('KW');
        if (!['tl', 'tl1', 'tl2'].includes(layer.value)) {
          throw new SyntaxError(`[PARSER] Invalid protocol layer '${layer.value}' at line ${layer.line}`);
        }
        consume('SYM', ';');
        return { kind: 'ProtocolStmt', layer: layer.value };
      }

      // var x = expr;
      if (match('KW', 'var')) {
        const id = consume('ID').value;
        consume('SYM', '=');
        const init = parseExpr();
        consume('SYM', ';');
        return { kind: 'VarDecl', name: id, init };
      }

      // const X = 0x10;
      if (match('KW', 'const')) {
        const id = consume('ID').value;
        consume('SYM', '=');
        const num = consume('NUM').value;
        consume('SYM', ';');
        return { kind: 'ConstDecl', name: id, value: num };
      }

      // mem8[addr] = expr; or mem16[addr] = expr;
      if (t.type === 'KW' && (t.value === 'mem8' || t.value === 'mem16')) {
        const width = consume('KW').value === 'mem16' ? 16 : 8;
        consume('SYM', '[');
        const addr = parseExpr();
        consume('SYM', ']');
        consume('SYM', '=');
        const val = parseExpr();
        consume('SYM', ';');
        return { kind: 'MemWrite', width, addr, val };
      }

      // xchg_wire(txAddr, len);
      if (match('KW', 'xchg_wire')) {
        consume('SYM', '(');
        const txAddr = parseExpr();
        consume('SYM', ',');
        const len = parseExpr();
        consume('SYM', ')');
        consume('SYM', ';');
        return { kind: 'WireXchg', txAddr, len };
      }

      // tx_wire(txAddr, len);
      if (match('KW', 'tx_wire')) {
        consume('SYM', '(');
        const txAddr = parseExpr();
        consume('SYM', ',');
        const len = parseExpr();
        consume('SYM', ')');
        consume('SYM', ';');
        return { kind: 'WireTx', txAddr, len };
      }

      // rx_wire(rxAddr, maxLen);
      if (match('KW', 'rx_wire')) {
        consume('SYM', '(');
        const rxAddr = parseExpr();
        consume('SYM', ',');
const maxLen = parseExpr();
consume('SYM', ')');
consume('SYM', ';');
return { kind: 'WireRx', rxAddr, maxLen };
}
// if (cond) { ... } else { ... }
if (match('KW', 'if')) {
consume('SYM', '(');
const cond = parseExpr();
consume('SYM', ')');
const thenBranch = parseBlock();
let elseBranch = [];
if (match('KW', 'else')) {
elseBranch = parseBlock();
}
return { kind: 'IfStmt', cond, thenBranch, elseBranch };
}
// while (cond) { ... }
if (match('KW', 'while')) {
consume('SYM', '(');
const cond = parseExpr();
consume('SYM', ')');
const body = parseBlock();
return { kind: 'WhileStmt', cond, body };
}
// halt(code);
if (match('KW', 'halt')) {
consume('SYM', '(');
const code = (peek().type === 'NUM') ? consume('NUM').value : 0;
consume('SYM', ')');
consume('SYM', ';');
return { kind: 'HaltStmt', code };
}
// Assignment: id = expr;
if (t.type === 'ID' && peek(1).type === 'SYM' && peek(1).value === '=') {
const id = consume('ID').value;
consume('SYM', '=');
const expr = parseExpr();
consume('SYM', ';');
return { kind: 'Assign', name: id, expr };
}
throw new SyntaxError(`[PARSER] Unexpected statement starting with '${t.value}' at line ${t.line}`);
}
// Precedence climbing expression parser
function parseExpr() { return parseComparison(); }
function parseComparison() {
let left = parseBitwise();
while (
(peek().type === 'OP' && ['==', '!=', '<=', '>='].includes(peek().value)) ||
(peek().type === 'SYM' && ['<', '>'].includes(peek().value))
) {
const op = consume().value;
const right = parseBitwise();
left = { kind: 'Binary', op, left, right };
}
return left;
}
function parseBitwise() {
let left = parseShift();
while (peek().type === 'SYM' && ['|', '&', '^'].includes(peek().value)) {
const op = consume().value;
const right = parseShift();
left = { kind: 'Binary', op, left, right };
}
return left;
}
function parseShift() {
let left = parseAdditive();
while (peek().type === 'OP' && ['<<', '>>'].includes(peek().value)) {
const op = consume().value;
const right = parseAdditive();
left = { kind: 'Binary', op, left, right };
}
return left;
}
function parseAdditive() {
let left = parseMultiplicative();
while (peek().type === 'SYM' && ['+', '-'].includes(peek().value)) {
const op = consume().value;
const right = parseMultiplicative();
left = { kind: 'Binary', op, left, right };
}
return left;
}
function parseMultiplicative() {
let left = parsePrimary();
while (peek().type === 'SYM' && ['*', '/'].includes(peek().value)) {
const op = consume().value;
const right = parsePrimary();
left = { kind: 'Binary', op, left, right };
}
return left;
}
function parsePrimary() {
const t = peek();
if (match('NUM')) return { kind: 'Num', value: t.value };
if (match('ID')) return { kind: 'Var', name: t.value };
if (t.type === 'KW' && (t.value === 'mem8' || t.value === 'mem16')) {
const width = consume('KW').value === 'mem16' ? 16 : 8;
consume('SYM', '[');
const addr = parseExpr();
consume('SYM', ']');
return { kind: 'MemRead', width, addr };
}
if (match('SYM', '(')) {
const e = parseExpr();
consume('SYM', ')');
return e;
}
throw new SyntaxError(`[PARSER] Expected expression, got '${t.value}' at line ${t.line}`);
}
return parseProgram();
}
// ===========================================================================
// 4. STAGE 3: AST -> TL / TL1 / TL2 INTERMEDIATE REPRESENTATION (IR) LOWERING
// ===========================================================================
function lowerToIR(ast) {
const ir = [];
const consts = new Map();
const vars = new Map(); // varName -> 0x0400 + offset*4 (Dedicated Variable RAM Frame)
let nextVarAddr = 0x0400;
let labelSeq = 1;
const newLabel = (prefix) => `${prefix}_${labelSeq++}`;
const emit = (op, a = 0, b = 0, c = 0, comment = '') => {
ir.push({ op, a, b, c, comment });
};
const emitLabel = (name) => {
ir.push({ label: name });
};
function allocVar(name) {
if (!vars.has(name)) {
vars.set(name, nextVarAddr);
nextVarAddr += 4;
}
return vars.get(name);
}
// Evaluates expression leaving 32-bit result in R0 (uses R1, R2 as scratch via stack)
function genExpr(node) {
switch (node.kind) {
case 'Num':
emit('MOVI', 0, (node.value >> 8) & 0xFF, node.value & 0xFF, `R0 = ${node.value}`);
return;
case 'Var': {
if (consts.has(node.name)) {
const v = consts.get(node.name);
emit('MOVI', 0, (v >> 8) & 0xFF, v & 0xFF, `R0 = const ${node.name} (${v})`);
return;
}
if (!vars.has(node.name)) throw new ReferenceError(`[IR] Undefined variable '${node.name}'`);
const addr = vars.get(node.name);
emit('LD32', 0, (addr >> 8) & 0xFF, addr & 0xFF, `R0 = var ${node.name} [0x${addr.toString(16)}]`);
return;
}
case 'MemRead': {
if (node.addr.kind === 'Num') {
const a = node.addr.value;
const op = node.width === 16 ? 'LD16' : 'LD8';
emit(op, 0, (a >> 8) & 0xFF, a & 0xFF, `R0 = mem${node.width}[0x${a.toString(16)}]`);
} else {
genExpr(node.addr); // R0 = dynamic address
emit('MOV', 2, 0, 0, 'R2 = addr');
emit('LDI8', 0, 2, 0, 'R0 = mem8[R2]');
}
return;
}
case 'Binary': {
if (['<<', '>>'].includes(node.op) && node.right.kind === 'Num') {
genExpr(node.left); emit(node.op === '<<' ? 'SHL' : 'SHR', 0, node.right.value & 31, 0, 'constant shift'); return;
}
genExpr(node.left);
emit('PUSH', 0, 0, 0, 'push lhs');
genExpr(node.right);
emit('MOV', 1, 0, 0, 'R1 = rhs');
emit('POP', 0, 0, 0, 'R0 = lhs');
switch (node.op) {
case '+':  emit('ADD', 0, 1, 0, 'R0 = R0 + R1'); break;
case '-':  emit('SUB', 0, 1, 0, 'R0 = R0 - R1'); break;
case '*':  emit('MUL', 0, 1, 0, 'R0 = R0 * R1'); break;
case '/':  emit('DIV', 0, 1, 0, 'R0 = R0 / R1'); break;
case '&':  emit('AND', 0, 1, 0, 'R0 = R0 & R1'); break;
case '|':  emit('OR',  0, 1, 0, 'R0 = R0 | R1'); break;
case '^':  emit('XOR', 0, 1, 0, 'R0 = R0 ^ R1'); break;
case '<<':
if (node.right.kind === 'Num') {
ir.pop(); ir.pop(); ir.pop(); // optimize constant shift
emit('SHL', 0, node.right.value & 0x1F, 0, `R0 <<= ${node.right.value}`);
} else {
emit('SHL', 0, 1, 0, 'R0 <<= 1');
}
break;
case '>>':
if (node.right.kind === 'Num') {
ir.pop(); ir.pop(); ir.pop();
emit('SHR', 0, node.right.value & 0x1F, 0, `R0 >>= ${node.right.value}`);
} else {
emit('SHR', 0, 1, 0, 'R0 >>= 1');
}
break;
case '==':
case '!=':
case '<':
case '>': {
const lTrue = newLabel('CMP_T');
const lEnd  = newLabel('CMP_E');
emit('CMP', 0, 1, 0, `cmp R0, R1 (${node.op})`);
const jmpMap = { '==': 'JZ', '!=': 'JNZ', '<': 'JLT', '>': 'JGT' };
ir.push({ op: jmpMap[node.op], targetLabel: lTrue, comment: `branch true -> ${lTrue}` });
emit('MOVI', 0, 0, 0, 'R0 = 0 (false)');
ir.push({ op: 'JMP', targetLabel: lEnd });
emitLabel(lTrue);
emit('MOVI', 0, 0, 1, 'R0 = 1 (true)');
emitLabel(lEnd);
break;
}
}
return;
}
}
}
function genStmt(stmt) {
switch (stmt.kind) {
case 'ProtocolStmt': {
const map = { tl: 0, tl1: 1, tl2: 2 };
emit('TL_MODE', map[stmt.layer], 0, 0, `Activate ${stmt.layer.toUpperCase()} protocol framing`);
return;
}
case 'ConstDecl':
consts.set(stmt.name, stmt.value);
return;
case 'VarDecl': {
const addr = allocVar(stmt.name);
genExpr(stmt.init);
emit('ST32', 0, (addr >> 8) & 0xFF, addr & 0xFF, `var ${stmt.name} [0x${addr.toString(16)}] = R0`);
return;
}
case 'Assign': {
if (!vars.has(stmt.name)) throw new ReferenceError(`[IR] Assignment to undeclared variable '${stmt.name}'`);
const addr = vars.get(stmt.name);
genExpr(stmt.expr);
emit('ST32', 0, (addr >> 8) & 0xFF, addr & 0xFF, `${stmt.name} = R0`);
return;
}
case 'MemWrite': {
if (stmt.addr.kind === 'Num') {
genExpr(stmt.val);
const a = stmt.addr.value;
const op = stmt.width === 16 ? 'ST16' : 'ST8';
emit(op, 0, (a >> 8) & 0xFF, a & 0xFF, `mem${stmt.width}[0x${a.toString(16)}] = R0`);
} else {
genExpr(stmt.addr);
emit('PUSH', 0, 0, 0);
genExpr(stmt.val);
emit('POP', 2, 0, 0);
emit('STI8', 0, 2, 0, 'mem8[R2] = R0');
}
return;
}
case 'WireXchg': {
if (stmt.txAddr.kind === 'Num' && stmt.len.kind === 'Num') {
const a = stmt.txAddr.value;
emit('WIRE_XCHG', stmt.len.value & 0xFF, (a >> 8) & 0xFF, a & 0xFF, `Atomic ISO-TP wire exchange @0x${a.toString(16)}`);
} else {
throw new SyntaxError('[IR] xchg_wire requires constant address and length');
}
return;
}
case 'WireTx': {
genExpr(stmt.len);
emit('MOV', 3, 0, 0, 'R3 = tx len');
const a = stmt.txAddr.value;
emit('WIRE_TX', 3, (a >> 8) & 0xFF, a & 0xFF, `TX wire @0x${a.toString(16)}`);
return;
}
case 'WireRx': {
genExpr(stmt.maxLen);
emit('MOV', 3, 0, 0, 'R3 = max rx len');
const a = stmt.rxAddr.value;
emit('WIRE_RX', 3, (a >> 8) & 0xFF, a & 0xFF, `RX wire @0x${a.toString(16)}`);
return;
}
case 'IfStmt': {
const lElse = newLabel('ELSE');
const lEnd  = newLabel('ENDIF');
genExpr(stmt.cond);
emit('CMPI', 0, 0, 0, 'test condition');
ir.push({ op: 'JZ', targetLabel: lElse });
stmt.thenBranch.forEach(genStmt);
ir.push({ op: 'JMP', targetLabel: lEnd });
emitLabel(lElse);
stmt.elseBranch.forEach(genStmt);
emitLabel(lEnd);
return;
}
case 'WhileStmt': {
const lLoop = newLabel('WHILE');
const lExit = newLabel('ENDWHILE');
emitLabel(lLoop);
genExpr(stmt.cond);
emit('CMPI', 0, 0, 0, 'loop condition');
ir.push({ op: 'JZ', targetLabel: lExit });
stmt.body.forEach(genStmt);
ir.push({ op: 'JMP', targetLabel: lLoop });
emitLabel(lExit);
return;
}
case 'HaltStmt':
emit('HALT', stmt.code & 0xFF, 0, 0, `HALT(${stmt.code})`);
return;
}
}
ast.body.forEach(genStmt);
emit('HALT', 0, 0, 0, 'Implicit EOF HALT');
return { ir, vars, consts };
}
// ===========================================================================
// 5. STAGE 4: TWO-PASS ASSEMBLER -> MACHINE BYTECODE & DISASSEMBLY
// ===========================================================================
function assembleIR(ir) {
const labels = new Map();
const instructions = [];
let pc = 0;
// Pass 1: Compute exact byte addresses for every label
for (const item of ir) {
if (item.label) {
labels.set(item.label, pc);
} else {
instructions.push({ addr: pc, ...item });
pc += 4;
}
}
// Pass 2: Emit 32-bit machine words and resolve symbolic branch targets
const bytecode = new Uint8Array(instructions.length * 4);
const listing = [];
instructions.forEach((inst, idx) => {
const opByte = ISA[inst.op];
if (opByte === undefined) throw new Error(`[ASM] Unknown IR opcode '${inst.op}'`);
let a = inst.a || 0;
let b = inst.b || 0;
let c = inst.c || 0;
if (inst.targetLabel) {
if (!labels.has(inst.targetLabel)) throw new Error(`[ASM] Unresolved label '${inst.targetLabel}'`);
const targetAddr = labels.get(inst.targetLabel);
b = (targetAddr >> 8) & 0xFF;
c = targetAddr & 0xFF;
}
const off = idx * 4;
bytecode[off]     = opByte;
bytecode[off + 1] = a & 0xFF;
bytecode[off + 2] = b & 0xFF;
bytecode[off + 3] = c & 0xFF;
const hexBytes = [opByte, a, b, c].map(x => x.toString(16).padStart(2, '0').toUpperCase()).join(' ');
const targetNote = inst.targetLabel ? ` -> ${inst.targetLabel} (0x${((b << 8) | c).toString(16).padStart(4, '0')})` : '';
listing.push(
`0x${inst.addr.toString(16).padStart(4, '0')} | ${hexBytes} | ${inst.op.padEnd(9)} ${a}, 0x${((b << 8) | c).toString(16).padStart(4, '0')}${targetNote}  ${inst.comment ? '; ' + inst.comment : ''}`
);
});
return { bytecode, labels, listing };
}
// ===========================================================================
// 6. STAGE 5: 32-BIT DETERMINISTIC LINEAR VM & CYCLE DEBUGGER
// ===========================================================================
class DeterministicVM {
constructor(ioExchangeFn) {
this.ioExchange = ioExchangeFn; // Bound to HW.exchangeIsoTp
this.mem = new Uint8Array(65536);
this.regs = new Uint32Array(8); // R0..R7
this.stack = new Uint32Array(1024);
this.reset();
}
reset() {
this.mem.fill(0);
this.regs.fill(0);
this.stack.fill(0);
this.pc = 0;
this.sp = 1024;
this.zf = 0;
this.cf = 0;
this.tlMode = 1;
this.cycles = 0;
this.halted = false;
this.exitCode = 0;
this.trace = [];
}
loadBytecode(bytecode) {
this.reset();
this.bytecode = bytecode;
}
step() {
if (this.halted || !this.bytecode || this.pc >= this.bytecode.length) {
this.halted = true;
return false;
}
const op = this.bytecode[this.pc];
const a  = this.bytecode[this.pc + 1];
const b  = this.bytecode[this.pc + 2];
const c  = this.bytecode[this.pc + 3];
const imm16 = (b << 8) | c;
const execAddr = this.pc;
this.pc += 4;
this.cycles++;
switch (op) {
case ISA.NOP: break;
case ISA.TL_MODE: this.tlMode = a; break;
case ISA.MOVI: this.regs[a] = imm16 >>> 0; break;
case ISA.MOV:  this.regs[a] = this.regs[b]; break;
case ISA.LD8:  this.regs[a] = this.mem[imm16]; break;
case ISA.LD16: this.regs[a] = ((this.mem[imm16] << 8) | this.mem[(imm16 + 1) & 0xFFFF]) >>> 0; break;
case ISA.LD32:
this.regs[a] = ((this.mem[imm16] << 24) | (this.mem[(imm16 + 1) & 0xFFFF] << 16) |
(this.mem[(imm16 + 2) & 0xFFFF] << 8) | this.mem[(imm16 + 3) & 0xFFFF]) >>> 0;
break;
case ISA.ST8:  this.mem[imm16] = this.regs[a] & 0xFF; break;
case ISA.ST16:
this.mem[imm16] = (this.regs[a] >>> 8) & 0xFF;
this.mem[(imm16 + 1) & 0xFFFF] = this.regs[a] & 0xFF;
break;
case ISA.ST32:
this.mem[imm16] = (this.regs[a] >>> 24) & 0xFF;
this.mem[(imm16 + 1) & 0xFFFF] = (this.regs[a] >>> 16) & 0xFF;
this.mem[(imm16 + 2) & 0xFFFF] = (this.regs[a] >>> 8) & 0xFF;
this.mem[(imm16 + 3) & 0xFFFF] = this.regs[a] & 0xFF;
break;
case ISA.LDI8: this.regs[a] = this.mem[(this.regs[b] + c) & 0xFFFF]; break;
case ISA.STI8: this.mem[(this.regs[b] + c) & 0xFFFF] = this.regs[a] & 0xFF; break;
case ISA.ADD: {
const r = this.regs[a] + this.regs[b];
this.cf = r > 0xFFFFFFFF ? 1 : 0;
this.regs[a] = r >>> 0;
this.zf = this.regs[a] === 0 ? 1 : 0;
break;
}
case ISA.ADDI: {
const r = this.regs[a] + imm16;
this.cf = r > 0xFFFFFFFF ? 1 : 0;
this.regs[a] = r >>> 0;
this.zf = this.regs[a] === 0 ? 1 : 0;
break;
}
case ISA.SUB: {
this.cf = this.regs[a] < this.regs[b] ? 1 : 0;
this.regs[a] = (this.regs[a] - this.regs[b]) >>> 0;
this.zf = this.regs[a] === 0 ? 1 : 0;
break;
}
case ISA.SUBI: {
this.cf = this.regs[a] < imm16 ? 1 : 0;
this.regs[a] = (this.regs[a] - imm16) >>> 0;
this.zf = this.regs[a] === 0 ? 1 : 0;
break;
}
case ISA.MUL:
this.regs[a] = Math.imul(this.regs[a], this.regs[b]) >>> 0;
this.zf = this.regs[a] === 0 ? 1 : 0;
break;
case ISA.DIV:
this.regs[a] = this.regs[b] !== 0 ? ((this.regs[a] / this.regs[b]) >>> 0) : 0;
this.zf = this.regs[a] === 0 ? 1 : 0;
break;
case ISA.AND: this.regs[a] = (this.regs[a] & this.regs[b]) >>> 0; this.zf = this.regs[a] === 0 ? 1 : 0; break;
case ISA.OR:  this.regs[a] = (this.regs[a] | this.regs[b]) >>> 0; this.zf = this.regs[a] === 0 ? 1 : 0; break;
case ISA.XOR: this.regs[a] = (this.regs[a] ^ this.regs[b]) >>> 0; this.zf = this.regs[a] === 0 ? 1 : 0; break;
case ISA.SHL: this.regs[a] = (this.regs[a] << b) >>> 0; this.zf = this.regs[a] === 0 ? 1 : 0; break;
case ISA.SHR: this.regs[a] = (this.regs[a] >>> b); this.zf = this.regs[a] === 0 ? 1 : 0; break;
case ISA.CMP:
this.zf = this.regs[a] === this.regs[b] ? 1 : 0;
this.cf = this.regs[a] < this.regs[b] ? 1 : 0;
break;
case ISA.CMPI:
this.zf = this.regs[a] === imm16 ? 1 : 0;
this.cf = this.regs[a] < imm16 ? 1 : 0;
break;
case ISA.JMP: this.pc = imm16; break;
case ISA.JZ:  if (this.zf === 1) this.pc = imm16; break;
case ISA.JNZ: if (this.zf === 0) this.pc = imm16; break;
case ISA.JLT: if (this.cf === 1) this.pc = imm16; break;
case ISA.JGT: if (this.zf === 0 && this.cf === 0) this.pc = imm16; break;
case ISA.CALL:
if (this.sp <= 0) throw new Error('[VM] Stack Overflow');
this.stack[--this.sp] = this.pc;
this.pc = imm16;
break;
case ISA.RET:
if (this.sp >= 1024) throw new Error('[VM] Stack Underflow');
this.pc = this.stack[this.sp++];
break;
case ISA.PUSH:
if (this.sp <= 0) throw new Error('[VM] Stack Overflow');
this.stack[--this.sp] = this.regs[a];
break;
case ISA.POP:
if (this.sp >= 1024) throw new Error('[VM] Stack Underflow');
this.regs[a] = this.stack[this.sp++];
break;
case ISA.WIRE_XCHG: {
const txSlice = this.mem.slice(imm16, imm16 + a);
const rx = this.ioExchange ? this.ioExchange(txSlice) : new Uint8Array(0);
this.mem.set(rx.slice(0, 256), 0x0200);
this.regs[7] = rx.length;
break;
}
case ISA.WIRE_TX: {
const len = this.regs[a] & 0xFFFF;
const txSlice = this.mem.slice(imm16, imm16 + len);
if (this.ioExchange) this.ioExchange(txSlice);
break;
}
case ISA.WIRE_RX: {
const rx = this.ioExchange ? this.ioExchange(new Uint8Array(0)) : new Uint8Array(0);
this.mem.set(rx.slice(0, this.regs[a] & 0xFFFF), imm16);
this.regs[a] = rx.length;
break;
}
case ISA.HALT:
this.halted = true;
this.exitCode = a;
return false;
default:
throw new Error(`[VM] Illegal Opcode 0x${op.toString(16)} at PC=0x${execAddr.toString(16)}`);
}
return true;
}
async runAsync(maxCycles = 100000) {
while (!this.halted && this.cycles < maxCycles) {
 const op = this.bytecode?.[this.pc];
 if ([ISA.WIRE_XCHG, ISA.WIRE_TX, ISA.WIRE_RX].includes(op)) {
  const a = this.bytecode[this.pc + 1], address = (this.bytecode[this.pc + 2] << 8) | this.bytecode[this.pc + 3];
  const size = op === ISA.WIRE_XCHG ? a : op === ISA.WIRE_TX ? this.regs[a] & 65535 : 0;
  const tx = this.mem.slice(address, address + size);
  const handler = this.ioExchange;
  if (!handler) throw new Error('Wire transport is not connected.');
  const rx = await handler(tx);
  this.ioExchange = () => rx || new Uint8Array();
  try { this.step(); } finally { this.ioExchange = handler; }
 } else this.step();
 if (this.cycles % 2000 === 0) await new Promise(resolve => setTimeout(resolve, 0));
}
return {halted:this.halted,exitCode:this.exitCode,cycles:this.cycles,regs:Array.from(this.regs),zf:this.zf,cf:this.cf};
}
run(maxCycles = 100000) {
while (!this.halted && this.cycles < maxCycles) {
this.step();
}
return {
halted: this.halted,
exitCode: this.exitCode,
cycles: this.cycles,
regs: Array.from(this.regs),
zf: this.zf,
cf: this.cf
};
}
}
// Public Pipeline Entry Point
function compileSource(sourceCode) {
const tokens = tokenize(sourceCode);
const ast = parse(tokens);
const { ir, vars, consts } = lowerToIR(ast);
const { bytecode, labels, listing } = assembleIR(ir);
return { tokens, ast, ir, vars, consts, bytecode, labels, listing };
}
return { ISA, REV_ISA, tokenize, parse, lowerToIR, assembleIR, compileSource, DeterministicVM };
})();