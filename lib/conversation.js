'use strict';
// One line of a spoken practice conversation: builds the request, and tidies the reply before it is read out.
//
// A small model on a laptop reads slowly (about 45 tokens a second), but it keeps what it has already read as long as
// the start stays the same. So whatever changes from turn to turn goes at the end, and old lines are dropped in blocks,
// not one per turn, which would make it read everything again each time.
const { clip, wholeSentences } = require('./interview');

const SPOKEN = 'You are speaking out loud through text-to-speech. Reply in 1-3 short spoken sentences. No lists, no markdown, no emojis.';
// Small models follow what they read last, so they get a short reminder with every line.
const REMINDER = '(Stay in your role. Answer in one or two short sentences, then ask me one question.)';
const GOODBYE = '(Note from the app: time is almost up. Thank me and say a warm goodbye in one or two short sentences. Ask nothing else.)';
const MAX_LINES = 40;
const BLOCK = 30;

// ahead: lines still to come before the reply is needed, so that preparing a reply drops the same lines as asking for it.
function conversationRequest(body, { strong, ahead = 0 }) {
  const all = (Array.isArray(body.history) ? body.history : []).slice(-500);
  const drop = Math.max(0, Math.ceil((all.length + ahead - MAX_LINES) / BLOCK)) * BLOCK;
  const messages = all.slice(drop).map((t) => ({ role: t?.role === 'coach' ? 'assistant' : 'user', content: clip(t?.text, 2000) }));
  if (!messages.length) messages.push({ role: 'user', content: '(The user is ready. Open the conversation.)' });
  messages.forEach((m, i) => {
    if (m.role !== 'user') return;
    const note = body.wrapUp && i === messages.length - 1 ? GOODBYE : strong ? '' : REMINDER;
    if (note) m.content += `\n${note}`;
  });
  const instructions = String(body.instructions || '').slice(0, 12000);
  return { system: strong ? `${instructions}\n\n${SPOKEN}` : instructions || SPOKEN, messages };
}

const ACTIONS = /\*\s*(?:smil|laugh|nod|sigh|paus|chuckl|grin|lean|look|shrug|wav|think|frown|giggl)\w*[^*\n]{0,60}\*/gi;
const SPEAKER = /^(?:coach|assistant|ai|clearspeak|interviewer|stranger|friendly stranger|sam|alex|jordan|taylor|colleague|manager|customer|friend)\s*:\s*/i;

// What a speech voice shouldn't read out: stage directions, emojis, formatting, a speaker's name, half a sentence.
function cleanReply(text) {
  const s = String(text || '').replace(ACTIONS, ' ').replace(/\([^)\n]{1,160}\)/g, ' ').replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u200D\uFE0F\u20E3]+/gu, ' ')
    .replace(/[*_`#]+/g, '').replace(/\s+/g, ' ').replace(/\s+([.,!?])/g, '$1').trim()
    .replace(/^["“]+|["”]+$/g, '').replace(SPEAKER, '').replace(/^["“]+|["”]+$/g, '').trim();
  const sentences = wholeSentences(s).match(/[^.!?]+(?:[.!?]+["”’']?|$)/g);
  return sentences ? sentences.slice(0, 4).join('').trim() : '';
}

module.exports = { conversationRequest, cleanReply };
