// The microphone check, used in the first-run setup and before each interview. It checks the whole chain: the microphone,
// and whether this browser turns speech into words. It also offers recognition on the computer itself, where the browser
// can do that: always in the first-run setup, and otherwise when no words come back.
import { speechLangOf } from '../scenarios.js';
import { hearingTest, hearingMessage, localSpeech, downloadLocalSpeech } from '../voice-browser.js';

export const micCheckHTML = `
  <div class="row"><button type="button" class="btn" data-mic>Test microphone</button>
    <div class="mic-meter" style="flex:1;min-width:140px" aria-hidden="true"><i data-meter></i></div></div>
  <p class="small muted" data-mic-msg aria-live="polite" style="margin:8px 0 0"></p>
  <div data-local-offer hidden style="margin-top:14px">
    <p class="small" style="margin:0 0 8px"><b>Recommended:</b> turn speech into words on this computer. It's one free download (about 250 MB). After that it works offline, and your voice stays private.</p>
    <button type="button" class="btn" data-local>Set it up</button></div>`;

// save() stores the profile, also when the download ends after the user has moved on. Returns a function that stops the check.
export function bindMicCheck(root, profile, save, { offerFirst = false } = {}) {
  const $ = (s) => root.querySelector(s);
  const button = $('[data-mic]'), msg = $('[data-mic-msg]'), bar = $('[data-meter]'), offer = $('[data-local-offer]');
  let check = null, stopped = false;
  const busy = (on) => { button.disabled = on; if (on) offer.hidden = true; };

  const switchable = async () => !profile.localSpeech && await localSpeech(speechLangOf(profile)) !== 'unavailable';
  if (offerFirst) switchable().then((yes) => { if (!stopped && !button.disabled) offer.hidden = !yes; });

  async function run() {
    busy(true);
    msg.textContent = 'Say a few words, such as "I\'m ready for my interview".';
    check = new AbortController();
    const { signal } = check, lang = speechLangOf(profile);
    const heard = await hearingTest({
      lang, local: profile.localSpeech, signal,
      onLevel(l) { bar.style.width = `${Math.round(l * 100)}%`; }, onWords(t) { msg.textContent = `“${t}”`; },
    });
    const canSwitch = await switchable();
    if (signal.aborted || stopped) return;
    busy(false);
    msg.textContent = hearingMessage(heard, { local: profile.localSpeech, canSwitch });
    offer.hidden = heard.result !== 'missing' && (!canSwitch || (heard.result !== 'sound' && !offerFirst));
    bar.style.width = '0';
  }
  button.addEventListener('click', run);

  $('[data-local]').addEventListener('click', async () => {
    busy(true);
    msg.textContent = 'Downloading speech recognition. This can take a few minutes. You can go on, and it will be used once it\'s ready.';
    const ready = await downloadLocalSpeech(speechLangOf(profile));
    if (ready) { profile.localSpeech = true; await save(); }
    if (stopped) return;
    busy(false);
    if (ready) run();
    else { msg.textContent = 'The download didn\'t work. Check your internet connection and try again. You can also type your answers.'; offer.hidden = false; }
  });

  return () => { stopped = true; check?.abort(); };
}
