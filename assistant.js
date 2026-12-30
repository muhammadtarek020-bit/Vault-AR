// Catalan Vault AR – talk to Claude from the headset.
// The question (from speech recognition) goes to the Claude API together with the app's live state;
// the answer streams back sentence by sentence so the headset can start speaking early.
// Claude can also operate the app (app_action, tile_info), look up the weather (get_weather) and search the web.
// The API key is stored only on this device (localStorage), never in the website files.
import Anthropic from 'https://esm.sh/@anthropic-ai/sdk@1.20.0';

// Which Claude answers. Sonnet 5.5 with thinking off is the default: it starts talking about 2–3× sooner than Opus.
export const MODELS = {
  sonnet: { label: 'Sonnet 5.5 – fast (default)', model: 'claude-sonnet-5-5', thinking: { type: 'between_tools' }, fallbacks: true },
  haiku: { label: 'Haiku 5.5 – fastest, simpler answers', model: 'claude-haiku-5-5', thinking: { type: 'disabled' }, fallbacks: false },
  opus: { label: 'Opus 5.5 – deepest, slowest', model: 'claude-opus-5-5', fast: true, fallbacks: true },
};
const MODEL_KEY = 'vaultAR.claudeModel';
export const getModel = () => MODELS[localStorage.getItem(MODEL_KEY)] ? localStorage.getItem(MODEL_KEY) : 'sonnet';
const KEY = 'vaultAR.claudeKey';
const MAX_MESSAGES = 40;             // start a fresh conversation after this many messages…
const IDLE_RESET_MS = 20 * 60e3;     // …or after 20 minutes of silence

let fast = true;                     // fast output mode (about 2.5× quicker speech start); switched off if the account can't use it
export const ACTIONS = ['check_tile', 'align', 'next_row', 'previous_row', 'go_to_row', 'lock', 'unlock',
  'show_all_rows', 'hide_rows', 'labels_on', 'labels_off', 'cancel', 'repeat_last_result', 'start_recording', 'stop_recording', 'show_people', 'hide_people', 'tile_holder_on', 'tile_holder_off', 'tile_holder_setup', 'formwork_on', 'formwork_off', 'formwork_step'];

