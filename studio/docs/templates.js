/* Built-in Wizard Docs templates. Shared community templates come from the server. */
(function (root) {
'use strict';
function p(t, st) { return '<p' + (st ? ' style="' + st + '"' : '') + '>' + t + '</p>'; }
function h(n, t, st) { return '<h' + n + (st ? ' style="' + st + '"' : '') + '>' + t + '</h' + n + '>'; }
function li(a) { return a.map(function (x) { return '<li>' + x + '</li>'; }).join(''); }
function ul(a) { return '<ul>' + li(a) + '</ul>'; }
function ol(a) { return '<ol>' + li(a) + '</ol>'; }
function table(rows, head) { return '<table><tbody>' + rows.map(function (r, i) { var t = head && i === 0 ? 'th' : 'td'; return '<tr>' + r.map(function (c) { return '<' + t + '>' + (c ? '<p>' + c + '</p>' : '<p><br></p>') + '</' + t + '>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>'; }
var M1 = { margins: { t: 1, r: 1, b: 1, l: 1 } };
function meta(o) { return Object.assign({ page: 'letter', orient: 'portrait', margins: { t: 1, r: 1, b: 1, l: 1 }, font: 'Arial', size: 11, lh: 1.15, pa: 6 }, o); }
var TNR = { font: 'Times New Roman', size: 12, lh: 2, pa: 0 };
var IND = 'text-indent:36pt';
var HANG = 'margin-left:36pt;text-indent:-36pt';
var C = 'text-align:center';

var T = [];
function add(id, name, desc, cat, m, body) { T.push({ id: 'b-' + id, name: name, description: desc, category: cat, meta: meta(m), body: body, builtin: true }); }

add('blank', 'Blank document', 'A clean page. Arial 11, single spacing.', 'Other', {}, '<p><br></p>');

add('mla', 'MLA essay', 'MLA 9th edition. Times New Roman 12, double-spaced, last name and page number in the header, Works Cited on its own page.', 'Essays & school',
  Object.assign({}, TNR, { header: { text: 'Lastname {page}', align: 'right' } }),
  p('Your Name') + p('Instructor Name') + p('Course Name') + p('27 December 2026') +
  p('Title of Your Essay', C) +
  p('Start your introduction here. Every paragraph begins with a half-inch first-line indent, and the whole essay is double-spaced with no extra space between paragraphs. Introduce your topic, give the context a reader needs, and finish with a thesis that tells the reader what you will argue.', IND) +
  p('Write your body paragraphs here. When you quote or paraphrase a source, put the author and page number in parentheses, like this (Author 42), and list the full source on the Works Cited page.', IND) +
  p('Close with a conclusion that returns to your thesis and says why it matters.', IND) +
  '<hr data-pb="1">' + p('Works Cited', C) +
  p('Author Last Name, First Name. <em>Title of the Book</em>. Publisher, Year.', HANG) +
  p('Author Last Name, First Name. &ldquo;Title of the Article.&rdquo; <em>Title of the Journal</em>, vol. 1, no. 2, Year, pp. 10-20.', HANG));

add('apa', 'APA paper', 'Times New Roman 12, double-spaced, title page, page number top right, References with hanging indents.', 'Essays & school',
  Object.assign({}, TNR, { header: { text: '{page}', align: 'right' } }),
  p('<br>') + p('<br>') + p('<strong>Title of Your Paper</strong>', C) + p('Your Name', C) + p('Department, University', C) + p('Course Number: Course Name', C) + p('Instructor Name', C) + p('27 December 2026', C) +
  '<hr data-pb="1">' + p('<strong>Title of Your Paper</strong>', C) +
  p('Begin your introduction here. Each paragraph has a half-inch first-line indent. Cite sources with the author and year, like this (Author, 2024).', IND) +
  h(2, 'Method', 'font-size:12pt') + p('Describe what you did.', IND) + h(2, 'Results', 'font-size:12pt') + p('Describe what you found.', IND) +
  '<hr data-pb="1">' + p('<strong>References</strong>', C) +
  p('Author, A. A. (Year). <em>Title of the work</em>. Publisher.', HANG));

add('chicago', 'Chicago paper', 'Times New Roman 12, double-spaced, title page, page numbers in the footer, Bibliography with hanging indents.', 'Essays & school',
  Object.assign({}, TNR, { footer: { text: '{page}', align: 'center' } }),
  p('<br>') + p('<br>') + p('<br>') + p('Title of Your Paper', C) + p('<br>') + p('Your Name', C) + p('Course Name', C) + p('Instructor Name', C) + p('27 December 2026', C) +
  '<hr data-pb="1">' + p('Begin your paper here. Use footnotes or endnotes for citations.', IND) +
  '<hr data-pb="1">' + p('Bibliography', C) + p('Author Last Name, First Name. <em>Title of the Book</em>. City: Publisher, Year.', HANG + ';line-height:1'));

add('report', 'Report', 'Title block, summary, numbered sections. Georgia 11.', 'Essays & school', { font: 'Georgia', size: 11, lh: 1.3, pa: 8 },
  h(1, 'Report title') + p('<em>Prepared by Your Name &middot; 27 December 2026</em>') + h(2, 'Summary') + p('A few sentences that tell the reader what this report found and what to do about it.') +
  h(2, '1. Background') + p('Explain the situation.') + h(2, '2. Findings') + ul(['First finding', 'Second finding', 'Third finding']) + h(2, '3. Recommendations') + ol(['Do this first', 'Then this']) + h(2, 'Sources') + p('Add your sources here.'));

add('lab', 'Lab report', 'Title, purpose, materials, procedure, data table, conclusion.', 'Essays & school', { font: 'Times New Roman', size: 12, lh: 1.5, pa: 6 },
  h(1, 'Lab title', C) + p('Name: _______ &nbsp; Partner: _______ &nbsp; Date: _______') + h(2, 'Purpose') + p('What question are you trying to answer?') + h(2, 'Hypothesis') + p('If ___, then ___, because ___.') +
  h(2, 'Materials') + ul(['Item', 'Item']) + h(2, 'Procedure') + ol(['Step one', 'Step two']) + h(2, 'Data') + table([['Trial', 'Measurement', 'Notes'], ['1', '', ''], ['2', '', ''], ['3', '', '']], true) + p('<br>') + h(2, 'Conclusion') + p('Was your hypothesis supported? What would you change?'));

add('book', 'Book report', 'Summary, characters, theme, your opinion.', 'Essays & school', { font: 'Georgia', size: 12, lh: 1.5, pa: 6 },
  h(1, 'Book report') + p('<strong>Title:</strong> &nbsp; <strong>Author:</strong> &nbsp; <strong>Pages:</strong>') + h(2, 'Summary') + p('Tell the story in your own words, without spoilers for the ending.') + h(2, 'Main characters') + ul(['Name: who they are', 'Name: who they are']) + h(2, 'Theme') + p('What is the book really about?') + h(2, 'My opinion') + p('Would you recommend it? Why?'));

add('lesson', 'Lesson plan', 'Objectives, materials, timed activities, assessment.', 'Essays & school', { font: 'Arial', size: 11, lh: 1.15, pa: 6 },
  h(1, 'Lesson plan') + table([['Subject', ''], ['Grade', ''], ['Date', ''], ['Length', '']]) + p('<br>') + h(2, 'Objectives') + p('Students will be able to&hellip;') + h(2, 'Materials') + ul(['', '']) +
  h(2, 'Plan') + table([['Time', 'Activity', 'Notes'], ['5 min', 'Warm-up', ''], ['15 min', 'Teach', ''], ['20 min', 'Practice', ''], ['5 min', 'Wrap-up', '']], true) + p('<br>') + h(2, 'Assessment') + p('How will you know they got it?'));

add('resume', 'Resume', 'One clean page: contact line, experience, education, skills.', 'Work', { margins: { t: 0.7, r: 0.8, b: 0.7, l: 0.8 }, size: 10.5, lh: 1.15, pa: 4 },
  h(1, 'Your Name', 'margin:0;font-size:24pt') + p('City, State &middot; you@example.com &middot; (555) 555-0100 &middot; yoursite.dev', 'color:#555') +
  h(2, 'Experience', 'border-bottom:1px solid #999;font-size:12pt') + p('<strong>Job title</strong>, Company &mdash; <em>2024 to present</em>') + ul(['What you did, and the result it had', 'Another achievement with a number in it']) +
  p('<strong>Job title</strong>, Company &mdash; <em>2022 to 2024</em>') + ul(['What you did, and the result it had']) +
  h(2, 'Education', 'border-bottom:1px solid #999;font-size:12pt') + p('<strong>Degree</strong>, School &mdash; <em>Year</em>') +
  h(2, 'Skills', 'border-bottom:1px solid #999;font-size:12pt') + p('Skill, skill, skill, skill'));

add('cover', 'Cover letter', 'Short and direct. Your details, date, employer, three paragraphs.', 'Work', {},
  p('Your Name<br>Your Address<br>you@example.com') + p('27 December 2026') + p('Hiring Manager Name<br>Company<br>Company Address') + p('Dear Hiring Manager,') +
  p('Open with the job you want and one reason you are the right person for it.') + p('Give your strongest one or two examples. Be specific and keep it short.') + p('Close by saying you would welcome a conversation. Thank them for their time.') + p('Sincerely,') + p('<br>') + p('Your Name'));

add('bizletter', 'Business letter', 'Full block format.', 'Letters', { font: 'Times New Roman', size: 12, lh: 1, pa: 12 },
  p('Your Name<br>Street Address<br>City, State ZIP') + p('27 December 2026') + p('Recipient Name<br>Title<br>Company<br>Street Address<br>City, State ZIP') + p('Dear Mr./Ms. Last Name:') +
  p('Say why you are writing in the first sentence.') + p('Add the details and anything you need from them.') + p('Thank them and say what happens next.') + p('Sincerely,') + p('<br>') + p('Your Name'));

add('proposal', 'Project proposal', 'Problem, goal, plan, timeline, budget.', 'Work', { font: 'Arial', size: 11, lh: 1.25, pa: 8 },
  h(1, 'Project proposal') + p('<em>Prepared by Your Name &middot; 27 December 2026</em>') + h(2, 'The problem') + p('What is wrong, and who feels it?') + h(2, 'The goal') + p('What does success look like?') +
  h(2, 'Plan') + ol(['Phase one', 'Phase two', 'Phase three']) + h(2, 'Timeline') + table([['Milestone', 'Date'], ['Start', ''], ['Halfway check', ''], ['Done', '']], true) + p('<br>') + h(2, 'Budget') + table([['Item', 'Cost'], ['', ''], ['<strong>Total</strong>', '']], true));

add('press', 'Press release', 'Headline, dateline, body, boilerplate, contact.', 'Work', { font: 'Times New Roman', size: 12, lh: 1.3, pa: 8 },
  p('<strong>FOR IMMEDIATE RELEASE</strong>') + h(1, 'Headline that says the news in one line', C) + p('<em>Subheadline with a little more detail</em>', C) +
  p('<strong>CITY, State &mdash; 27 December 2026 &mdash;</strong> Lead paragraph: who, what, when, where, why.') + p('Second paragraph: a quote from someone involved, and more detail.') +
  h(3, 'About Company') + p('One paragraph about who you are.') + h(3, 'Contact') + p('Name &middot; email &middot; phone') + p('###', C));

add('meeting', 'Meeting notes', 'Attendees, agenda, decisions, action items.', 'Notes', { font: 'DM Sans', size: 11, lh: 1.3, pa: 6 },
  h(1, 'Meeting notes') + p('<strong>Date:</strong> 27 December 2026 &nbsp; <strong>Attendees:</strong> ') + h(2, 'Agenda') + ol(['', '']) + h(2, 'Decisions') + ul(['']) +
  h(2, 'Action items') + table([['Who', 'What', 'By when'], ['', '', ''], ['', '', '']], true));

add('cornell', 'Class notes', 'Questions on the left, notes on the right, summary underneath.', 'Notes', { font: 'Arial', size: 11, lh: 1.3, pa: 6 },
  h(1, 'Topic &middot; Class &middot; Date') + table([['Questions / keywords', 'Notes'], ['<br>', '<br>']], true) + p('<br>') + h(3, 'Summary') + p('Write what the whole page was about in two sentences.'));

add('todo', 'Weekly planner', 'Seven days and a list for the things that float.', 'Personal', { font: 'DM Sans', size: 11, lh: 1.2, pa: 4 },
  h(1, 'This week') + table([['Mon', 'Tue', 'Wed', 'Thu'], ['<br><br><br>', '<br>', '<br>', '<br>'], ['Fri', 'Sat', 'Sun', 'Floating'], ['<br><br><br>', '<br>', '<br>', '<br>']]) + p('<br>') + h(3, 'Priorities') + ol(['', '', '']));

add('journal', 'Journal page', 'Date, three lines of gratitude, free write.', 'Personal', { font: 'Cormorant Garamond', size: 14, lh: 1.6, pa: 8 },
  h(1, 'Dear journal,') + p('<em>27 December 2026</em>') + h(3, 'Three good things') + ol(['', '', '']) + h(3, 'Free write') + p('<br>'));

add('invoice', 'Invoice', 'Simple invoice with line items and a total.', 'Work', { font: 'Arial', size: 10.5, lh: 1.15, pa: 4 },
  h(1, 'Invoice') + p('<strong>From:</strong> Your Name, address<br><strong>To:</strong> Client, address<br><strong>Invoice #</strong> 001 &nbsp; <strong>Date:</strong> 27 December 2026') + p('<br>') +
  table([['Description', 'Qty', 'Rate', 'Amount'], ['', '', '', ''], ['', '', '', ''], ['', '', '<strong>Total</strong>', '']], true) + p('<br>') + p('Payment due within 30 days. Thank you.'));

root.WizTemplates = { list: T, categories: ['Essays & school', 'Work', 'Letters', 'Personal', 'Notes', 'Other'] };
})(window);
