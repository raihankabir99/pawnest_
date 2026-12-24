import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (relativePath) => fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf8');

const chat = read('src/components/bot/ChatBot.tsx');
const avatar3d = read('src/components/bot/AseelBird3D.tsx');
const frame = read('src/components/bot/aseelBirdFrame.tsx');
const loader = read('src/lib/birdbotModel.ts');
const assistant = read('src/components/bot/BirdBotAssistant.tsx');
const css = read('src/index.css');

const MODEL_FILE = path.join(ROOT_DIR, 'public/models/birdbot-folded-glide-realistic.glb');

function glbAnimationNames(file) {
  const buffer = fs.readFileSync(file);
  assert.equal(buffer.readUInt32LE(0), 0x46546c67, 'not a GLB file');
  const jsonLength = buffer.readUInt32LE(12);
  const gltf = JSON.parse(buffer.subarray(20, 20 + jsonLength).toString('utf8'));
  return (gltf.animations ?? []).map((animation) => animation.name);
}

test('the approved realistic GLB is the single model for launcher and chat avatar', () => {
  assert.ok(fs.existsSync(MODEL_FILE), 'approved model must stay in public/models');
  assert.match(loader, /BIRDBOT_MODEL_PATH = '\/models\/birdbot-folded-glide-realistic\.glb'/);
  assert.match(assistant, /loadBirdbotGltf/);
  assert.doesNotMatch(assistant, /new GLTFLoader\(\)\.loadAsync\(/, 'launcher must not bypass the shared loader');
  assert.match(avatar3d, /loadBirdbotGltf/);
  // The original 17 clips remain available in the approved model.
  const clips = glbAnimationNames(MODEL_FILE);
  for (const name of ['Idle', 'Flap', 'Dance', 'Walk', 'Talk', 'LookAround', 'Blink', 'Fly', 'Peck', 'Wave', 'Everything', 'Happy', 'Surprised', 'Hop', 'TailWag', 'Listening', 'Thinking']) {
    assert.ok(clips.includes(name), `approved model is missing clip ${name}`);
  }
  assert.ok(clips.includes('Idle'), 'avatar idle clip must exist');
  assert.equal(clips.length, 25);
});

test('chat header uses the 48px circular container, 3D avatar and keeps the online indicator', () => {
  assert.match(chat, /import \{ AseelBirdProvider \} from '\.\/aseelBirdFrame'/);
  assert.match(chat, /relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-gold\/40 bg-emerald\/80/);
  assert.match(chat, /<AseelHeaderBird className="h-10 w-10" \/>/);
  assert.match(chat, /<Suspense fallback=\{<BirdAvatar className="h-10 w-10" idPrefix="chat-header-bird" \/>\}>/);
  assert.match(chat, /bg-\[#7FD1A8\]/, 'online indicator must stay');
  assert.match(avatar3d, /role="img"[\s\S]*?aria-label=\{label\}/);
  assert.match(avatar3d, /label = 'Aseel, PawNest assistant'/);
  assert.doesNotMatch(chat, /BirdAvatar className="h-9 w-9" idPrefix="chat-header-bird"/, 'header must no longer use the static SVG only');
});

test('assistant messages use the shared cached 3D still, not a renderer per message', () => {
  assert.match(chat, /<AseelMessageBird className="h-6 w-6" idPrefix=\{`chat-message-bird-\$\{message\.id\}`\} \/>/);
  assert.match(chat, /fallback=\{<BirdAvatar className="h-6 w-6" idPrefix=\{`chat-message-bird-\$\{message\.id\}`\} decorative \/>\}/);
  assert.match(frame, /let cachedFrameUrl: string \| null = null/);
  assert.match(frame, /if \(frameUrl\) cachedFrameUrl = frameUrl/, 'still is cached for later opens');
  assert.match(avatar3d, /const \{ frameUrl \} = useAseelBirdFrame\(\)/);
  assert.match(avatar3d, /<img[\s\S]*?src=\{frameUrl\}[\s\S]*?alt=""[\s\S]*?aria-hidden="true"/);
  assert.doesNotMatch(avatar3d, /messages\.map\([\s\S]*new WebGLRenderer/, 'no per-message renderer');
  assert.equal((avatar3d.match(/new THREE\.WebGLRenderer\(/g) ?? []).length, 1, 'one small WebGL renderer');
});

test('typing indicator reuses the bird identity and keeps its accessible text', () => {
  assert.match(chat, /<AseelMessageBird className="h-6 w-6" idPrefix="chat-typing-bird" thinking \/>/);
  assert.match(chat, /className="bot-typing flex items-center gap-1/);
  assert.match(chat, /<span className="sr-only">\{settings\.name\} is typing<\/span>/);
  assert.match(avatar3d, /thinking \? 'aseel-bird-thinking' : ''/);
  assert.match(css, /\.aseel-bird-thinking \{\s*animation: aseel-bird-think 1\.6s ease-in-out infinite;/);
});

test('Three.js and the GLB stay lazy and the download is cached and shared', () => {
  assert.match(loader, /import\('three'\)/);
  assert.match(loader, /import\('three\/examples\/jsm\/loaders\/GLTFLoader\.js'\)/);
  assert.match(loader, /if \(!bufferPromise\)/);
  assert.match(loader, /new GLTFLoader\(\)\.parseAsync\(buffer\.slice\(0\), ''\)/);
  assert.doesNotMatch(loader, /^import (?!type ).*from 'three';/m, 'loader must not import three statically');
  assert.doesNotMatch(avatar3d, /^import (?!type ).*from 'three';/m, 'avatar must only use type imports from three');
  assert.match(avatar3d, /import type \{ AnimationAction, AnimationMixer, Group, WebGLRenderer \} from 'three'/);
  assert.doesNotMatch(chat, /import [^;]*from '\.\/AseelBird3D'/, 'ChatBot must not import the avatar module statically');
  assert.match(chat, /const AseelHeaderBird = lazy\(\(\) =>\s*import\('\.\/AseelBird3D'\)/);
  assert.match(chat, /const AseelMessageBird = lazy\(\(\) =>\s*import\('\.\/AseelBird3D'\)/);
  // A failed request clears the cache so a later attempt can retry.
  assert.match(loader, /bufferPromise = null;\s*throw error;/);
});

test('WebGL or model failure keeps the existing SVG avatar and hides the canvas', () => {
  assert.match(avatar3d, /\} catch \{\s*if \(!disposed\) \{\s*setLive\(false\);/);
  assert.match(avatar3d, /\$\{\s*live \? 'opacity-0' : 'opacity-100'\s*\}/, 'SVG stays visible until live');
  assert.match(avatar3d, /\$\{\s*live \? 'opacity-100' : 'opacity-0'\s*\}/, 'canvas stays hidden until a real frame');
  assert.match(avatar3d, /return <BirdAvatar className=\{className\} idPrefix=\{idPrefix\} decorative \/>;/, 'message avatars fall back to SVG');
});

test('avatar lifecycle follows chat open and close and cleans up its renderer', () => {
  assert.match(chat, /\{open && \(\s*<AseelBirdProvider>/);
  assert.match(avatar3d, /window\.cancelAnimationFrame\(raf\)/);
  assert.match(avatar3d, /mixer\.stopAllAction\(\)/);
  assert.match(avatar3d, /disposeBirdbotScene\(model\)/);
  assert.match(avatar3d, /renderer\.dispose\(\)/);
  assert.match(avatar3d, /renderer\.forceContextLoss\(\)/);
  assert.match(loader, /mesh\.geometry\?\.dispose\?\.\(\)/);
  assert.match(loader, /texture\.dispose\(\)/);
  assert.match(avatar3d, /removeVisibility\?\.\(\)/);
});

test('only one avatar render loop runs and it pauses for hidden tabs and reduced motion', () => {
  const rafCalls = avatar3d.match(/requestAnimationFrame\(/g) ?? [];
  assert.equal(rafCalls.length, 4, 'expected first frame plus guarded resume paths only');
  assert.match(avatar3d, /if \(disposed \|\| reduced \|\| document\.hidden \|\| !renderer \|\| !mixer\) \{\s*stop\(\);\s*return;/);
  assert.match(avatar3d, /document\.addEventListener\('visibilitychange', onVisibility\)/);
  assert.match(avatar3d, /matchMedia\('\(prefers-reduced-motion: reduce\)'\)/);
  assert.match(avatar3d, /motionQuery\.addEventListener\('change', onMotionChange\)/);
  assert.match(avatar3d, /if \(!reduced && !document\.hidden\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\.aseel-bird-thinking,/);
  assert.match(avatar3d, /1000 \/ 24/, 'small avatar loop is capped at 24 fps');
});

test('floating BirdBot pauses rendering while chat is open and resumes on close', () => {
  assert.match(assistant, /const onAsk = \(\): void => \{\s*chatOpenRef\.current = true;\s*setChatOpen\(true\);\s*\/\/ Park the floating renderer[\s\S]*?window\.cancelAnimationFrame\(animationFrameRef\.current\);\s*animationFrameRef\.current = null;/);
  assert.match(assistant, /if \(disposed \|\| document\.hidden \|\| chatOpenRef\.current \|\| !renderer \|\| !mixer \|\| reducedMotionRef\.current\) \{\s*animationFrameRef\.current = null;\s*return;/);
  assert.match(assistant, /const onClosed = \(\): void => \{[\s\S]*?playClipRef\.current\(chooseChatCloseReaction\(Math\.random\(\)\)\);[\s\S]*?window\.requestAnimationFrame\(renderFrameRef\.current\)/);
  assert.match(assistant, /if \(!reducedMotionRef\.current && !chatOpenRef\.current\) \{\s*animationFrameRef\.current = window\.requestAnimationFrame\(renderFrame\);/);
  assert.match(assistant, /else if \(animationFrameRef\.current === null && !chatOpenRef\.current\)/);
  assert.match(assistant, /className=\{`birdbot-launcher\$\{revealed \? ' is-revealed' : ''\}\$\{chatOpen \? ' is-chat-open' : ''\}`\}/);
  assert.match(assistant, /aria-hidden=\{chatOpen \|\| !revealed \? true : undefined\}/);
});

test('existing Aseel chat interactions and copy stay intact for English and Arabic', () => {
  for (const marker of [
    'answerWithAseel',
    'requestAseelReply',
    'startNewChat',
    'toggleSound',
    'What payment methods do you accept?',
    'Which bird suits me?',
    'Send this chat on WhatsApp',
    'Save this as an inquiry',
    'Start a new chat',
    'محادثة جديدة',
    'إغلاق المحادثة',
  ]) {
    assert.ok(chat.includes(marker), `ChatBot lost existing behaviour: ${marker}`);
  }
  assert.match(chat, /id="aseel-panel"/);
  assert.match(chat, /aria-labelledby="aseel-panel-title"/);
  assert.match(chat, /const close = \(\): void => \{\s*setOpen\(false\);\s*announceConciergeClosed\(\);/);
  // Existing layout and RTL-friendly logical classes are unchanged.
  assert.match(chat, /fixed bottom-\[92px\] end-3 z-\[60\] flex h-\[min\(70vh,560px\)\] w-\[min\(94vw,382px\)\]/);
  assert.match(chat, /event\.key === 'Escape'/);
  assert.doesNotMatch(avatar3d, /left-|right-/, 'avatar must not hard-code physical left/right');
});