export const TOOLS = [
  {
    name: 'app_action',
    description: 'Operate the AR guideline app on the headset. check_tile starts a tile check (the user then touches the lower and the upper top corner on one side of the laid tile, saying "check" at each). When the phone camera is watching, it answers at once and no touch is needed. ' +
      'align starts the 4-mark placement (A, B, C, D). The tiles are laid arch by arch, so next_row, previous_row and go_to_row change the arch: go_to_row needs "row" = the column number, in the order 8, 1, 7, 2, 6, 3, 5, 4 (from both sides to the middle). repeat_last_result reads out the last tile check. ' +
      'start_recording and stop_recording save the movement of the head and both hands while building, for the robot arm (not sound, not video). ' +
      'show_people and hide_people: three life-size figures beside the vault that show its size (an adult of 1.75 m, a child who reaches the top, a builder with a tile); they react when you come close and touch them. ' +
      'tile_holder_on and tile_holder_off: the corner piece (also called tile holder), a small printed part under the right controller. The user places the tile by hand and rests the corner piece on its top right corner (seen from outside), so the tile is measured all the time: its place is blue, then red when the tile is wrong and green when it is right, and it saves by itself (no check needed). tile_holder_setup is done once, and again if the controller moves in the corner piece: a 28 x 14 cm tile stands upright on its long side, and the piece rests on its two top corners in front, then behind, with a trigger pull each time (no pencil). ' +
      'formwork_on and formwork_off show or hide the cardboard formwork as build steps before the tiles; formwork_step jumps to a step, with "row" as the step number: 1 base, 2 cardboard arches, 3 tiles, 4 the last step. While the formwork is on, next_row and previous_row go one step on or back, and check_tile checks one point of the current formwork piece. ' +
      'Only use this when the user asks for the action or clearly wants it.',
    eager_input_streaming: true,
    strict: true,
    input_schema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ACTIONS },
        row: { type: 'integer', description: 'Column number of the arch for go_to_row, step number for formwork_step, otherwise 0.' },
      },
      required: ['action', 'row'],
      additionalProperties: false,
    },
  },
  {
    name: 'tile_info',
    description: 'Design data for one tile (name like C04-R03): position of its centre, angle with the horizontal, neighbours, and its latest check result if any.',
    eager_input_streaming: true,
    strict: true,
    input_schema: {
      type: 'object',
      properties: { tile: { type: 'string', description: 'Tile name, e.g. C04-R03' } },
      required: ['tile'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_weather',
    description: 'Current weather and the forecast for today and the next two days. Default place is the build site in Barcelona (UPC). Use for any weather question.',
    eager_input_streaming: true,
    strict: true,
    input_schema: {
      type: 'object',
      properties: { place: { type: 'string', description: 'City or place name, or empty string for the build site in Barcelona.' } },
      required: ['place'],
      additionalProperties: false,
    },
  },
  {
    name: 'media',
    description: 'Play music or a video from YouTube on the headset (it keeps playing in AR), or control what is playing. To play something, first find it with web_search (e.g. "<song> <artist> youtube") and pass the 11-character YouTube video id from the youtube.com/watch?v= link. If it reports the video cannot play here, try another id for the same song.',
    eager_input_streaming: true,
    strict: true,
    input_schema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['play', 'pause', 'resume', 'stop', 'set_volume'] },
        video_id: { type: 'string', description: 'YouTube video id for play, otherwise empty string.' },
        title: { type: 'string', description: 'Song or video name for play, otherwise empty string.' },
        volume: { type: 'integer', description: 'Volume 0–100 for set_volume, otherwise 0.' },
      },
      required: ['action', 'video_id', 'title', 'volume'],
      additionalProperties: false,
    },
  },
  {
    name: 'spotify',
    description: 'Play music on the user\'s own Spotify account (Premium). Use this instead of media whenever the user mentions Spotify, or after they have asked for Spotify earlier in the conversation. play searches Spotify itself – no web_search needed: pass the song and artist as query (e.g. "Heaven and Back Chase Atlantic"). Also pause, resume, next, previous and set_volume for Spotify.',
    eager_input_streaming: true,
    strict: true,
    input_schema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['play', 'pause', 'resume', 'next', 'previous', 'set_volume'] },
        query: { type: 'string', description: 'Song and artist for play, otherwise empty string.' },
        volume: { type: 'integer', description: 'Volume 0–100 for set_volume, otherwise 0.' },
      },
      required: ['action', 'query', 'volume'],
      additionalProperties: false,
    },
  },
  {
    name: 'open_website',
    description: 'Open a web page: a site, a search (https://www.google.com/search?q=… , https://www.youtube.com/results?search_query=…), a map, a prepared message (https://wa.me/?text=… or mailto:) the user then sends. where "laptop" opens it on the laptop screen and the user stays in AR: use this unless they ask for the headset. where "headset" opens a tab and leaves AR. Not for music.',
    eager_input_streaming: true,
    strict: true,
    input_schema: {
      type: 'object',
      properties: { url: { type: 'string', description: 'Full https:// address (or mailto:).' }, where: { type: 'string', enum: ['laptop', 'headset'] } },
      required: ['url', 'where'],
      additionalProperties: false,
    },
  },
  {
    name: 'show_text',
    description: 'Write something for the user: a message, an e-mail, a list, notes, a translation. It appears on the laptop with a Copy button and in the headset. Use it whenever they ask you to write, draft or note something; then say in a few words that it is on the laptop, do not read it all out.',
    eager_input_streaming: true,
    strict: true,
    input_schema: {
      type: 'object',
      properties: { title: { type: 'string', description: 'A few words' }, text: { type: 'string', description: 'The full text' } },
      required: ['title', 'text'],
      additionalProperties: false,
    },
  },
  // live information from the internet (news, facts, prices, opening hours…); runs on Anthropic's side
  { type: 'web_search_20250305', name: 'web_search', max_uses: 2 },
];

