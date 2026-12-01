import { FunctionCallingConfigMode, GoogleGenAI, Type } from '@google/genai';
import { grants, requireRule } from './engine.js';

export const model = 'gemini-3.5-flash-lite';
export const aiEnabled = process.env.LAB_GEMINI_FREE_VERIFIED === '1' && Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY);
const tasks = {
  explain: 'セッションの問題と制約を、取得したObjectを使い日本語で説明する。',
  recommend: 'セッションと候補を取得し、有効な候補1件について臨床レビューを提案して理由を日本語で説明する。',
};
const readTools = [
  { name: 'read_session', description: '入力で指定された合成 TheatreSession Object の制約を読む' },
  { name: 'run_scheduling_function', description: '指定セッションに対して予約適合性と順位を計算する関数を実行する' },
];
const approvalTool = 'propose_clinical_review';

export async function assist(lab, role, { revision, id, task }, generate) {
  const allowed = grants.ai.includes(role);
  const active = Boolean(generate || aiEnabled);
  const validTask = Object.hasOwn(tasks, task);
  const context = allowed && active && validTask && revision === lab.revision ? lab.schedulingContext(id) : null;
  if (!context) {
    return lab.transact('ai', role, () => {
      requireRule(active, 'Geminiの無料枠が確認されていません', 503);
      requireRule(revision === lab.revision, '最新状態からやり直してください');
      requireRule(false, 'セッションと質問を指定してください', 400);
    });
  }
  const { session, recommend } = context;
  const client = generate ? null : new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY, httpOptions: { timeout: 15000, retryOptions: { attempts: 1 } },
  });
  const query = generate ?? (input => client.models.generateContent(input));
  const executed = [];
  const requiredReads = task === 'recommend' ? readTools : readTools.slice(0, 1);
  const completed = name => executed.some(tool => tool.name === name && tool.ok);
  let candidates = [];
  let proposal;
  let text = '';
  let failure;
  const contents = [{ role: 'user', parts: [{ text: tasks[task] + ' 対象: ' + session.id + '。初めにツールでデータを確認してください。' }] }];
  try {
    for (let round = 0; round < 4; round++) {
      const unread = requiredReads.filter(tool => !completed(tool.name));
      const tools = unread.length ? unread : [];
      if (!tools.length && candidates.length && !proposal) tools.push({ name:approvalTool,
        description:'取得済み候補から臨床レビューを提案する。予約・承認の実行権限はない',
        parameters:{ type:Type.OBJECT, properties:{ pathway:{ type:Type.STRING, enum:candidates.map(candidate => candidate.id) } }, required:['pathway'] } });
      const allowedFunctionNames = tools.map(tool => tool.name);
      const response = await query({ model, contents, config: { maxOutputTokens: 850,
        ...(tools.length ? { tools:[{ functionDeclarations:tools }],
          toolConfig:{ functionCallingConfig:{ mode:FunctionCallingConfigMode.ANY, allowedFunctionNames } } } : {}),
        systemInstruction: 'Ontology Lab の合成データのみを扱うアシスタントです。業務判断を代行せず、確認できた制約、候補ID、理由を説明します。' } });
      const calls = response.functionCalls ?? [];
      if (!calls.length) {
        text = response.text?.slice(0, 4500) ?? '';
        break;
      }
      contents.push(response.candidates[0].content);
      const parts = [];
      for (const call of calls.slice(0, 8)) {
        const allowed = allowedFunctionNames.includes(call.name);
        let evidence;
        let result = { error:'この段階で使えないツールです' };
        if (allowed) {
          if (call.name === 'read_session') {
            const { id, date, specialty, minutes, planned, beds, equipment, issues } = session;
            result = { id, date, specialty, minutes, planned, beds, equipment, issues };
            evidence = result;
          } else if (call.name === 'run_scheduling_function') {
            candidates = recommend().map(({ id, priority, weeks, minutes, overnight, equipment }) =>
              ({ id, priority, weeks, minutes, overnight, equipment }));
            result = { candidates };
            evidence = { count:candidates.length, pathwayIds:candidates.map(item => item.id) };
          } else if (!proposal && candidates.some(row => row.id === call.args?.pathway)) {
            proposal = { kind:'review', id:call.args.pathway, session:session.id };
            result = { proposal, applied:false, clinicalApprovalRequired:true };
          } else {
            result = { error:'候補IDが無効か、既に提案済みです' };
          }
        }
        executed.push({ name:allowed ? call.name : 'unavailable', round:round + 1, ok:!result.error,
          ...(result.error ? { issue:result.error } : {}), ...(evidence ? { evidence } : {}) });
        parts.push({ functionResponse: { name: call.name, ...(call.id ? { id: call.id } : {}), response: result } });
      }
      contents.push({ role: 'user', parts });
    }
  } catch (error) {
    failure = { status:Number.isInteger(error?.status) ? error.status : null };
  }
  const audit = lab.transact('ai', role, (_state, emit) => {
    emit('ai', 'Gemini · request', { model, session: session.id, task, sourceRevision:revision });
    for (const tool of executed) emit('function', 'Gemini tool · ' + tool.name, tool);
    if (failure) emit('ai', 'Gemini API応答エラー', failure);
    requireRule(!failure, 'Gemini APIに接続できません。設定・モデル・利用枠を確認してください', 502);
    requireRule(revision === lab.revision, '応答中に状態が変化しました。最新状態でやり直してください');
    requireRule(text && requiredReads.every(tool => completed(tool.name)) && (!candidates.length || proposal),
      'Geminiから必要な根拠または有効な提案を取得できませんでした', 502);
    if (proposal) {
      const rank = candidates.findIndex(item => item.id === proposal.id);
      emit('action', '臨床レビューの提案 · 人の承認待ち', { ...proposal, approvalRevision:lab.revision + 1,
        rank:rank + 1, candidate:candidates[rank], explanation:text });
    } else emit('ai', 'Gemini · 説明', { text });
  });
  return { ...audit, ...(audit.status === 200 ? { text, proposal:proposal && { ...proposal, aiTrace:audit.trace } } : {}) };
}
