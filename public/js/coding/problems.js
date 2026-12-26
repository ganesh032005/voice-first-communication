// Coding problems for the live coding round. Each one is a single function, so the same tests work in JavaScript and Python.
// examples are shown to the candidate and used by Run; hidden tests are added on Submit.
// complexity lists every answer that counts as right, in the notation of grade.js ('n', 'nlogn', '1', 'n^2', 'k', 'nlogk').
// concepts are ideas a good explanation usually mentions; need is how many of them make a complete explanation.

export const LANGUAGES = {
  javascript: { label: 'JavaScript', comment: '//' },
  python: { label: 'Python', comment: '#' },
};

export const LEVELS = {
  easy: { label: 'Easy', minutes: 15 },
  medium: { label: 'Medium', minutes: 20 },
  hard: { label: 'Hard', minutes: 30 },
};

const EDGES = ['edge cases', /\b(edge cases?|corner cases?|empty|no elements?|single (element|character|item|number)|only one|negative|duplicates?|zero|null|none|boundar(y|ies))\b/i];

export const PROBLEMS = [
  {
    id: 'two-sum', title: 'Two numbers that add up', level: 'easy', topic: 'Arrays and hashing',
    statement: 'Given an array of integers nums and an integer target, return the indices of the two numbers that add up to target. Every input has exactly one answer, and you may not use the same element twice. Return the two indices in any order.',
    spoken: 'Given an array of numbers and a target, return the positions of the two numbers that add up to the target.',
    fn: { javascript: 'twoSum', python: 'two_sum' }, params: ['nums', 'target'], unordered: true,
    examples: [[[[2, 7, 11, 15], 9], [0, 1]], [[[3, 2, 4], 6], [1, 2]]],
    hidden: [[[[3, 3], 6], [0, 1]], [[[-1, -2, -3, -4, -5], -8], [2, 4]], [[[0, 4, 3, 0], 0], [0, 3]], [[[1, 5, 9, 13, 20], 33], [3, 4]]],
    complexity: { time: ['n'], space: ['n'] },
    concepts: [
      ['a hash map of numbers seen so far', /\b(hash ?(map|table|set)?|map|dictionary|dict|object|seen|look ?up)\b/i],
      ['looking for the complement', /\b(complement|target minus|minus the (current|number)|difference|remaining|what('s| is) left|need(ed)?)\b/i],
      ['a single pass', /\b(one pass|single pass|once|only one loop|one loop|linear|o of n|o\(n\))\b/i],
      EDGES,
    ],
    need: 3,
    hint: 'Keep a map from each number you have seen to its index. For every number, check whether target minus that number is already in the map.',
  },
  {
    id: 'palindrome', title: 'Valid palindrome', level: 'easy', topic: 'Two pointers',
    statement: 'Given a string s, return true if it reads the same forwards and backwards after you lowercase it and ignore every character that is not a letter or a digit. Otherwise return false.',
    spoken: 'Given a string, return true if it reads the same forwards and backwards, ignoring case and anything that is not a letter or digit.',
    fn: { javascript: 'isPalindrome', python: 'is_palindrome' }, params: ['s'],
    examples: [[['A man, a plan, a canal: Panama'], true], [['race a car'], false]],
    hidden: [[[' '], true], [['0P'], false], [['ab_a'], true], [['No \'x\' in Nixon'], true], [['abca'], false]],
    complexity: { time: ['n'], space: ['1', 'n'] },
    concepts: [
      ['two pointers from both ends', /\b(two pointers?|left and right|both ends|start and (the )?end|from each end|front and back|beginning and end)\b/i],
      ['skipping non-alphanumeric characters', /\b(alpha ?numeric|letters? (and|or) digits?|skip|ignore|filter|clean|remove|punctuation|spaces?)\b/i],
      ['comparing case-insensitively', /\b(lower ?case|upper ?case|case|lower|upper)\b/i],
      EDGES,
    ],
    need: 3,
    hint: 'Move one pointer from the start and one from the end. Skip anything that is not a letter or digit, and compare the rest in lowercase.',
  },
  {
    id: 'brackets', title: 'Balanced brackets', level: 'easy', topic: 'Stacks',
    statement: 'Given a string s made only of the characters ( ) [ ] { }, return true if every bracket is closed by the same type of bracket, in the right order. Otherwise return false. An empty string is balanced.',
    spoken: 'Given a string of brackets, return true if every bracket is closed by the same type, in the right order.',
    fn: { javascript: 'isBalanced', python: 'is_balanced' }, params: ['s'],
    examples: [[['()[]{}'], true], [['(]'], false]],
    hidden: [[['([)]'], false], [['{[]}'], true], [[''], true], [['(('], false], [[']'], false], [['([]{()})'], true]],
    complexity: { time: ['n'], space: ['n'] },
    concepts: [
      ['a stack', /\b(stack|push|pop|last in)\b/i],
      ['matching each closing bracket to the last opening one', /\b(match(es|ing)?|pairs?|closing|opening|corresponding|same type|top)\b/i],
      ['checking the stack is empty at the end', /\b(empty at the end|left ?over|remaining|nothing left|stack is empty|empty stack|still open)\b/i],
      EDGES,
    ],
    need: 3,
    hint: 'Push every opening bracket onto a stack. For a closing bracket, the top of the stack must be its matching opening bracket. At the end the stack must be empty.',
  },
  {
    id: 'stock', title: 'Best day to buy and sell', level: 'easy', topic: 'Arrays',
    statement: 'Given an array prices where prices[i] is a stock price on day i, return the largest profit you can make by buying on one day and selling on a later day. If no profit is possible, return 0.',
    spoken: 'Given daily prices, return the largest profit from buying on one day and selling on a later day, or zero.',
    fn: { javascript: 'maxProfit', python: 'max_profit' }, params: ['prices'],
    examples: [[[[7, 1, 5, 3, 6, 4]], 5], [[[7, 6, 4, 3, 1]], 0]],
    hidden: [[[[1]], 0], [[[2, 4, 1]], 2], [[[3, 3, 5, 0, 0, 3, 1, 4]], 4], [[[1, 2]], 1], [[[]], 0]],
    complexity: { time: ['n'], space: ['1'] },
    concepts: [
      ['tracking the lowest price so far', /\b(min(imum)?|lowest|cheapest|smallest)\b/i],
      ['the profit of selling today', /\b(profit|difference|sell(ing)? (today|now|at)|current price minus)\b/i],
      ['a single pass', /\b(one pass|single pass|once|one loop|linear|o of n|o\(n\))\b/i],
      EDGES,
    ],
    need: 3,
    hint: 'Walk through the prices once. Remember the lowest price so far, and the best profit you would get by selling today.',
  },
  {
    id: 'first-unique', title: 'First character that appears once', level: 'easy', topic: 'Hashing',
    statement: 'Given a string s, return the index of the first character that appears exactly once in it. If there is none, return -1.',
    spoken: 'Given a string, return the position of the first character that appears only once, or minus one.',
    fn: { javascript: 'firstUnique', python: 'first_unique' }, params: ['s'],
    examples: [[['swiss'], 1], [['aabb'], -1]],
    hidden: [[['z'], 0], [[''], -1], [['lovelace'], 1], [['abcabd'], 2], [['xxyz'], 2]],
    complexity: { time: ['n'], space: ['1', 'n', 'k'] },
    concepts: [
      ['counting each character', /\b(count(s|ing)?|frequenc(y|ies)|tally|occurrences?|how many times)\b/i],
      ['a hash map or array of counts', /\b(hash ?(map|table)?|map|dictionary|dict|counter|array of (26|size))\b/i],
      ['a second pass in order', /\b(second (pass|loop)|two passes|again|then (loop|go|walk)|go through (it )?again|in order)\b/i],
      EDGES,
    ],
    need: 3,
    hint: 'First count how often each character appears. Then go through the string again and return the first index whose count is 1.',
  },
  {
    id: 'longest-unique', title: 'Longest run without repeats', level: 'medium', topic: 'Sliding window',
    statement: 'Given a string s, return the length of the longest substring (a run of consecutive characters) that contains no repeated character.',
    spoken: 'Given a string, return the length of the longest run of characters with no repeats.',
    fn: { javascript: 'longestUnique', python: 'longest_unique' }, params: ['s'],
    examples: [[['abcabcbb'], 3], [['bbbbb'], 1]],
    hidden: [[['pwwkew'], 3], [[''], 0], [[' '], 1], [['dvdf'], 3], [['abba'], 2], [['tmmzuxt'], 5]],
    complexity: { time: ['n'], space: ['n', 'k', '1'] },
    concepts: [
      ['a sliding window', /\b(sliding window|window|two pointers?|left (pointer|index|edge))\b/i],
      ['remembering where each character was last seen', /\b(last (seen|index|position)|set|hash|map|dictionary|dict)\b/i],
      ['moving the start past a repeat', /\b(move (the )?(left|start)|shrink|jump|advance|skip (ahead|past)|slide)\b/i],
      EDGES,
    ],
    need: 3,
    hint: 'Keep a window with a left edge. Remember the last index of every character; when a character repeats inside the window, move the left edge just past its last index.',
  },
  {
    id: 'merge-intervals', title: 'Merge overlapping intervals', level: 'medium', topic: 'Sorting',
    statement: 'Given an array of intervals where intervals[i] = [start, end], merge every overlapping pair and return the merged intervals sorted by start. Intervals that touch, like [1, 4] and [4, 5], overlap.',
    spoken: 'Given a list of intervals, merge the ones that overlap and return them sorted by start.',
    fn: { javascript: 'mergeIntervals', python: 'merge_intervals' }, params: ['intervals'],
    examples: [[[[[1, 3], [2, 6], [8, 10], [15, 18]]], [[1, 6], [8, 10], [15, 18]]], [[[[1, 4], [4, 5]]], [[1, 5]]]],
    hidden: [[[[[1, 4], [0, 4]]], [[0, 4]]], [[[[1, 4], [2, 3]]], [[1, 4]]], [[[[5, 6]]], [[5, 6]]], [[[[2, 3], [4, 5], [6, 7], [8, 9], [1, 10]]], [[1, 10]]], [[[]], []]],
    complexity: { time: ['nlogn'], space: ['n', '1', 'logn'] },
    concepts: [
      ['sorting by start', /\b(sort(ed|ing)?)\b/i],
      ['checking overlap with the last merged interval', /\b(overlap(s|ping)?|start is (less|smaller|before)|previous end|last end|end of the (last|previous)|compare)\b/i],
      ['extending the end with the larger value', /\b(extend|max(imum)? of|larger end|update (the )?end|combine|merge them)\b/i],
      EDGES,
    ],
    need: 3,
    hint: 'Sort the intervals by start. Then walk through them: if one starts before the last merged interval ends, extend that end; otherwise start a new interval.',
  },
  {
    id: 'product-except-self', title: 'Product of everything else', level: 'medium', topic: 'Prefix sums',
    statement: 'Given an array nums, return an array answer where answer[i] is the product of every element of nums except nums[i]. Do it without using division, in linear time.',
    spoken: 'Given an array, return an array where each position holds the product of every other element, without using division.',
    fn: { javascript: 'productExceptSelf', python: 'product_except_self' }, params: ['nums'],
    examples: [[[[1, 2, 3, 4]], [24, 12, 8, 6]], [[[-1, 1, 0, -3, 3]], [0, 0, 9, 0, 0]]],
    hidden: [[[[2, 3]], [3, 2]], [[[0, 0]], [0, 0]], [[[5, 1, 1]], [1, 5, 5]], [[[1, -1]], [-1, 1]], [[[2, 2, 2, 2]], [8, 8, 8, 8]]],
    complexity: { time: ['n'], space: ['1', 'n'] },
    concepts: [
      ['products of everything to the left', /\b(prefix|left (product|side|pass)|to the left|from the left|running product|forward pass)\b/i],
      ['products of everything to the right', /\b(suffix|right (product|side|pass)|to the right|from the right|backwards?|reverse|second pass)\b/i],
      ['why division is avoided', /\b(without division|no division|(don'?t|do not|can'?t|cannot) (use )?divi|divide by zero|zeros?)\b/i],
      EDGES,
    ],
    need: 3,
    hint: 'answer[i] is (product of everything left of i) times (product of everything right of i). Fill the left products in one pass, then multiply in the right products in a second pass from the end.',
  },
  {
    id: 'kth-largest', title: 'K-th largest number', level: 'medium', topic: 'Heaps',
    statement: 'Given an array nums and an integer k, return the k-th largest element in sorted order (not the k-th distinct one). k is always between 1 and the length of nums.',
    spoken: 'Given an array and a number k, return the k-th largest element.',
    fn: { javascript: 'kthLargest', python: 'kth_largest' }, params: ['nums', 'k'],
    examples: [[[[3, 2, 1, 5, 6, 4], 2], 5], [[[3, 2, 3, 1, 2, 4, 5, 5, 6], 4], 4]],
    hidden: [[[[1], 1], 1], [[[2, 1], 2], 1], [[[-1, -1], 2], -1], [[[7, 6, 5, 4, 3, 2, 1], 5], 3], [[[1, 2, 3, 4, 5, 6], 1], 6]],
    complexity: { time: ['nlogk', 'nlogn', 'n'], space: ['k', '1', 'n', 'logn'] },
    concepts: [
      ['a min-heap', /\b(heap|priority queue)\b/i],
      ['keeping only k elements', /\b(size (of )?k|k elements|keep k|top k|k largest|pop (the )?smallest)\b/i],
      ['the trade-off with sorting or quickselect', /\b(quick ?select|partition|sort(ing|ed)?|trade.?offs?)\b/i],
      EDGES,
    ],
    need: 2,
    hint: 'Sorting works in O(n log n). To do better, keep a min-heap of the k largest numbers seen so far; its smallest element is the answer.',
  },
  {
    id: 'rain-water', title: 'Water trapped between bars', level: 'hard', topic: 'Two pointers',
    statement: 'Given an array height of non-negative integers, where each value is the height of a bar of width 1, return how many units of rain water are trapped between the bars after it rains.',
    spoken: 'Given bar heights, return how much rain water is trapped between them.',
    fn: { javascript: 'trapWater', python: 'trap_water' }, params: ['height'],
    examples: [[[[0, 1, 0, 2, 1, 0, 1, 3, 2, 1, 2, 1]], 6], [[[4, 2, 0, 3, 2, 5]], 9]],
    hidden: [[[[]], 0], [[[1]], 0], [[[3, 0, 3]], 3], [[[5, 4, 1, 2]], 1], [[[2, 0, 2, 0, 2]], 4], [[[1, 2, 3, 4]], 0]],
    complexity: { time: ['n'], space: ['1', 'n'] },
    concepts: [
      ['the tallest bar to the left', /\b(max(imum)? (on the |to the |from the )?left|left max|tallest (bar )?(on|to) the left|highest (bar )?(on|to) the left|prefix max)\b/i],
      ['the tallest bar to the right', /\b(max(imum)? (on the |to the |from the )?right|right max|tallest (bar )?(on|to) the right|highest (bar )?(on|to) the right|suffix max)\b/i],
      ['water is the smaller of the two minus the bar', /\b(min(imum)? of|smaller (of|one)|lower (of|one)|shorter|minus (the )?(height|bar))\b/i],
      ['two pointers', /\b(two pointers?|left and right pointers?|both ends|move the (smaller|shorter|lower))\b/i],
    ],
    need: 3,
    hint: 'The water above a bar is min(tallest bar on its left, tallest bar on its right) minus its height. Two pointers moving inwards from both ends can track both maximums in one pass.',
  },
  {
    id: 'lis', title: 'Longest increasing subsequence', level: 'hard', topic: 'Dynamic programming',
    statement: 'Given an array nums, return the length of the longest strictly increasing subsequence. A subsequence keeps the order of the array but may skip elements.',
    spoken: 'Given an array, return the length of the longest strictly increasing subsequence.',
    fn: { javascript: 'longestIncreasing', python: 'longest_increasing' }, params: ['nums'],
    examples: [[[[10, 9, 2, 5, 3, 7, 101, 18]], 4], [[[0, 1, 0, 3, 2, 3]], 4]],
    hidden: [[[[7, 7, 7, 7]], 1], [[[]], 0], [[[1]], 1], [[[4, 10, 4, 3, 8, 9]], 3], [[[1, 3, 6, 7, 9, 4, 10, 5, 6]], 6]],
    complexity: { time: ['nlogn', 'n^2'], space: ['n'] },
    concepts: [
      ['dynamic programming over positions', /\b(dynamic programming|\bdp\b|sub ?problems?|memo(i[sz]ation)?|tails?|ending at)\b/i],
      ['building on earlier, smaller elements', /\b(each (index|element|position|number)|every (index|element|position)|previous (elements?|numbers?)|before it|earlier|smaller)\b/i],
      ['binary search for O(n log n)', /\b(binary search|bisect|lower bound|log n)\b/i],
      EDGES,
    ],
    need: 2,
    hint: 'dp[i] = 1 + the largest dp[j] for an earlier j with nums[j] < nums[i]. That is O(n²). For O(n log n), keep the smallest tail of an increasing run of each length and binary-search where each number goes.',
  },
];

export const problemById = (id) => PROBLEMS.find((p) => p.id === id);
export const testsOf = (p, all = false) => [...p.examples, ...(all ? p.hidden : [])].map(([args, expected]) => ({ args, expected }));

export function starterCode(p, language) {
  const name = p.fn[language];
  if (language === 'python') return `def ${name}(${p.params.join(', ')}):\n    # Write your solution here\n    pass\n`;
  return `function ${name}(${p.params.join(', ')}) {\n  // Write your solution here\n}\n`;
}

// Shown as a call, the way the candidate would write it.
export function callText(p, language, args) {
  const show = (v) => (language === 'python' ? pyValue(v) : JSON.stringify(v));
  return `${p.fn[language]}(${args.map(show).join(', ')})`;
}
export function pyValue(v) {
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (v === null) return 'None';
  if (Array.isArray(v)) return `[${v.map(pyValue).join(', ')}]`;
  if (typeof v === 'string') return `'${v.replace(/\\/g, '\\\\').replace(/'/g, '\\\'')}'`;
  return JSON.stringify(v);
}

// Problems for a round: unseen ones first, then the ones done longest ago. A two-problem round gets two topics.
export function pickProblems({ level = 'easy', count = 1, seen = [] } = {}) {
  const pool = PROBLEMS.filter((p) => p.level === level);
  const age = (p) => { const i = seen.lastIndexOf(p.id); return i < 0 ? -1 : i; };
  const ordered = pool.map((p) => ({ p, r: Math.random() })).sort((a, b) => age(a.p) - age(b.p) || a.r - b.r).map((x) => x.p);
  const out = [];
  for (const p of ordered) if (out.length < count && !out.some((q) => q.topic === p.topic)) out.push(p);
  for (const p of ordered) if (out.length < count && !out.includes(p)) out.push(p);
  return out;
}
