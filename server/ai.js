import { GoogleGenAI, Type } from '@google/genai';
import { grants, requireRule } from './engine.js';

export const model = 'gemini-3.5-flash-lite';
export const aiEnabled = process.env.LAB_GEMINI_FREE_VERIFIED === '1' && Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY);
const tasks = {
  explain: 'セッションの問題と制約を、取得したObjectを使い日本語で説明する。',
  recommend: 'セッションと候補を取得し、有効な候補1件について臨床レビューを提案して理由を日本語で説明する。',
};
const declarations = [
  { name: 'read_session', description: '入力で指定された合成 TheatreSession Object の制約を読む' },
  { name: 'run_scheduling_function', description: '指定セッションに対して予約適合性と順位を計算する関数を実行する' },
  { name: 'propose_clinical_review', description: '候補の臨床レビューを提案する。予約・承認の実行権限はない',
    parameters: { type: Type.OBJECT, properties: { pathway: { type: Type.STRING } }, required: ['pathway'] } },
];

export async function assist(lab, role, { revision, id, task }, generate) {
  const session = lab.detail('session', id);
  const allowed = grants.ai.includes(role);
  const active = Boolean(generate || aiEnabled);
  if (!allowed || !active || !Object.hasOwn(tasks, task) || !session || revision !== lab.revision) {
    return lab.transact('ai', role, () => {
      requireRule(active, 'Geminiの無料枠が確認されていません', 503);
      requireRule(Object.hasOwn(tasks, task) && session, 'セッションと質問を指定してください', 400);
      requireRule(revision === lab.revision, '最新状態からやり直してください');
    });
  }
  const client = generate ? null : new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY, httpOptions: { timeout: 15000, retryOptions: { attempts: 1 } },
  });
  const query = generate ?? (input => client.models.generateContent(input));
  const executed = [];
  let proposal;
  let text = '';
  let failure = false;
  const contents = [{ role: 'user', parts: [{ text: tasks[task] + ' 対象: ' + session.id + '。初めにツールでデータを確認してください。' }] }];
  try {
    for (let round = 0; round < 4; round++) {
      const response = await query({ model, contents, config: { maxOutputTokens: 850,
        tools: [{ functionDeclarations: task === 'recommend' ? declarations : declarations.slice(0, 2) }],
        systemInstruction: 'Ontology Lab の合成データのみを扱うアシスタントです。業務判断を代行せず、確認できた制約、候補ID、理由を説明します。' } });
      const calls = response.functionCalls ?? [];
      if (!calls.length) {
        text = response.text?.slice(0, 4500) ?? '';
        break;
      }
      contents.push(response.candidates[0].content);
      const parts = [];
      for (const call of calls.slice(0, 8)) {
        let result = { error: '利用できないツールまたは候補' };
        if (call.name === 'read_session') {
          const { id, date, specialty, minutes, planned, beds, equipment, issues } = session;
          result = { id, date, specialty, minutes, planned, beds, equipment, issues };
        } else if (call.name === 'run_scheduling_function') {
          result = { candidates: session.suggested.map(({ id, priority, weeks, minutes, overnight, equipment }) =>
            ({ id, priority, weeks, minutes, overnight, equipment })) };
        } else if (task === 'recommend' && call.name === 'propose_clinical_review' &&
          session.suggested.some(row => row.id === call.args?.pathway)) {
          proposal = { kind: 'review', id: call.args.pathway, session: session.id };
          result = { proposal, applied: false, clinicalApprovalRequired: true };
        }
        executed.push({ name: declarations.some(d => d.name === call.name) ? call.name : 'unavailable', ok: !result.error });
        parts.push({ functionResponse: { name: call.name, ...(call.id ? { id: call.id } : {}), response: result } });
      }
      contents.push({ role: 'user', parts });
    }
  } catch {
    failure = true;
  }
  const audit = lab.transact('ai', role, (_state, emit) => {
    emit('ai', 'Gemini · request', { model, session: session.id, task });
    for (const tool of executed) emit('function', 'Gemini tool · ' + tool.name, tool);
    requireRule(!failure, 'Gemini APIに接続できません。設定・モデル・利用枠を確認してください', 502);
    requireRule(revision === lab.revision, '応答中に状態が変化しました。最新状態でやり直してください');
    requireRule(text && executed.some(tool => tool.ok), 'Geminiから根拠付き応答を取得できませんでした', 502);
    if (proposal) emit('action', '臨床レビューの提案 · 人の承認待ち', proposal);
  });
  return { ...audit, ...(audit.status === 200 ? { text, proposal } : {}) };
}