export const getKey = () => localStorage.getItem(KEY) || '';
export const setKey = k => { k = (k || '').trim(); if (k) localStorage.setItem(KEY, k); else localStorage.removeItem(KEY); };

function validate(name, input) {
  if (!input || typeof input !== 'object') return 'input is not an object';
  if (name === 'app_action') {
    if (!ACTIONS.includes(input.action)) return 'unknown action';
    if (input.action === 'go_to_row' && !(Number.isInteger(input.row) && input.row > 0)) return 'go_to_row needs a row number';
    return null;
  }
  if (name === 'tile_info') return typeof input.tile === 'string' && input.tile ? null : 'tile must be a name like C04-R03';
  if (name === 'get_weather') return typeof input.place === 'string' ? null : 'place must be a string';
  if (name === 'media') return ['play', 'pause', 'resume', 'stop', 'set_volume'].includes(input.action) ? null : 'unknown media action';
  if (name === 'spotify') return ['play', 'pause', 'resume', 'next', 'previous', 'set_volume'].includes(input.action) ? null : 'unknown spotify action';
  if (name === 'show_text') return typeof input.text === 'string' && input.text ? null : 'text is empty';
  if (name === 'open_website') return /^(https?:\/\/|mailto:)/i.test(input.url || '') ? null : 'url must start with https://';
  return 'unknown tool';
}

// splits streamed text into sentences for speaking
// (the very first piece may end at a comma, so the voice can start as early as possible)
function sentenceSplitter(onSentence) {
  let buf = '', first = true;
  return {
    push(delta) {
      buf += delta;
      let m;
      if (first && (m = /^([\s\S]*?[,;:])(\s+)/.exec(buf)) && m[1].trim().length >= 18 &&!/[.!?]/.test(m[1])) { onSentence(m[1].trim()); buf = buf.slice(m[0].length); first = false; }
      while ((m = /^([\s\S]*?[.!?])(\s+)/.exec(buf)) && m[1].trim().length >= 12) { onSentence(m[1].trim()); buf = buf.slice(m[0].length); first = false; }
    },
    flush() { if (buf.trim()) onSentence(buf.trim()); buf = ''; },
  };
}

