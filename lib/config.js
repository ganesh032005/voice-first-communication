'use strict';
// All configuration in one place. Values come from the environment, then from .env.

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
loadDotEnv(path.join(ROOT, '.env'));
const env = process.env;

function loadDotEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

function int(value, fallback, min, max) {
  const n = Number(value);
  if (value === undefined || value === '' || !Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}
const url = (value, fallback) => (value || fallback).replace(/\/+$/, '');
const list = (value) => String(value || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

const FEEDBACK_MODEL = env.FEEDBACK_MODEL || 'gpt-6.1-terra';

// An online AI can be chosen in .env before its key is there. Until then the app works as if nothing was chosen.
const KEYS = { gemini: env.GEMINI_API_KEY || env.GOOGLE_API_KEY, groq: env.GROQ_API_KEY, openai: env.OPENAI_API_KEY };
const wantedAI = (env.AI_PROVIDER || 'auto').toLowerCase();

module.exports = {
  PUBLIC: path.join(ROOT, 'public'),
  PORT: int(env.PORT, 3000, 0, 65535),
  HOST: env.HOST || '127.0.0.1',
  ALLOWED_HOSTS: list(env.ALLOWED_HOSTS),
  TRUST_PROXY: env.TRUST_PROXY === '1' || env.TRUST_PROXY === 'true',
  RATE_LIMIT: int(env.RATE_LIMIT_PER_MINUTE, 60, 1, 10_000),

  // auto = the local model if there is one, otherwise the built-in rules. Cloud providers are never picked automatically.
  AI_PROVIDER: wantedAI in KEYS && !KEYS[wantedAI] ? 'auto' : wantedAI,
  // Another online AI that takes over when the chosen online one reaches its usage limit. Never used for a local AI,
  // because answers that were meant to stay on this computer must not leave it.
  AI_BACKUP: (env.AI_BACKUP || '').toLowerCase(),
  ollama: { base: url(env.OLLAMA_BASE_URL, 'http://127.0.0.1:11434'), model: env.OLLAMA_MODEL || '' },
  gemini: {
    key: env.GEMINI_API_KEY || env.GOOGLE_API_KEY || '',
    base: url(env.GEMINI_BASE_URL, 'https://generativelanguage.googleapis.com/v1beta/openai'),
    model: env.GEMINI_MODEL || 'gemini-flash-lite-latest',
  },
  groq: {
    key: env.GROQ_API_KEY || '',
    base: url(env.GROQ_BASE_URL, 'https://api.groq.com/openai/v1'),
    model: env.GROQ_MODEL || 'openai/gpt-oss-120b',
  },
  openai: {
    key: env.OPENAI_API_KEY || '',
    base: url(env.OPENAI_BASE_URL, 'https://api.openai.com/v1'),
    realtimeModel: env.REALTIME_MODEL || 'gpt-realtime-2.1',
    transcribeModel: env.TRANSCRIBE_MODEL || 'gpt-live-transcribe',
    feedbackModel: FEEDBACK_MODEL,
    replyModel: env.REPLY_MODEL || FEEDBACK_MODEL,
  },
};
