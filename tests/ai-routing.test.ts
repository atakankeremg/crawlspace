// Proves how Firebase AI Logic (the exact SDK build Vite ships to browsers)
// routes requests when the Chrome Prompt API (globalThis.LanguageModel) is absent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase/app';
// The browser ESM build: the Node build of @firebase/ai has no on-device adapter at all.
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode } from '../node_modules/@firebase/ai/dist/esm/index.esm.js';

async function capture(mode: InferenceMode): Promise<{ urls: string[]; error?: string }> {
  const urls: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    urls.push(String(input));
    return new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text: '{}' }] } }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;
  const app = initializeApp({ apiKey: 'test-key', projectId: 'qa3-project', appId: '1:1:web:1' }, `qa3-${mode}`);
  try {
    const ai = getAI(app, { backend: new GoogleAIBackend() });
    const model = getGenerativeModel(ai, { mode, inCloudParams: { model: 'gemini-test' } });
    await model.generateContent('note mentioning {{customer_name}}');
    return { urls };
  } catch (e) {
    return { urls, error: e instanceof Error ? e.message : String(e) };
  } finally {
    globalThis.fetch = realFetch;
    await deleteApp(app);
  }
}

test('the SDK sends ONLY_ON_DEVICE requests to the cloud when LanguageModel is missing, which is why engine.ts guards it', async () => {
  assert.equal('LanguageModel' in globalThis, false);
  const r = await capture(InferenceMode.ONLY_ON_DEVICE);
  // Documents current SDK behaviour: chromeAdapterFactory() returns undefined without
  // LanguageModel, and callCloudOrDevice() then goes straight to inCloudCall().
  assert.equal(r.error, undefined);
  assert.equal(r.urls.length, 1);
  assert.match(r.urls[0], /^https:\/\/firebasevertexai\.googleapis\.com\//);
});

test('PREFER_ON_DEVICE also goes to the cloud without LanguageModel (expected, but the ledger is the only signal)', async () => {
  const r = await capture(InferenceMode.PREFER_ON_DEVICE);
  assert.equal(r.urls.length, 1);
});