export function createAssistant({ system, getState, runTool, onSentence, onStatus, onWorking }) {
  let messages = [], lastAt = 0, current = null, client = null, clientKey = '', lastModel = '';
  const status = s => onStatus?.(s);

  function getClient() {
    const key = getKey();
    if (!key) return null;
    if (!client || key !== clientKey) {
      // the key belongs to the user and stays in this browser; requests go straight to the Claude API
      client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 60e3 });
      clientKey = key;
    }
    return client;
  }

  async function ask(question) {
    const c = getClient();
    if (!c) { onSentence('I need a Claude API key first. Enter it on the laptop app and press Send to headset.'); return ''; }
    if (Date.now() - lastAt > IDLE_RESET_MS || messages.length > MAX_MESSAGES) messages = [];
    lastAt = Date.now();
    messages.push({ role: 'user', content: `<app_state>\n${getState()}\n</app_state>\n\nSpoken question (from speech recognition, may contain misheard words): "${question}"` });
    const M = MODELS[getModel()];
    if (M.model !== lastModel) { if (lastModel) messages = messages.slice(-1); lastModel = M.model; }   // another model: fresh conversation
    const myRun = current = { aborted: false, stream: null };
    let answer = '', retries = 0;
    status('thinking…');
    try {
      for (let turn = 0; turn < 6; turn++) {
        const split = sentenceSplitter(s => { if (!myRun.aborted) onSentence(s); });
        const stream = c.beta.messages.stream({
          model: M.model,
          ...(M.thinking ? { thinking: M.thinking } : {}),
          max_tokens: 2048,
          system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
          tools: TOOLS,
          messages,
          output_config: { effort: 'low' },          // spoken conversation: answer straight away
          cache_control: { type: 'ephemeral' },      // cache the conversation so far: follow-ups start faster
          ...(fast && M.fast ? { speed: 'fast' } : {}),
          ...(M.fallbacks ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {}),
        });
        myRun.stream = stream;
        stream.on('text', d => { answer += d; split.push(d); });
        // a lookup (web search, weather) takes a few seconds: let the user know straight away, once per question
        stream.on('streamEvent', ev => {
          if (ev.type === 'content_block_start' && (ev.content_block.type === 'server_tool_use' || ev.content_block.name === 'get_weather') && !myRun.told) { myRun.told = true; onWorking?.(); }
        });
        let message;
        try {
          message = await stream.finalMessage();
        } catch (err) {
          if (myRun.aborted) return answer;
          // fast mode not available for this key (or its own limit reached): carry on at normal speed
          if (fast && M.fast && err instanceof Anthropic.APIError && (err.status === 429 || (err.status === 400 && /speed|fast/i.test(err.message)))) { fast = false; turn--; continue; }
          if (err instanceof Anthropic.APIError || retries++ >= 1) throw err;
          continue;                                     // unparseable tool input or dropped connection: re-issue once
        }
        split.flush();
        if (myRun.aborted) return answer;
        if (message.stop_reason === 'refusal') { onSentence("Sorry, I can't help with that one."); messages.pop(); return answer; }
        messages.push({ role: 'assistant', content: message.content });
        if (message.stop_reason === 'pause_turn') continue;
        const uses = message.content.filter(b => b.type === 'tool_use');
        if (message.stop_reason !== 'tool_use' || !uses.length) break;
        const results = [];
        for (const u of uses) {
          const bad = validate(u.name, u.input);
          let content, is_error = false;
          if (bad) { content = JSON.stringify({ INVALID_INPUT: bad }); is_error = true; }
          else { try { content = String(await runTool(u.name, u.input)); } catch (e) { content = 'Error: ' + (e.message || e); is_error = true; } }
          results.push({ type: 'tool_result', tool_use_id: u.id, content, is_error });
        }
        messages.push({ role: 'user', content: results });
        status('thinking…');
      }
      status('');
      if (!answer.trim() && !myRun.aborted) onSentence('Done.');
      return answer;
    } catch (err) {
      status('');
      // a failed question leaves no half turn behind: drop everything from this question on
      const qi = messages.findLastIndex(m => m.role === 'user' && typeof m.content === 'string');
      if (qi >= 0) messages.length = qi;
      if (err instanceof Anthropic.AuthenticationError) onSentence('The Claude API key is not working. Check it on the laptop app.');
      else if (err instanceof Anthropic.PermissionDeniedError) onSentence('The Claude API key is not allowed to use this model.');
      else if (err instanceof Anthropic.RateLimitError) onSentence('Claude is busy or the credit limit is reached. Try again in a moment.');
      else if (err instanceof Anthropic.APIConnectionError) onSentence("I can't reach Claude. Check the headset's Wi-Fi.");
      else if (err instanceof Anthropic.APIError) onSentence('Claude returned an error. Try again.');
      else onSentence('Something went wrong talking to Claude.');
      console.warn('Claude error', err);
      return answer;
    } finally {
      if (current === myRun) current = null;
    }
  }
  function abort() { if (current) { current.aborted = true; try { current.stream?.abort(); } catch (e) { } } }
  return { ask, abort, reset: () => { messages = []; }, get busy() { return !!current; }, get hasKey() { return !!getKey(); }, get fast() { return fast; }, get model() { return getModel(); },
    setModel(k) { if (MODELS[k]) localStorage.setItem(MODEL_KEY, k); } };
}
