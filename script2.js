/* ============================================================
   INTERACTIVE SCIENTIFIC & STANDARD CALCULATOR
   Aizen Ford S. Remo · HTML5 / CSS3 / vanilla JavaScript

   1. Elements + state
   2. Safe expression parser (no eval)
   3. Number + expression display helpers
   4. Input actions
   5. Rendering
   6. Buttons, keyboard and mode wiring
   ============================================================ */

(function () {
  "use strict";

  /* ----------------------------------------------------------
     1. Elements + state
     ---------------------------------------------------------- */
  var exprEl = document.getElementById("expr");
  var resultEl = document.getElementById("result");
  var keypad = document.getElementById("keypad");
  var angleBtn = document.getElementById("angleBtn");
  var degKey = document.getElementById("degKey");

  var state = {
    expr: "",            // raw expression, e.g. "512*16"
    lastExpr: "",        // expression that produced the shown answer
    lastValue: null,     // numeric answer
    justEvaluated: false,
    angle: "DEG",
    error: ""
  };

  var MAX_DIGITS = 15;

  /* ----------------------------------------------------------
     2. Safe expression parser
     Grammar:
       expression := term (('+' | '-') term)*
       term       := unary (('*' | '/') unary | implicit unary)*
       unary      := ('+' | '-') unary | power
       power      := postfix ('^' unary)?
       postfix    := primary '!'*
       primary    := number | constant | function operand | '(' expression ')'
     ---------------------------------------------------------- */

  function tokenize(src) {
    var tokens = [];
    var i = 0;

    while (i < src.length) {
      var ch = src.charAt(i);

      if (ch === " ") { i++; continue; }

      if ((ch >= "0" && ch <= "9") || ch === ".") {
        var start = i;
        while (i < src.length) {
          var c = src.charAt(i);
          if ((c >= "0" && c <= "9") || c === ".") i++;
          else break;
        }
        var raw = src.slice(start, i);
        var value = Number(raw);
        if (raw === "." || !isFinite(value)) throw new Error("Invalid number");
        tokens.push({ type: "num", value: value });
        continue;
      }

      if (/[a-zA-Z]/.test(ch)) {
        var from = i;
        while (i < src.length && /[a-zA-Z]/.test(src.charAt(i))) i++;
        tokens.push({ type: "id", value: src.slice(from, i).toLowerCase() });
        continue;
      }

      if (ch === "π") { tokens.push({ type: "id", value: "pi" }); i++; continue; }
      if (ch === "√") { tokens.push({ type: "id", value: "sqrt" }); i++; continue; }
      if (ch === "×") { tokens.push({ type: "op", value: "*" }); i++; continue; }
      if (ch === "÷") { tokens.push({ type: "op", value: "/" }); i++; continue; }
      if (ch === "−") { tokens.push({ type: "op", value: "-" }); i++; continue; }

      if ("+-*/^!()".indexOf(ch) !== -1) {
        tokens.push({ type: "op", value: ch });
        i++;
        continue;
      }

      throw new Error("Unexpected character");
    }

    return tokens;
  }

  function factorial(n) {
    if (n < 0 || Math.floor(n) !== n) throw new Error("Factorial needs a whole number");
    if (n > 170) throw new Error("Number too large for factorial");
    var total = 1;
    for (var k = 2; k <= n; k++) total *= k;
    return total;
  }

  function trig(value) {
    // Clean floating-point dust such as cos(90°) = 6.1e-17.
    return Math.abs(value) < 1e-12 ? 0 : value;
  }

  function applyFunction(name, x, angle) {
    var rad = angle === "DEG" ? (x * Math.PI) / 180 : x;

    if (name === "sqrt") {
      if (x < 0) throw new Error("Cannot take the square root of a negative number");
      return Math.sqrt(x);
    }
    if (name === "sin") return trig(Math.sin(rad));
    if (name === "cos") return trig(Math.cos(rad));
    if (name === "tan") {
      if (Math.abs(Math.cos(rad)) < 1e-12) throw new Error("Tangent is undefined here");
      return trig(Math.tan(rad));
    }
    throw new Error("Unknown function");
  }

  function parse(src, angle) {
    var tokens = tokenize(src);
    var pos = 0;

    function peek() { return tokens[pos]; }
    function next() { return tokens[pos++]; }

    function expectBracket() {
      var t = peek();
      if (!t || t.type !== "op" || t.value !== ")") throw new Error("Missing a bracket");
      pos++;
    }

    function parseExpression() {
      var value = parseTerm();
      while (peek() && peek().type === "op" && (peek().value === "+" || peek().value === "-")) {
        var op = next().value;
        var rhs = parseTerm();
        value = op === "+" ? value + rhs : value - rhs;
      }
      return value;
    }

    function parseTerm() {
      var value = parseUnary();

      while (peek()) {
        var t = peek();

        if (t.type === "op" && (t.value === "*" || t.value === "/")) {
          next();
          var rhs = parseUnary();
          if (t.value === "/") {
            if (rhs === 0) throw new Error("Cannot divide by zero");
            value = value / rhs;
          } else {
            value = value * rhs;
          }
        } else if (t.type === "num" || t.type === "id" || (t.type === "op" && t.value === "(")) {
          // Implicit multiplication: 2π, 3(4+1), 2sin(30)
          value = value * parseUnary();
        } else {
          break;
        }
      }

      return value;
    }

    function parseUnary() {
      var t = peek();
      if (!t) throw new Error("Incomplete expression");

      if (t.type === "op" && (t.value === "-" || t.value === "+")) {
        next();
        var inner = parseUnary();
        return t.value === "-" ? -inner : inner;
      }

      return parsePower();
    }

    function parsePower() {
      var base = parsePostfix();
      if (peek() && peek().type === "op" && peek().value === "^") {
        next();
        return Math.pow(base, parseUnary());
      }
      return base;
    }

    function parsePostfix() {
      var value = parsePrimary();
      while (peek() && peek().type === "op" && peek().value === "!") {
        next();
        value = factorial(value);
      }
      return value;
    }

    function parsePrimary() {
      var t = peek();
      if (!t) throw new Error("Incomplete expression");

      if (t.type === "num") {
        next();
        return t.value;
      }

      if (t.type === "id") {
        next();
        var name = t.value;

        if (name === "pi") return Math.PI;
        if (name === "e") return Math.E;

        if (name === "sin" || name === "cos" || name === "tan" || name === "sqrt") {
          var arg;
          if (peek() && peek().type === "op" && peek().value === "(") {
            next();
            arg = parseExpression();
            expectBracket();
          } else {
            arg = parseUnary();
          }
          return applyFunction(name, arg, angle);
        }

        throw new Error("Unknown function");
      }

      if (t.type === "op" && t.value === "(") {
        next();
        var grouped = parseExpression();
        expectBracket();
        return grouped;
      }

      throw new Error("Invalid expression");
    }

    if (!tokens.length) throw new Error("Empty expression");

    var result = parseExpression();

    if (pos !== tokens.length) throw new Error("Invalid expression");
    if (Number.isNaN(result)) throw new Error("Invalid input for that operation");
    if (!isFinite(result)) throw new Error("Result is out of range");

    return result;
  }

  /* ----------------------------------------------------------
     3. Display helpers
     ---------------------------------------------------------- */

  // Comma-grouped output, e.g. 8192 -> "8,192".
  function formatNumber(n) {
    if (typeof n !== "number" || Number.isNaN(n)) return "Error";
    if (!isFinite(n)) return n > 0 ? "∞" : "−∞";

    var abs = Math.abs(n);
    if (abs !== 0 && (abs >= 1e15 || abs < 1e-9)) {
      return n.toExponential(6).replace(/\.?0+e/, "e").replace("-", "−");
    }

    var text = String(parseFloat(n.toPrecision(12)));
    if (text.indexOf("e") !== -1) return text.replace("-", "−");

    var negative = text.charAt(0) === "-";
    if (negative) text = text.slice(1);

    var parts = text.split(".");
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");

    return (negative ? "−" : "") + parts.join(".");
  }

  // Raw number for continuing a calculation after "=".
  function plainNumber(n) {
    return String(parseFloat(n.toPrecision(12)));
  }

  // Readable operator signs for the small line.
  function prettyExpr(src) {
    if (!src) return "";
    return src
      .replace(/\*/g, "×")
      .replace(/\//g, "÷")
      .replace(/-/g, "−")
      .replace(/([+−×÷^])/g, " $1 ")
      .replace(/\s+/g, " ")
      .replace(/\(\s+/g, "(")
      .replace(/\s+\)/g, ")")
      .replace(/\s+!/g, "!")
      .trim();
  }

  // Close brackets the user has not typed yet, e.g. "√(81" -> "√(81)".
  function closeBrackets(text) {
    var opened = (text.match(/\(/g) || []).length;
    var closed = (text.match(/\)/g) || []).length;
    while (closed < opened) {
      text += ")";
      closed++;
    }
    return text;
  }

  // The number the user is typing now, with comma grouping.
  function formatEntry(raw) {
    if (raw.charAt(0) === ".") raw = "0" + raw;
    var parts = raw.split(".");
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return parts.join(".");
  }

  // Show the entry, not an answer. Nothing is calculated before "=".
  function currentEntry() {
    if (!state.expr) return "0";

    // The number at the end of the expression, e.g. the "3" in "12+3".
    var tail = (state.expr.match(/[\d.]*$/) || [""])[0];
    if (tail && /[0-9]/.test(tail)) return formatEntry(tail);

    // Otherwise keep the last number typed, e.g. 12 after "12+".
    var numbers = state.expr.match(/\d+(?:\.\d+)?/g);
    if (numbers && numbers.length) return formatEntry(numbers[numbers.length - 1]);

    return "0";
  }

  function render() {
    if (state.error) {
      exprEl.textContent = state.error;
      exprEl.classList.add("has-error");
      resultEl.textContent = "Error";
      resultEl.classList.add("has-error");
      return;
    }

    exprEl.classList.remove("has-error");
    resultEl.classList.remove("has-error");

    exprEl.textContent = state.justEvaluated
      ? prettyExpr(state.lastExpr) + " ="
      : prettyExpr(state.expr);

    resultEl.textContent = state.justEvaluated
      ? formatNumber(state.lastValue)
      : currentEntry();
  }

  /* ----------------------------------------------------------
     4. Input actions
     ---------------------------------------------------------- */

  function clearAll() {
    state.expr = "";
    state.lastExpr = "";
    state.lastValue = null;
    state.justEvaluated = false;
    state.error = "";
    render();
  }

  // Start a new calculation when a digit follows an answer.
  function startFresh() {
    if (!state.justEvaluated) return;
    state.expr = "";
    state.lastExpr = "";
    state.justEvaluated = false;
  }

  // Keep the answer as the base when an operator follows it.
  function resumeFromResult() {
    if (!state.justEvaluated) return;
    state.expr = state.lastValue === null ? "" : plainNumber(state.lastValue);
    state.lastExpr = "";
    state.justEvaluated = false;
  }

  function endsWithValue(text) {
    return /[\d)π!]$/.test(text);
  }

  function inputDigit(digit) {
    state.error = "";
    startFresh();

    if (endsWithValue(state.expr)) {
      var segment = (state.expr.match(/\d*\.?\d*$/) || [""])[0];
      if (segment.replace(/[^0-9]/g, "").length >= MAX_DIGITS) return;
      if (state.expr.slice(-1) !== "." && segment === "0") state.expr = state.expr.slice(0, -1);
    } else if (state.expr.slice(-1) === ".") {
      // Continue the decimal that is already open.
    }

    state.expr += digit;
    render();
  }

  function inputDot() {
    state.error = "";
    startFresh();

    var segment = (state.expr.match(/\d*\.?\d*$/) || [""])[0];
    if (segment.indexOf(".") !== -1) return;

    if (endsWithValue(state.expr) && segment === "") state.expr += "*";
    state.expr += segment === "" ? "0." : ".";
    render();
  }

  function inputOperator(op) {
    state.error = "";
    resumeFromResult();

    if (!state.expr) {
      if (op === "-") state.expr = "-";
      render();
      return;
    }

    var last = state.expr.slice(-1);

    if ("+-*/^".indexOf(last) !== -1) {
      if (op === "-" && last !== "-") state.expr += "-";
      else state.expr = state.expr.slice(0, -1) + op;
    } else if (last === "(") {
      if (op === "-") state.expr += "-";
    } else if (last === ".") {
      state.expr = state.expr.slice(0, -1) + op;
    } else {
      state.expr += op;
    }

    render();
  }

  function inputBracket(which) {
    state.error = "";

    if (which === "(") {
      resumeFromResult();
      if (endsWithValue(state.expr)) state.expr += "*(";
      else state.expr += "(";
    } else {
      var opened = (state.expr.match(/\(/g) || []).length;
      var closed = (state.expr.match(/\)/g) || []).length;
      if (opened > closed && endsWithValue(state.expr)) state.expr += ")";
    }

    render();
  }

  function inputFactorial() {
    state.error = "";
    resumeFromResult();
    if (endsWithValue(state.expr)) state.expr += "!";
    render();
  }

  function inputPower() {
    inputOperator("^");
  }

  function inputPi() {
    state.error = "";
    startFresh();
    if (endsWithValue(state.expr)) state.expr += "*π";
    else state.expr += "π";
    render();
  }

  function insertFunction(name) {
    state.error = "";
    startFresh();
    if (endsWithValue(state.expr)) state.expr += "*";
    state.expr += name + "(";
    render();
  }

  function backspace() {
    state.error = "";

    if (state.justEvaluated) {
      clearAll();
      return;
    }

    var group = state.expr.match(/(sin\(|cos\(|tan\(|√\()$/);
    state.expr = group
      ? state.expr.slice(0, -group[0].length)
      : state.expr.slice(0, -1);

    render();
  }

  function calculate() {
    if (!state.expr) return;

    try {
      var source = closeBrackets(state.expr);
      var value = parse(source, state.angle);
      state.lastExpr = source;
      state.lastValue = value;
      state.expr = plainNumber(value);
      state.justEvaluated = true;
      state.error = "";
    } catch (err) {
      state.error = err && err.message ? err.message : "Invalid expression";
      state.justEvaluated = false;
      state.lastExpr = "";
    }

    render();
  }

  function toggleAngle() {
    state.angle = state.angle === "DEG" ? "RAD" : "DEG";

    if (state.justEvaluated && state.lastExpr) {
      try {
        state.lastValue = parse(state.lastExpr, state.angle);
        state.expr = plainNumber(state.lastValue);
      } catch (err) {
        /* keep the previous answer if it cannot be re-evaluated */
      }
    }

    syncAngleLabels();
    render();
  }

  function syncAngleLabels() {
    var isDeg = state.angle === "DEG";
    var next = isDeg ? "radians" : "degrees";
    var label = isDeg ? "DEG" : "RAD";

    if (angleBtn) {
      angleBtn.textContent = label;
      angleBtn.setAttribute("aria-label", "Angle unit: " + (isDeg ? "degrees" : "radians") + ". Switch to " + next + ".");
    }
    if (degKey) {
      degKey.textContent = label;
      degKey.setAttribute("aria-label", "Angle unit: " + (isDeg ? "degrees" : "radians") + ". Switch to " + next + ".");
    }
  }

  function press(action) {
    if (/^[0-9]$/.test(action)) return inputDigit(action);

    switch (action) {
      case ".": return inputDot();
      case "+":
      case "-":
      case "*":
      case "/": return inputOperator(action);
      case "^": return inputPower();
      case "(":
      case ")": return inputBracket(action);
      case "!": return inputFactorial();
      case "π": return inputPi();
      case "sin":
      case "cos":
      case "tan":
      case "√": return insertFunction(action);
      case "=": return calculate();
      case "back": return backspace();
      case "clear": return clearAll();
      case "deg": return toggleAngle();
      default: return undefined;
    }
  }

  /* ----------------------------------------------------------
     5. Buttons, keyboard and mode wiring
     ---------------------------------------------------------- */

  keypad.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-key]");
    if (!btn) return;
    press(btn.getAttribute("data-key"));
    btn.blur();
  });

  angleBtn.addEventListener("click", toggleAngle);

  function flash(action) {
    var btn = document.querySelector('.key[data-key="' + action + '"]');
    if (!btn) return;
    btn.classList.add("is-active");
    window.setTimeout(function () { btn.classList.remove("is-active"); }, 120);
  }

  window.addEventListener("keydown", function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    var active = document.activeElement;
    if (active && active.classList && active.classList.contains("key") &&
        (e.key === "Enter" || e.key === " ")) {
      return; // let the focused button handle its own activation
    }

    var action = null;
    var key = e.key;

    if (/^[0-9]$/.test(key)) action = key;
    else if (key === "." || key === ",") action = ".";
    else if (key === "+" || key === "-" || key === "*" || key === "/" || key === "^") action = key;
    else if (key === "(" || key === ")") action = key;
    else if (key === "!") action = "!";
    else if (key === "Enter" || key === "=") action = "=";
    else if (key === "Backspace") action = "back";
    else if (key === "Escape") action = "clear";
    else if (key === "p" || key === "P") action = "π";

    if (!action) return;

    e.preventDefault();
    press(action);
    flash(action);
  });

  document.querySelectorAll(".mode-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var mode = btn.getAttribute("data-mode");

      document.querySelectorAll(".mode-btn").forEach(function (other) {
        var active = other === btn;
        other.classList.toggle("is-active", active);
        other.setAttribute("aria-pressed", String(active));
      });

      keypad.classList.toggle("is-scientific", mode === "scientific");
    });
  });

  /* ----------------------------------------------------------
     Boot
     ---------------------------------------------------------- */
  syncAngleLabels();
  render();
})();