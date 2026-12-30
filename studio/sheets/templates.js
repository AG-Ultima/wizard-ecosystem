/* Wizard Sheets - built-in templates */
(function (root) {
'use strict';
var EN = root.WizSheetEngine;
var HDR = { b: 1, color: '#ffffff', bg: '#2d2547' }, GOLD = { b: 1, bg: '#f3e6b8' }, TITLE = { b: 1, size: 18 }, MONEY = '$#,##0.00', PCT = '0%';
function mk(name) { var b = new EN.Book({ v: 1, styles: [{}], sheets: [{ name: name || 'Sheet1' }] }); b.active = 0; return b; }
function put(b, rows, r0, c0, si) { si = si || 0; r0 = r0 || 0; c0 = c0 || 0; rows.forEach(function (row, i) { row.forEach(function (v, j) { if (v !== null && v !== undefined && v !== '') b.setRaw(si, r0 + i, c0 + j, String(v)); }); }); }
function sty(b, r1, c1, r2, c2, st, si) { si = si || 0; var sh = b.sheets[si]; for (var r = r1; r <= r2; r++) for (var c = c1; c <= c2; c++) { var k = EN.key(r, c), x = sh.cells[k] || (sh.cells[k] = {}); x.s = b.styleId(Object.assign({}, b.styles[x.s || 0] || {}, st)); } }
function widths(b, arr, si) { arr.forEach(function (w, i) { b.sheets[si || 0].cols[i] = w; }); }
function box(b, r1, c1, r2, c2, si) { var C = '#bbbbbb', sh = b.sheets[si || 0]; for (var r = r1; r <= r2; r++) for (var c = c1; c <= c2; c++) sty(b, r, c, r, c, { bd: { t: C, r: C, b: C, l: C } }, si); }
function blank() { return mk('Sheet1'); }
function budget() {
  var b = mk('Budget'); put(b, [['Monthly budget'], [''], ['Income', 'Planned', 'Actual'], ['Paycheck', 3000, 3000], ['Side income', 200, 150], ['Other', 0, 0], ['Total income', '=SUM(B4:B6)', '=SUM(C4:C6)'], [''], ['Expenses', 'Planned', 'Actual'], ['Rent', 1100, 1100], ['Groceries', 400, 430], ['Transport', 150, 120], ['Utilities', 180, 165], ['Eating out', 120, 160], ['Fun', 100, 90], ['Savings', 300, 300], ['Total expenses', '=SUM(B10:B16)', '=SUM(C10:C16)'], [''], ['Left over', '=B7-B17', '=C7-C17']]);
  sty(b, 0, 0, 0, 0, TITLE); sty(b, 2, 0, 2, 2, HDR); sty(b, 8, 0, 8, 2, HDR); sty(b, 6, 0, 6, 2, GOLD); sty(b, 16, 0, 16, 2, GOLD); sty(b, 18, 0, 18, 2, { b: 1, bg: '#cfeccf' }); sty(b, 3, 1, 18, 2, { nf: MONEY }); widths(b, [180, 110, 110]); return b;
}
function expenses() {
  var b = mk('Expenses'); put(b, [['Date', 'What', 'Category', 'Amount'], ['1/3/2027', 'Groceries', 'Food', 54.2], ['1/5/2027', 'Bus pass', 'Transport', 40], ['1/9/2027', 'Movie', 'Fun', 14.5], ['1/12/2027', 'Lunch', 'Food', 11.75]]);
  put(b, [['Category', 'Total'], ['Food', '=SUMIF($C$2:$C$200,F2,$D$2:$D$200)'], ['Transport', '=SUMIF($C$2:$C$200,F3,$D$2:$D$200)'], ['Fun', '=SUMIF($C$2:$C$200,F4,$D$2:$D$200)'], ['Other', '=SUMIF($C$2:$C$200,F5,$D$2:$D$200)'], ['All', '=SUM(D2:D200)']], 0, 5);
  sty(b, 0, 0, 0, 3, HDR); sty(b, 0, 5, 0, 6, HDR); sty(b, 1, 0, 40, 0, { nf: 'm/d/yyyy', al: 'left' }); sty(b, 1, 3, 40, 3, { nf: MONEY }); sty(b, 1, 6, 5, 6, { nf: MONEY }); sty(b, 5, 5, 5, 6, GOLD); widths(b, [100, 170, 110, 100, 30, 100, 100]); b.sheets[0].freeze = { r: 1, c: 0 }; return b;
}
function loan() {
  var b = mk('Loan'); put(b, [['Loan calculator'], [''], ['Loan amount', 15000], ['Yearly interest rate', 0.065], ['Years', 5], [''], ['Monthly payment', '=-PMT(B4/12,B5*12,B3)'], ['Total paid', '=B7*B5*12'], ['Total interest', '=B8-B3']]);
  sty(b, 0, 0, 0, 0, TITLE); sty(b, 2, 1, 4, 1, { bg: '#fff3c4', color: '#1a3a8a' }); sty(b, 2, 1, 2, 1, { nf: MONEY }); sty(b, 3, 1, 3, 1, { nf: '0.00%' }); sty(b, 6, 0, 8, 1, GOLD); sty(b, 6, 1, 8, 1, { nf: MONEY }); widths(b, [190, 130]); return b;
}
function savings() {
  var b = mk('Savings goal'); put(b, [['Savings goal'], [''], ['Goal', 1200], ['Saved so far', 350], ['Left to save', '=B3-B4'], ['Progress', '=B4/B3'], ['Weekly saving', 40], ['Weeks to go', '=ROUNDUP(B5/B7,0)'], ['Done by', '=TODAY()+B8*7']]);
  sty(b, 0, 0, 0, 0, TITLE); sty(b, 2, 1, 4, 1, { nf: MONEY }); sty(b, 5, 1, 5, 1, { nf: PCT, b: 1 }); sty(b, 6, 1, 6, 1, { nf: MONEY, bg: '#fff3c4' }); sty(b, 8, 1, 8, 1, { nf: 'mmmm d, yyyy' }); sty(b, 2, 1, 2, 1, { bg: '#fff3c4' }); widths(b, [150, 150]); return b;
}
function invoice() {
  var b = mk('Invoice'); put(b, [['INVOICE'], [''], ['From', 'Your name'], ['To', 'Client name'], ['Invoice #', '001'], ['Date', '=TODAY()'], [''], ['Item', 'Qty', 'Price', 'Total'], ['Design work', 4, 60, '=B9*C9'], ['Revisions', 2, 45, '=B10*C10'], ['', '', '', ''], ['', '', '', ''], ['', '', '', ''], ['', '', 'Subtotal', '=SUM(D9:D13)'], ['', '', 'Tax', '=D14*B16'], ['Tax rate', 0.08, 'Total', '=D14+D15']]);
  sty(b, 0, 0, 0, 0, { b: 1, size: 24, color: '#2d2547' }); sty(b, 7, 0, 7, 3, HDR); sty(b, 2, 0, 5, 0, { b: 1 }); sty(b, 5, 1, 5, 1, { nf: 'mmmm d, yyyy', al: 'left' }); sty(b, 8, 2, 14, 3, { nf: MONEY }); sty(b, 15, 3, 15, 3, { nf: MONEY, b: 1, bg: '#f3e6b8' }); sty(b, 15, 2, 15, 2, { b: 1 }); sty(b, 15, 1, 15, 1, { nf: PCT }); sty(b, 13, 2, 14, 2, { al: 'right' }); widths(b, [220, 70, 90, 110]); return b;
}
function grades() {
  var b = mk('Grades'); put(b, [['Student', 'Quiz 1', 'Quiz 2', 'Midterm', 'Final', 'Average', 'Grade'], ['Ada', 92, 88, 90, 95], ['Ben', 75, 80, 68, 72], ['Cleo', 85, 91, 79, 88], ['Dev', 60, 55, 70, 65]]);
  for (var r = 2; r <= 5; r++) { b.setRaw(0, r - 1, 5, '=AVERAGE(B' + r + ':E' + r + ')'); b.setRaw(0, r - 1, 6, '=IF(F' + r + '>=90,"A",IF(F' + r + '>=80,"B",IF(F' + r + '>=70,"C",IF(F' + r + '>=60,"D","F"))))'); }
  put(b, [['Class average', '=AVERAGE(B2:B5)', '=AVERAGE(C2:C5)', '=AVERAGE(D2:D5)', '=AVERAGE(E2:E5)', '=AVERAGE(F2:F5)']], 6, 0); sty(b, 0, 0, 0, 6, HDR); sty(b, 1, 5, 6, 5, { nf: '0.0' }); sty(b, 1, 6, 4, 6, { al: 'center', b: 1 }); sty(b, 6, 0, 6, 6, GOLD); sty(b, 6, 1, 6, 5, { nf: '0.0' }); widths(b, [130, 80, 80, 80, 80, 90, 70]); b.sheets[0].freeze = { r: 1, c: 1 }; return b;
}
function timetable() {
  var b = mk('Week'); var days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']; put(b, [[''].concat(days)], 0, 0); var t = ['8:00', '9:00', '10:00', '11:00', '12:00', '1:00', '2:00', '3:00']; t.forEach(function (x, i) { b.setRaw(0, i + 1, 0, x + (i < 4 ? ' AM' : ' PM').replace('8:00 PM', '8:00 AM')); });
  b.setRaw(0, 1, 0, '8:00 AM'); b.setRaw(0, 2, 0, '9:00 AM'); b.setRaw(0, 3, 0, '10:00 AM'); b.setRaw(0, 4, 0, '11:00 AM'); b.setRaw(0, 5, 0, '12:00 PM'); put(b, [['Math', 'English', 'Math', 'Science', 'Art']], 1, 1);
  sty(b, 0, 0, 0, 5, HDR); sty(b, 1, 0, 8, 0, { b: 1, bg: '#ece8f6', al: 'right' }); box(b, 1, 1, 8, 5); sty(b, 1, 1, 8, 5, { al: 'center', va: 'middle', wrap: 1 }); widths(b, [90, 110, 110, 110, 110, 110]); for (var r = 1; r <= 8; r++) b.sheets[0].rows[r] = 36; return b;
}
function planner() {
  var b = mk('Assignments'); put(b, [['Subject', 'Assignment', 'Due', 'Done', 'Notes'], ['Math', 'Chapter 4 problems', '1/10/2027', 'No'], ['English', 'Essay draft', '1/14/2027', 'No'], ['Science', 'Lab report', '1/18/2027', 'Yes']]);
  sty(b, 0, 0, 0, 4, HDR); sty(b, 1, 2, 60, 2, { nf: 'ddd mmm d', al: 'left' }); sty(b, 1, 3, 60, 3, { al: 'center' }); widths(b, [110, 220, 110, 70, 220]); b.sheets[0].freeze = { r: 1, c: 0 };
  put(b, [['Open', '=COUNTIF(D2:D60,"No")']], 0, 6); sty(b, 0, 6, 0, 7, GOLD); widths(b, [110, 220, 110, 70, 220, 30, 70, 50]); return b;
}
function project() {
  var b = mk('Project'); put(b, [['Task', 'Owner', 'Status', 'Due', 'Priority'], ['Plan the thing', 'Me', 'Done', '1/6/2027', 'High'], ['Build the thing', 'Me', 'In progress', '1/20/2027', 'High'], ['Test the thing', 'Sam', 'Not started', '1/27/2027', 'Medium'], ['Ship the thing', 'Me', 'Not started', '2/3/2027', 'High']]);
  put(b, [['Status', 'Count'], ['Not started', '=COUNTIF(C2:C200,F2)'], ['In progress', '=COUNTIF(C2:C200,F3)'], ['Done', '=COUNTIF(C2:C200,F4)']], 0, 5); sty(b, 0, 0, 0, 4, HDR); sty(b, 0, 5, 0, 6, HDR); sty(b, 1, 3, 100, 3, { nf: 'mmm d', al: 'left' }); widths(b, [190, 90, 110, 80, 90, 110, 70]); b.sheets[0].freeze = { r: 1, c: 0 };
  b.sheets[0].charts = [{ id: 'chp1', type: 'pie', range: 'F1:G4', title: 'Status', x: 760, y: 60, w: 340, h: 240 }]; return b;
}
function sales() {
  var b = mk('Sales'); put(b, [['Month', 'Product A', 'Product B', 'Total'], ['Jan', 120, 90], ['Feb', 135, 110], ['Mar', 150, 105], ['Apr', 142, 130], ['May', 170, 145], ['Jun', 190, 150], ['Total', '=SUM(B2:B7)', '=SUM(C2:C7)', '=SUM(D2:D7)']]);
  for (var r = 2; r <= 7; r++) b.setRaw(0, r - 1, 3, '=B' + r + '+C' + r); sty(b, 0, 0, 0, 3, HDR); sty(b, 7, 0, 7, 3, GOLD); sty(b, 1, 1, 7, 3, { nf: '$#,##0' }); widths(b, [90, 100, 100, 100]);
  b.sheets[0].charts = [{ id: 'chs1', type: 'bar', range: 'A1:C7', title: 'Sales by month', x: 460, y: 20, w: 440, h: 290 }]; return b;
}
function habits() {
  var b = mk('Habits'); var d = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']; put(b, [['Habit'].concat(d).concat(['Days']), ['Read 20 min', 'x', 'x', '', 'x', '', '', 'x'], ['Exercise', '', 'x', '', 'x', '', 'x', ''], ['Water', 'x', 'x', 'x', 'x', 'x', '', ''], ['Sleep by 11', 'x', '', 'x', '', 'x', 'x', 'x'], ['', '', '', '', '', '', '', '']]);
  for (var r = 2; r <= 6; r++) b.setRaw(0, r - 1, 8, '=COUNTIF(B' + r + ':H' + r + ',"x")'); sty(b, 0, 0, 0, 8, HDR); box(b, 1, 1, 5, 7); sty(b, 1, 1, 5, 8, { al: 'center' }); sty(b, 1, 8, 5, 8, { b: 1, bg: '#f3e6b8' }); widths(b, [150, 54, 54, 54, 54, 54, 54, 54, 70]); return b;
}
function meals() {
  var b = mk('Meals'); put(b, [['Day', 'Breakfast', 'Lunch', 'Dinner'], ['Monday', 'Oatmeal', 'Sandwich', 'Pasta'], ['Tuesday', 'Toast', 'Leftover pasta', 'Tacos'], ['Wednesday', '', '', ''], ['Thursday', '', '', ''], ['Friday', '', '', ''], ['Saturday', '', '', ''], ['Sunday', '', '', '']]);
  put(b, [['Shopping list', 'Got it'], ['Oats', ''], ['Bread', ''], ['Pasta', ''], ['Tortillas', '']], 0, 5); sty(b, 0, 0, 0, 3, HDR); sty(b, 0, 5, 0, 6, HDR); sty(b, 1, 0, 7, 0, { b: 1, bg: '#ece8f6' }); box(b, 1, 1, 7, 3); box(b, 1, 5, 20, 6); widths(b, [110, 130, 130, 130, 30, 170, 70]); return b;
}
function workout() {
  var b = mk('Workout'); put(b, [['Date', 'Exercise', 'Sets', 'Reps', 'Weight (lb)', 'Volume'], ['1/4/2027', 'Squat', 3, 8, 135], ['1/4/2027', 'Bench press', 3, 8, 95], ['1/6/2027', 'Deadlift', 3, 5, 185]]);
  for (var r = 2; r <= 60; r++) b.setRaw(0, r - 1, 5, '=IF(C' + r + '="","",C' + r + '*D' + r + '*E' + r + ')'); sty(b, 0, 0, 0, 5, HDR); sty(b, 1, 0, 60, 0, { nf: 'm/d/yyyy', al: 'left' }); sty(b, 1, 5, 60, 5, { nf: '#,##0' }); widths(b, [100, 160, 60, 60, 110, 90]); b.sheets[0].freeze = { r: 1, c: 0 }; return b;
}
function inventory() {
  var b = mk('Inventory'); put(b, [['Item', 'SKU', 'In stock', 'Reorder at', 'Unit cost', 'Value', 'Status'], ['Widget', 'W-100', 42, 20, 3.5], ['Gadget', 'G-200', 8, 15, 12], ['Gizmo', 'Z-300', 120, 40, 1.25]]);
  for (var r = 2; r <= 100; r++) { b.setRaw(0, r - 1, 5, '=IF(C' + r + '="","",C' + r + '*E' + r + ')'); b.setRaw(0, r - 1, 6, '=IF(C' + r + '="","",IF(C' + r + '<=D' + r + ',"Reorder","OK"))'); } sty(b, 0, 0, 0, 6, HDR); sty(b, 1, 4, 100, 5, { nf: MONEY }); sty(b, 1, 6, 100, 6, { al: 'center' }); widths(b, [150, 90, 90, 90, 90, 100, 90]); b.sheets[0].freeze = { r: 1, c: 0 }; return b;
}
function attendance() {
  var b = mk('Attendance'); put(b, [['Name', 'W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'Present', 'Rate'], ['Ada', 'x', 'x', 'x', '', 'x', 'x'], ['Ben', 'x', '', 'x', 'x', 'x', ''], ['Cleo', 'x', 'x', 'x', 'x', 'x', 'x']]);
  for (var r = 2; r <= 40; r++) { b.setRaw(0, r - 1, 7, '=IF(A' + r + '="","",COUNTIF(B' + r + ':G' + r + ',"x"))'); b.setRaw(0, r - 1, 8, '=IF(A' + r + '="","",H' + r + '/6)'); } sty(b, 0, 0, 0, 8, HDR); sty(b, 1, 1, 40, 8, { al: 'center' }); sty(b, 1, 8, 40, 8, { nf: PCT }); widths(b, [140, 50, 50, 50, 50, 50, 50, 80, 70]); return b;
}
function todo() {
  var b = mk('To-do'); put(b, [['Task', 'Due', 'Done'], ['Pay rent', '1/1/2027', 'Yes'], ['Call the dentist', '1/8/2027', 'No'], ['Clean the garage', '1/15/2027', 'No']]); sty(b, 0, 0, 0, 2, HDR); sty(b, 1, 1, 100, 1, { nf: 'mmm d', al: 'left' }); sty(b, 1, 2, 100, 2, { al: 'center' }); widths(b, [260, 100, 70]); return b;
}
var list = [
  { id: 'b-blank', name: 'Blank', category: 'Other', description: 'An empty grid', build: blank },
  { id: 'b-budget', name: 'Monthly budget', category: 'Money', description: 'Planned against actual, with what is left over', build: budget },
  { id: 'b-expenses', name: 'Expense tracker', category: 'Money', description: 'Log spending and see totals by category', build: expenses },
  { id: 'b-loan', name: 'Loan calculator', category: 'Money', description: 'Monthly payment and total interest', build: loan },
  { id: 'b-savings', name: 'Savings goal', category: 'Money', description: 'How long until you get there', build: savings },
  { id: 'b-invoice', name: 'Invoice', category: 'Work', description: 'Line items, subtotal, tax and total', build: invoice },
  { id: 'b-grades', name: 'Grade book', category: 'School', description: 'Averages and letter grades', build: grades },
  { id: 'b-timetable', name: 'Weekly timetable', category: 'School', description: 'Classes by day and hour', build: timetable },
  { id: 'b-planner', name: 'Assignment planner', category: 'School', description: 'Due dates and what is still open', build: planner },
  { id: 'b-attendance', name: 'Attendance sheet', category: 'School', description: 'Weekly marks with a rate', build: attendance },
  { id: 'b-project', name: 'Project tracker', category: 'Work', description: 'Tasks, owners, status and a chart', build: project },
  { id: 'b-sales', name: 'Sales report', category: 'Work', description: 'Monthly numbers with a chart', build: sales },
  { id: 'b-habits', name: 'Habit tracker', category: 'Planning', description: 'A week of check marks', build: habits },
  { id: 'b-meals', name: 'Meal planner', category: 'Planning', description: 'The week\u2019s meals plus a shopping list', build: meals },
  { id: 'b-todo', name: 'To-do list', category: 'Lists & logs', description: 'Simple, with due dates', build: todo },
  { id: 'b-workout', name: 'Workout log', category: 'Lists & logs', description: 'Sets, reps and total volume', build: workout },
  { id: 'b-inventory', name: 'Inventory', category: 'Lists & logs', description: 'Stock, value and reorder flags', build: inventory }
];
list.forEach(function (t) { t.builtin = true; });
function thumb(b) {
  var W = 220, H = 140, cv = document.createElement('canvas'); cv.width = W * 2; cv.height = H * 2; var g = cv.getContext('2d'); g.scale(2, 2); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  var sh = b.sheets[0], x = 0, rows = 9, cols = 6, cw = [], i; for (i = 0; i < cols; i++) cw.push(Math.min(120, (sh.cols[i] === undefined ? 100 : sh.cols[i])) * 0.62);
  var tot = cw.reduce(function (a, c) { return a + c; }, 0), sc = tot > W ? W / tot : 1, rh = 15; g.font = '8px Arial'; g.textBaseline = 'middle';
  for (var r = 0; r < rows; r++) { x = 0; for (var c = 0; c < cols; c++) { var w = cw[c] * sc, k = EN.key(r, c), cell = sh.cells[k], st = cell && cell.s ? b.styles[cell.s] || {} : {}; g.fillStyle = st.bg || '#fff'; g.fillRect(x, r * rh, w, rh); g.strokeStyle = '#e6e3ee'; g.strokeRect(x + 0.5, r * rh + 0.5, w, rh); if (cell) { var t = b.display(0, r, c); if (t) { g.save(); g.beginPath(); g.rect(x, r * rh, w, rh); g.clip(); g.fillStyle = st.color || '#222'; g.font = (st.b ? 'bold ' : '') + Math.min(11, (st.size || 11) * 0.7) + 'px Arial'; g.fillText(t, x + 3, r * rh + rh / 2); g.restore(); } } x += w; } }
  return cv.toDataURL('image/png');
}
root.WizSheetTemplates = { list: list, thumb: thumb, categories: ['Money', 'School', 'Work', 'Planning', 'Lists & logs', 'Other'] };
})(typeof window !== 'undefined' ? window : this);
